// Copies the MediaPipe WASM runtime into public/ so the phone loads the
// version that matches the installed package, from our own origin.
import { cpSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const from = `${root}node_modules/@mediapipe/tasks-vision/wasm`;
const to = `${root}public/mediapipe/wasm`;

mkdirSync(to, { recursive: true });
cpSync(from, to, { recursive: true });
