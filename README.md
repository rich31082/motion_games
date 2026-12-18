# Motion Games

Simple motion games in the browser. A phone is the camera; the game plays on a bigger screen.

The phone tracks the player's body (MediaPipe Pose) and sends only the joint positions to the big screen. No video leaves the phone.

## Run it

```
npm install
npm run dev
```

1. Open `https://localhost:5173` on the big screen. Accept the certificate warning (the dev server uses a self-signed certificate, because phones only allow camera access over HTTPS).
2. Scan the QR code with a phone on the same Wi-Fi. Accept the same warning there.
3. Tap **Start camera**, prop the phone up next to the screen facing you, and step back until your arms and hips are in view.
4. Follow **Camera setup** on the big screen (see below). It finishes by itself once the position is good.
5. Hold a hand on the **Start** bubble.

The phone needs internet access the first time, to download the pose model (about 6 MB).

### Camera setup

Each time a phone joins, the big screen shows what the camera sees (the dashed box), an arc for how far your hands reach, and a checklist. It tells you one thing to do at a time: step back, come closer, move left or right, or tilt the phone up or down. When every check has passed for a moment, the game appears.

- Press **C** on the big screen, or tap **Check position** on the phone, to run it again (for example after moving the phone). A round in progress pauses and carries on afterwards.
- Press **S** to skip it.

### Without a phone

Open `https://localhost:5173/?debug`. The mouse acts as a hand.

### If the phone will not connect

Some iPhones refuse a WebSocket to a self-signed certificate even after the page warning is accepted. The phone then stays on "Connecting…". Either:

- use a tunnel, which gives a real certificate: `cloudflared tunnel --url https://localhost:5173 --no-tls-verify`, then open the tunnel address on the big screen; or
- make a trusted local certificate with [mkcert](https://github.com/FiloSottile/mkcert) and install its root certificate on the phone.

## Other commands

| Command | What it does |
| --- | --- |
| `npm test` | Tests for the relay and the Bubble pop rules |
| `npm run build` | Type-check and build into `dist/` |
| `npm start` | Serve `dist/` and the relay on `PORT` (default 8080) |

`npm start` serves plain HTTP. Put it behind HTTPS (a hosting platform, reverse proxy or tunnel) for phones to use the camera.

## How it fits together

```
phone.html  camera -> pose tracker -> 33 landmarks --+
                                                     |  WebSocket /ws?room=ABCD
server/relay.ts   one phone + one screen per room  <-+
                                                     |
index.html  landmarks -> Player (hands, body) -> Game -> canvas
```

- `src/shared/` is the message format and the connection, used by both pages.
- `src/phone/` is the camera page.
- `src/host/` is the big screen. `player.ts` turns landmarks into hands and a body position in canvas pixels. `calibration.ts` is camera setup.
- `server/relay.ts` pairs devices by room code and forwards messages unchanged. In development it runs inside the Vite server.

## Adding a game

A game implements `Game` from `src/host/games/game.ts`:

```ts
update(dt: number, input: GameInput): void;   // rules
draw(ctx: CanvasRenderingContext2D, input: GameInput): void;
```

`input` gives the canvas size, the visible hands and the body (shoulder centre and reach). See `src/host/games/bubblePop.ts`, and create the game in `src/host/main.ts`. Keeping the rules in `update` and away from the canvas lets them be tested as in `tests/bubblePop.test.ts`.
