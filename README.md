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
5. Choose a game by holding a hand on its bubble.
6. Click the big screen once (or press a key) so the games can play sound. Browsers keep a page silent until then.

The phone needs internet access the first time, to download the pose model (about 6 MB).

### Camera setup

Each time a phone joins, the big screen shows what the camera sees (the dashed box), an arc for how far your hands reach, and a checklist. It tells you one thing to do at a time: step back, come closer, move left or right, or tilt the phone up or down. When every check has passed for a moment, the game appears.

- Press **C** on the big screen, or tap **Check position** on the phone, to run it again (for example after moving the phone). A round in progress pauses and carries on afterwards.
- Press **S** to skip it.

### Without a phone

Open `https://localhost:5173/?debug`. The mouse acts as a hand.

Add `&game=veggie` or `&game=bubble` to skip the game picker, and `&mode=trial`, `clock`, `zen` or `chef` to go straight into a Veggie Samurai round.

## The games

### Bubble Pop

Touch the bubbles before they float away.

### Veggie Samurai

Vegetables are thrown up within reach. Each hand is a blade.

- **Swing to slice.** A hand cuts only while it moves fast. A slow hand cuts nothing, which is how you avoid the crockery, and how you choose from menus.
- **Hold to choose.** Rest a hand on a lantern to select it. During a round, the small lantern up and to the right pauses. **Escape** also pauses.
- **Combos.** Three or more vegetables in one swing score a bonus.
- **Clean cuts.** A cut through the middle scores more.
- **Do not hit** bowls, pans, soy bottles, spoons or teapots (they glow red).
- **Recipes.** A card shows a dish. Slice its vegetables before the bar runs out for a bonus and a few seconds of a wider blade and double points.
- **Rare vegetables** glow. Golden Daikon: bonus points. Ghost Pepper: faster, double points. Frozen Cucumber: slow motion. Emperor's Pumpkin: takes several swings, then bursts into a shower of vegetables.

| Mode | Rules |
| --- | --- |
| Samurai Trial | Three lives. A dropped vegetable or a hit hazard costs one. |
| Against the Clock | Sixty seconds. Hazards cost points. |
| Zen Garden | No score, no hazards, no end. Hold the pause lantern to finish. |
| Master Chef | One recipe after another. Slicing a vegetable the recipe does not need costs a life. |

Best scores and volume settings are kept in the browser. All pictures and sound are made in code; there are no image or audio files.

Things to adjust after playing are mostly single numbers: how fast a hand must move to cut (`START_SPEED` in `veggie/blades.ts`), how floaty the vegetables are (`GRAVITY` in `veggie/spawner.ts`), wave size and pace (`Spawner.update`), and each mode's rules (`veggie/modes.ts`).

### If the phone will not connect

Some iPhones refuse a WebSocket to a self-signed certificate even after the page warning is accepted. The phone then stays on "Connecting…". Either:

- use a tunnel, which gives a real certificate: `cloudflared tunnel --url https://localhost:5173 --no-tls-verify`, then open the tunnel address on the big screen; or
- make a trusted local certificate with [mkcert](https://github.com/FiloSottile/mkcert) and install its root certificate on the phone.

## Other commands

| Command | What it does |
| --- | --- |
| `npm test` | Tests for the relay and the rules of both games |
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

`input` gives the canvas size, the visible hands and the body (shoulder centre and reach). See `src/host/games/bubblePop.ts`, and add the game to the `games` list and the picker in `src/host/main.ts`. Optional hooks (`enter`, `leave`, `drawBackground`, `togglePause`, `setSuspended`, `wantsExit`) are described in `game.ts`. Keeping the rules in `update` and away from the canvas lets them be tested as in `tests/bubblePop.test.ts`.
