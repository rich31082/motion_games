// The big screen: shows the pairing code, then draws the player and runs the game.

import QRCode from 'qrcode';
import { connect } from '../shared/net.ts';
import { type PhoneMessage, randomRoomCode, ROOM_PATTERN, type ServerMessage } from '../shared/protocol.ts';
import { assess, Calibration, drawCalibration } from './calibration.ts';
import { BubblePop } from './games/bubblePop.ts';
import type { Game, GameInput } from './games/game.ts';
import { Player } from './player.ts';
import { drawBackground, drawHands, drawSkeleton } from './render.ts';

const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
const ctx = canvas.getContext('2d')!;
const lobby = document.querySelector<HTMLElement>('#lobby')!;
const notice = document.querySelector<HTMLElement>('#notice')!;

// ?debug lets the mouse stand in for a hand, to try a game with no phone.
const debug = new URLSearchParams(location.search).has('debug');

const player = new Player();
const game: Game = new BubblePop();
let phoneConnected = false;

// Camera setup runs each time a phone joins, and again on request.
const calibration = new Calibration();
let mode: 'calibrate' | 'play' = 'calibrate';

function startCalibration(): void {
  calibration.reset();
  mode = 'calibrate';
}

window.addEventListener('keydown', (e) => {
  if (e.key === 'c' || e.key === 'C') startCalibration();
  else if (mode === 'calibrate' && (e.key === 's' || e.key === 'S' || e.key === 'Escape')) mode = 'play';
});

// ---- Pairing ----

// The code survives a page reload, so a paired phone finds the screen again.
// ?room=ABCD pins the code, which is handy for a screen that is always on.
let room = (new URLSearchParams(location.search).get('room') ?? sessionStorage.getItem('room') ?? '').toUpperCase();
if (!ROOM_PATTERN.test(room)) {
  room = randomRoomCode();
  sessionStorage.setItem('room', room);
}

connect({
  room,
  role: 'host',
  onOpenChange(open) {
    if (!open) setPhoneConnected(false);
  },
  onJson(raw) {
    const message = raw as ServerMessage | PhoneMessage;
    if (message.type === 'peer') setPhoneConnected(message.connected);
    else if (message.type === 'camera' && message.aspect > 0) player.aspect = message.aspect;
    else if (message.type === 'calibrate') startCalibration();
  },
  onBinary(data) {
    player.onFrame(data, performance.now());
  },
});

function setPhoneConnected(connected: boolean): void {
  if (connected && !phoneConnected) startCalibration();
  phoneConnected = connected;
  if (!connected) player.reset();
  lobby.hidden = connected || debug;
}

async function phoneUrl(): Promise<string> {
  let origin = location.origin;
  // A phone cannot reach "localhost" on this machine: swap in the LAN address.
  if (['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
    try {
      const info: { addresses: string[] } = await (await fetch('/api/info')).json();
      if (info.addresses[0]) origin = `${location.protocol}//${info.addresses[0]}:${location.port}`;
    } catch {
      // Keep the localhost address; the lobby still shows the code to type in.
    }
  }
  return `${origin}/phone.html?room=${room}`;
}

async function showLobby(): Promise<void> {
  document.querySelector('#code')!.textContent = room;
  const url = await phoneUrl();
  document.querySelector('#url')!.textContent = url.replace(/^https?:\/\//, '');
  await QRCode.toCanvas(document.querySelector<HTMLCanvasElement>('#qr')!, url, { width: 280, margin: 2 });
}

setPhoneConnected(false);
void showLobby();

// ---- Debug mouse ----

const mouse = { x: 0, y: 0, inside: false };
if (debug) {
  canvas.addEventListener('pointermove', (e) => {
    mouse.x = e.clientX;
    mouse.y = e.clientY;
    mouse.inside = true;
  });
  canvas.addEventListener('pointerleave', () => (mouse.inside = false));
}

// ---- Game loop ----

let width = 0;
let height = 0;

function resize(): void {
  const dpr = window.devicePixelRatio || 1;
  width = window.innerWidth;
  height = window.innerHeight;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  // Games work in CSS pixels; the canvas has more real pixels on sharp screens.
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

let last = performance.now();

function frame(now: number): void {
  // After a pause (hidden tab), do not let the game jump ahead by the whole gap.
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;

  let input: GameInput;
  let active: boolean;
  if (debug) {
    const body = { x: width / 2, y: height * 0.45, reach: Math.min(width, height) * 0.33 };
    input = { width, height, hands: mouse.inside ? [{ side: 'right', x: mouse.x, y: mouse.y }] : [], body };
    active = true;
  } else {
    input = player.layout(width, height, now);
    active = player.tracked(now);
  }

  // There is no camera to set up when the mouse is the hand.
  const calibrating = mode === 'calibrate' && !debug;
  const unit = input.body?.reach ?? Math.min(width, height) * 0.3;
  let advice = '';

  drawBackground(ctx, width, height);
  if (calibrating) {
    // The game waits underneath; a round in progress carries on afterwards.
    const result = assess(player.frame, player.points, input.body);
    if (calibration.update(dt, active && result.ready)) mode = 'play';
    advice = result.advice;
    drawCalibration(ctx, width, height, player.frame, input.body, result, calibration.progress);
    if (active) drawSkeleton(ctx, player.points, unit);
  } else {
    // The game waits while the player is out of view, so nobody loses time to a tracking gap.
    if (active) game.update(dt, input);
    if (!debug && active) drawSkeleton(ctx, player.points, unit);
    game.draw(ctx, input);
  }
  drawHands(ctx, input.hands, unit * 0.12);

  let message = '';
  if (!debug && phoneConnected) {
    if (!player.receiving(now)) message = 'Waiting for the phone camera. Tap “Start camera” on the phone.';
    else if (calibrating) message = advice;
    else if (!active) message = 'Step into view of the phone camera';
  }
  notice.textContent = message;
  notice.hidden = message === '';

  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
