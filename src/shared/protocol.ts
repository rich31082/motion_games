// What the phone and the big screen say to each other.
//
// Pose frames are binary: a Float32Array of 33 landmarks x (x, y, visibility),
// with x and y normalised to the camera frame. An empty frame means the camera
// is running but nobody is in view. Everything else is JSON.

export const LANDMARK_COUNT = 33;
export const FRAME_FLOATS = LANDMARK_COUNT * 3;

export type Role = 'host' | 'phone';

/** Sent by the relay: whether the other device is in the room. */
export type ServerMessage = { type: 'peer'; connected: boolean };

/** Sent by the phone: the camera frame's width / height, or a request to run camera setup again. */
export type PhoneMessage = { type: 'camera'; aspect: number } | { type: 'calibrate' };

export const ROOM_PATTERN = /^[A-Z]{4}$/;

// No I or O: they are easy to misread when typing a code by hand.
const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

export function randomRoomCode(rng: () => number = Math.random): string {
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += ROOM_ALPHABET[Math.floor(rng() * ROOM_ALPHABET.length)];
  }
  return code;
}

export interface LandmarkLike {
  x: number;
  y: number;
  visibility?: number;
}

export function encodeFrame(landmarks: LandmarkLike[] | null | undefined): Float32Array<ArrayBuffer> {
  if (!landmarks || landmarks.length < LANDMARK_COUNT) return new Float32Array(0);
  const out = new Float32Array(FRAME_FLOATS);
  for (let i = 0; i < LANDMARK_COUNT; i++) {
    const p = landmarks[i];
    out[i * 3] = p.x;
    out[i * 3 + 1] = p.y;
    out[i * 3 + 2] = p.visibility ?? 0;
  }
  return out;
}

/** Returns null for an empty ("nobody in view") or malformed frame. */
export function decodeFrame(data: ArrayBuffer): Float32Array | null {
  if (data.byteLength !== FRAME_FLOATS * 4) return null;
  return new Float32Array(data);
}

/** MediaPipe pose landmark indices. Left and right are the player's own. */
export const L = {
  NOSE: 0,
  L_EAR: 7,
  R_EAR: 8,
  L_SHOULDER: 11,
  R_SHOULDER: 12,
  L_ELBOW: 13,
  R_ELBOW: 14,
  L_WRIST: 15,
  R_WRIST: 16,
  L_PINKY: 17,
  R_PINKY: 18,
  L_INDEX: 19,
  R_INDEX: 20,
  L_HIP: 23,
  R_HIP: 24,
  L_KNEE: 25,
  R_KNEE: 26,
  L_ANKLE: 27,
  R_ANKLE: 28,
} as const;

export const BONES: ReadonlyArray<readonly [number, number]> = [
  [L.L_SHOULDER, L.R_SHOULDER],
  [L.L_SHOULDER, L.L_ELBOW],
  [L.L_ELBOW, L.L_WRIST],
  [L.R_SHOULDER, L.R_ELBOW],
  [L.R_ELBOW, L.R_WRIST],
  [L.L_SHOULDER, L.L_HIP],
  [L.R_SHOULDER, L.R_HIP],
  [L.L_HIP, L.R_HIP],
  [L.L_HIP, L.L_KNEE],
  [L.L_KNEE, L.L_ANKLE],
  [L.R_HIP, L.R_KNEE],
  [L.R_KNEE, L.R_ANKLE],
];
