// Wraps MediaPipe's pose tracker: give it a video frame, get 33 body landmarks.

import { FilesetResolver, type NormalizedLandmark, PoseLandmarker } from '@mediapipe/tasks-vision';

// The WASM runtime is copied into public/ by scripts/copy-assets.mjs.
const WASM_PATH = '/mediapipe/wasm';
// The "lite" model is the fastest of the three, which matters most on a phone.
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

export interface PoseTracker {
  /** Landmarks of the person in the frame, or null when nobody is found. */
  detect(video: HTMLVideoElement): NormalizedLandmark[] | null;
}

export async function createPoseTracker(): Promise<PoseTracker> {
  const fileset = await FilesetResolver.forVisionTasks(WASM_PATH);
  const create = (delegate: 'GPU' | 'CPU') =>
    PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: MODEL_URL, delegate },
      runningMode: 'VIDEO',
      numPoses: 1,
    });

  let landmarker: PoseLandmarker;
  try {
    landmarker = await create('GPU');
  } catch {
    // Some phones have no usable WebGL for this; the CPU is slower but works.
    landmarker = await create('CPU');
  }

  let lastTimestamp = 0;
  return {
    detect(video) {
      // MediaPipe rejects a timestamp that does not move forward.
      const timestamp = Math.max(performance.now(), lastTimestamp + 1);
      lastTimestamp = timestamp;
      const result = landmarker.detectForVideo(video, timestamp);
      return result.landmarks[0] ?? null;
    },
  };
}
