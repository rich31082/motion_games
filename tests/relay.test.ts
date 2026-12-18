import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { WebSocket } from 'ws';
import { attachRelay, type Relay } from '../server/relay.ts';

let server: Server;
let relay: Relay;
let port: number;
let clients: Client[] = [];

beforeEach(async () => {
  server = createServer();
  relay = attachRelay(server);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  port = (server.address() as AddressInfo).port;
  clients = [];
});

afterEach(async () => {
  for (const c of clients) c.ws.terminate();
  relay.close();
  await new Promise((resolve) => server.close(resolve));
});

type Received = string | Buffer;

/** A socket whose messages can be awaited one at a time, in order. */
class Client {
  ws: WebSocket;
  private queue: Received[] = [];
  private waiting: ((m: Received) => void)[] = [];
  closed: Promise<number>;

  constructor(query: string) {
    this.ws = new WebSocket(`ws://localhost:${port}/ws?${query}`);
    this.ws.on('message', (data, isBinary) => {
      const message = isBinary ? (data as Buffer) : data.toString();
      const next = this.waiting.shift();
      if (next) next(message);
      else this.queue.push(message);
    });
    this.closed = new Promise((resolve) => this.ws.on('close', (code) => resolve(code)));
    this.ws.on('error', () => {});
    clients.push(this);
  }

  next(): Promise<Received> {
    const queued = this.queue.shift();
    if (queued !== undefined) return Promise.resolve(queued);
    return new Promise((resolve) => this.waiting.push(resolve));
  }

  async nextJson(): Promise<unknown> {
    return JSON.parse((await this.next()) as string);
  }
}

test('tells each side whether the other is in the room', async () => {
  const host = new Client('room=ABCD&role=host');
  expect(await host.nextJson()).toEqual({ type: 'peer', connected: false });

  const phone = new Client('room=ABCD&role=phone');
  expect(await phone.nextJson()).toEqual({ type: 'peer', connected: true });
  expect(await host.nextJson()).toEqual({ type: 'peer', connected: true });

  phone.ws.close();
  expect(await host.nextJson()).toEqual({ type: 'peer', connected: false });
});

test('forwards binary frames and JSON from the phone to the host', async () => {
  const host = new Client('room=ABCD&role=host');
  await host.nextJson();
  const phone = new Client('room=ABCD&role=phone');
  await phone.nextJson();
  await host.nextJson();

  const frame = new Float32Array([0.25, 0.5, 1]);
  phone.ws.send(frame);
  const received = (await host.next()) as Buffer;
  expect(Buffer.isBuffer(received)).toBe(true);
  expect(new Float32Array(new Uint8Array(received).buffer)).toEqual(frame);

  phone.ws.send(JSON.stringify({ type: 'camera', aspect: 0.75 }));
  expect(await host.nextJson()).toEqual({ type: 'camera', aspect: 0.75 });
});

test('keeps rooms separate', async () => {
  const hostA = new Client('room=AAAA&role=host');
  const hostB = new Client('room=BBBB&role=host');
  await hostA.nextJson();
  await hostB.nextJson();
  const phoneA = new Client('room=AAAA&role=phone');
  await phoneA.nextJson();
  await hostA.nextJson();

  phoneA.ws.send('"hello"');
  expect(await hostA.next()).toBe('"hello"');

  // If B had been sent anything, it would arrive before this later message does.
  const phoneB = new Client('room=BBBB&role=phone');
  await phoneB.nextJson();
  expect(await hostB.nextJson()).toEqual({ type: 'peer', connected: true });
});

test('a reconnecting device replaces its old connection', async () => {
  const phone = new Client('room=ABCD&role=phone');
  await phone.nextJson();
  const first = new Client('room=ABCD&role=host');
  await first.nextJson();
  await phone.nextJson();

  const second = new Client('room=ABCD&role=host');
  expect(await second.nextJson()).toEqual({ type: 'peer', connected: true });
  expect(await first.closed).toBe(4000);

  phone.ws.send('"ping"');
  expect(await second.next()).toBe('"ping"');
});

test('removes a room once both devices have left', async () => {
  const host = new Client('room=ABCD&role=host');
  await host.nextJson();
  const phone = new Client('room=ABCD&role=phone');
  await phone.nextJson();
  expect(relay.rooms.has('ABCD')).toBe(true);

  host.ws.close();
  expect(await phone.nextJson()).toEqual({ type: 'peer', connected: false });
  expect(relay.rooms.has('ABCD')).toBe(true);

  phone.ws.close();
  await phone.closed;
  await expect.poll(() => relay.rooms.has('ABCD')).toBe(false);
});

test('rejects a bad room code or role', async () => {
  const badRoom = new Client('room=abc&role=host');
  const badRole = new Client('room=ABCD&role=spy');
  await badRoom.closed;
  await badRole.closed;
  expect(relay.rooms.size).toBe(0);
});
