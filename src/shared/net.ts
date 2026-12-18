// A room connection that keeps itself alive. Both pages use it; swapping the
// relay for a direct WebRTC data channel later only means replacing this file.

import type { Role } from './protocol.ts';

export interface ConnectOptions {
  room: string;
  role: Role;
  /** Called when the link to the relay comes up or goes down. */
  onOpenChange?(open: boolean): void;
  onJson?(message: unknown): void;
  onBinary?(data: ArrayBuffer): void;
}

export interface Connection {
  readonly open: boolean;
  sendJson(message: unknown): void;
  /** Sends a pose frame. Frames are dropped, not queued, when the link is backed up. */
  sendFrame(data: Float32Array<ArrayBuffer>): void;
  close(): void;
}

const RETRY_MS = 1000;
// About ten frames. Beyond this, old poses are worse than no poses.
const MAX_BACKLOG_BYTES = 4096;

export function connect(options: ConnectOptions): Connection {
  const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
  const url = `${scheme}://${location.host}/ws?room=${options.room}&role=${options.role}`;

  let ws: WebSocket | null = null;
  let closed = false;
  let retry: ReturnType<typeof setTimeout> | undefined;

  function open(): void {
    const socket = new WebSocket(url);
    socket.binaryType = 'arraybuffer';
    ws = socket;

    socket.onopen = () => options.onOpenChange?.(true);
    socket.onmessage = (event) => {
      if (typeof event.data === 'string') {
        let message: unknown;
        try {
          message = JSON.parse(event.data);
        } catch {
          return;
        }
        options.onJson?.(message);
      } else {
        options.onBinary?.(event.data as ArrayBuffer);
      }
    };
    socket.onclose = (event) => {
      if (ws !== socket) return;
      ws = null;
      options.onOpenChange?.(false);
      // 4000 means another tab took this seat in the room; fighting over it helps nobody.
      if (!closed && event.code !== 4000) retry = setTimeout(open, RETRY_MS);
    };
  }

  open();

  return {
    get open() {
      return ws?.readyState === WebSocket.OPEN;
    },
    sendJson(message) {
      if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
    },
    sendFrame(data) {
      if (ws?.readyState === WebSocket.OPEN && ws.bufferedAmount < MAX_BACKLOG_BYTES) ws.send(data);
    },
    close() {
      closed = true;
      clearTimeout(retry);
      ws?.close();
    },
  };
}
