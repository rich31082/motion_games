// The phone: runs the camera and the pose tracker, and sends each pose to the big screen.

import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { connect, type Connection } from '../shared/net.ts';
import { BONES, encodeFrame, L, type PhoneMessage, ROOM_PATTERN, type ServerMessage } from '../shared/protocol.ts';
import { createPoseTracker, type PoseTracker } from './pose.ts';

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;

const joinForm = $<HTMLFormElement>('#join');
const stage = $('#stage');
const video = $<HTMLVideoElement>('#video');
const overlay = $<HTMLCanvasElement>('#overlay');
const startButton = $<HTMLButtonElement>('#start');
const flipButton = $<HTMLButtonElement>('#flip');
const setupButton = $<HTMLButtonElement>('#setup');
const linkStatus = $('#link');
const hint = $('#hint');

const VISIBLE = 0.5;

const room = (new URLSearchParams(location.search).get('room') ?? '').toUpperCase();

if (!ROOM_PATTERN.test(room)) {
  // Opened without a QR code: ask for the code shown on the big screen.
  joinForm.hidden = false;
  joinForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const code = $<HTMLInputElement>('#room').value.trim().toUpperCase();
    if (ROOM_PATTERN.test(code)) location.search = `?room=${code}`;
  });
} else {
  $('#app').hidden = false;
  run(room);
}

function run(room: string): void {
  let hostConnected = false;
  let facing: 'user' | 'environment' = 'user';
  let stream: MediaStream | null = null;
  let tracker: PoseTracker | null = null;

  const connection: Connection = connect({
    room,
    role: 'phone',
    onOpenChange(open) {
      if (!open) hostConnected = false;
      showLink(open);
    },
    onJson(raw) {
      const message = raw as ServerMessage;
      if (message.type !== 'peer') return;
      hostConnected = message.connected;
      showLink(true);
      // A big screen that has just arrived needs to know the camera's shape.
      if (hostConnected) sendCamera();
    },
  });

  function showLink(open: boolean): void {
    linkStatus.textContent = !open
      ? 'Connecting…'
      : hostConnected
        ? `Connected to ${room}`
        : `Waiting for the big screen (${room})…`;
    linkStatus.classList.toggle('ok', open && hostConnected);
  }

  function sendCamera(): void {
    if (!video.videoWidth) return;
    const message: PhoneMessage = { type: 'camera', aspect: video.videoWidth / video.videoHeight };
    connection.sendJson(message);
  }

  async function startCamera(): Promise<void> {
    stream?.getTracks().forEach((t) => t.stop());
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      // A small frame is plenty for pose tracking and keeps it fast.
      video: { facingMode: facing, width: { ideal: 640 }, height: { ideal: 480 } },
    });
    video.srcObject = stream;
    await video.play();
  }

  // The frame's shape changes when the camera starts or the phone is turned.
  video.addEventListener('resize', () => {
    const aspect = video.videoWidth / video.videoHeight;
    overlay.width = video.videoWidth;
    overlay.height = video.videoHeight;
    stage.style.aspectRatio = `${aspect}`;
    stage.style.width = `min(100vw, calc(100dvh * ${aspect}))`;
    sendCamera();
  });

  startButton.addEventListener('click', async () => {
    startButton.disabled = true;
    if (!navigator.mediaDevices?.getUserMedia) {
      fail('This page needs HTTPS to use the camera.');
      return;
    }
    try {
      hint.textContent = 'Starting the camera…';
      await startCamera();
      hint.textContent = 'Loading the motion tracker…';
      tracker = await createPoseTracker();
    } catch (error) {
      const denied = error instanceof DOMException && error.name === 'NotAllowedError';
      fail(denied ? 'Camera access was refused. Allow it in the browser settings and reload.' : `Could not start: ${error}`);
      return;
    }
    startButton.hidden = true;
    flipButton.hidden = false;
    setupButton.hidden = false;
    void keepAwake();
    nextFrame();
  });

  flipButton.addEventListener('click', async () => {
    facing = facing === 'user' ? 'environment' : 'user';
    try {
      await startCamera();
    } catch {
      // No second camera: carry on with the one that works.
      facing = facing === 'user' ? 'environment' : 'user';
      await startCamera();
    }
  });

  // After moving the phone, the player can ask the big screen to check its position again.
  setupButton.addEventListener('click', () => {
    const message: PhoneMessage = { type: 'calibrate' };
    connection.sendJson(message);
  });

  function fail(message: string): void {
    hint.textContent = message;
    startButton.disabled = false;
  }

  // ---- Tracking loop ----

  function nextFrame(): void {
    // Run once per new camera frame where the browser can tell us; otherwise once per repaint.
    if ('requestVideoFrameCallback' in video) video.requestVideoFrameCallback(onFrame);
    else requestAnimationFrame(onFrame);
  }

  function onFrame(): void {
    nextFrame();
    if (!tracker || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || !video.videoWidth) return;

    const landmarks = tracker.detect(video);
    if (hostConnected) connection.sendFrame(encodeFrame(landmarks));
    drawOverlay(landmarks);
    hint.textContent = advice(landmarks);
  }

  function advice(landmarks: NormalizedLandmark[] | null): string {
    if (!landmarks) return 'Nobody in view. Point the camera at the player.';
    const inView = (i: number) => {
      const p = landmarks[i];
      return (p.visibility ?? 0) >= VISIBLE && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;
    };
    const needed = [L.NOSE, L.L_SHOULDER, L.R_SHOULDER, L.L_HIP, L.R_HIP];
    return needed.every(inView) ? 'Tracking. Look at the big screen!' : 'Step back until your head, arms and hips are in view.';
  }

  const ctx = overlay.getContext('2d')!;

  function drawOverlay(landmarks: NormalizedLandmark[] | null): void {
    const { width: w, height: h } = overlay;
    ctx.clearRect(0, 0, w, h);
    if (!landmarks) return;
    ctx.lineWidth = Math.max(3, w / 120);
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#ffd166';
    for (const [a, b] of BONES) {
      const p = landmarks[a];
      const q = landmarks[b];
      if ((p.visibility ?? 0) < VISIBLE || (q.visibility ?? 0) < VISIBLE) continue;
      ctx.beginPath();
      ctx.moveTo(p.x * w, p.y * h);
      ctx.lineTo(q.x * w, q.y * h);
      ctx.stroke();
    }
  }

  // ---- Keep the screen on ----

  async function keepAwake(): Promise<void> {
    try {
      await navigator.wakeLock?.request('screen');
    } catch {
      // Not supported or refused (low battery mode): the player can turn off auto-lock instead.
    }
  }
  // The browser drops the wake lock whenever the page is hidden.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && tracker) void keepAwake();
  });
}
