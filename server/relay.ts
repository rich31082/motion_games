// Pairs one phone with one big screen per room and passes messages between them.
// The relay never looks inside a message: pose frames and JSON are forwarded as they are.

import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { networkInterfaces } from 'node:os';
import { WebSocket, WebSocketServer } from 'ws';
import { ROOM_PATTERN, type Role, type ServerMessage } from '../src/shared/protocol.ts';

interface Room {
  host?: WebSocket;
  phone?: WebSocket;
}

export interface Relay {
  rooms: Map<string, Room>;
  close(): void;
}

function send(ws: WebSocket | undefined, message: ServerMessage): void {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
}

export function attachRelay(server: Pick<Server, 'on'>): Relay {
  const rooms = new Map<string, Room>();
  // A pose frame is about 400 bytes; nothing legitimate comes close to this limit.
  const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });

  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    // Other upgrade requests (such as Vite's hot reload socket) are not ours to handle.
    if (url.pathname !== '/ws') return;

    const code = url.searchParams.get('room') ?? '';
    const role = url.searchParams.get('role');
    if (!ROOM_PATTERN.test(code) || (role !== 'host' && role !== 'phone')) {
      socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => join(ws, code, role));
  });

  function join(ws: WebSocket, code: string, role: Role): void {
    const other: Role = role === 'host' ? 'phone' : 'host';
    let room = rooms.get(code);
    if (!room) {
      room = {};
      rooms.set(code, room);
    }
    const joined = room;

    // A device that reconnects (page reload, network blip) takes over its old seat.
    const previous = joined[role];
    joined[role] = ws;
    previous?.close(4000, 'replaced');

    send(ws, { type: 'peer', connected: joined[other] !== undefined });
    send(joined[other], { type: 'peer', connected: true });

    ws.on('message', (data, isBinary) => {
      const peer = joined[other];
      if (peer?.readyState === WebSocket.OPEN) peer.send(data, { binary: isBinary });
    });

    ws.on('close', () => {
      if (joined[role] !== ws) return;
      joined[role] = undefined;
      send(joined[other], { type: 'peer', connected: false });
      if (!joined.host && !joined.phone && rooms.get(code) === joined) rooms.delete(code);
    });

    ws.on('error', () => ws.terminate());
  }

  return {
    rooms,
    close() {
      for (const client of wss.clients) client.terminate();
      wss.close();
    },
  };
}

/** GET /api/info: this machine's LAN addresses, so the QR code can point a phone at it. */
export function handleInfo(_req: IncomingMessage, res: ServerResponse): void {
  const addresses: string[] = [];
  for (const list of Object.values(networkInterfaces())) {
    for (const net of list ?? []) {
      if (net.family === 'IPv4' && !net.internal) addresses.push(net.address);
    }
  }
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify({ addresses }));
}
