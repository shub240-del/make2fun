# Caption Relay 3.0 · Party Platform

A browser meme party for **2–30 players** in an authorized private community. Pick a mode, create a meme under a clock, vote blind, and see the reveal together. No account needed.

## Run

Install Node.js 22.12+ (Node 24 LTS recommended). Unzip and run from the package directory:

```sh
cd caption-relay
npm ci
npm run build
npm start
```

Open **http://127.0.0.1:3000**. Create a room and share the invite or 8-character code. To test locally, use two separate browser profiles; in Relay mode, use three. Profiles that share local storage also share the saved seat. To invite actual friends on other devices, first run the [private hosting checklist](DEPLOY.md). This ZIP is not a hosted site.

## Play

| Mode | Round |
| --- | --- |
| **Classic** | Players get templates, write top and/or bottom captions, then rate the other memes. |
| **Topics** | Classic with a different shared prompt each round. |
| **Same Image** | Everyone starts from the same template. |
| **Relaxed** | Write and reveal; no ratings, points or winner. |
| **Caption Relay** | 3–8 players write setups, finish someone else’s joke, and vote for one favorite. Three rounds; at most 4:15 from Start to final scores. |

Classic-style modes support up to 30 seats and have configurable timing (30–300s to write; default 90s, 3 rounds). A ballot gives +1 for funny, 0 for neutral, or −1 for not for me; one private rating per other meme. A player can award one **Spotlight** per round, earning half of that meme’s net rating as a positive or negative bonus. Turn it off in lobby settings. Relay has its original single vote per player, not per-meme ratings. No votes are counted after the server deadline.

Use **Quick play** or **Browse lobbies** to find joinable rooms whose hosts opted into listing *inside the same private deployment*. An unlisted room never appears there. The host can manage seats, enable an optional English word filter, remove a seat in the lobby, and turn chat off. Open the final results or **Meme Studio** to export PNGs. Studio accepts bundled art or a PNG/JPEG/WebP processed on your device; local images are not uploaded or shared into live rounds. Collections are searchable and stay in this browser. No public links are generated for saved memes.

## Verify

```sh
npm test                        # rules, game states, settings and chat
npm run build
npx playwright install chromium # or set CHROMIUM_PATH
npm run test:e2e                 # independent browser profiles and protocol tests
npm run test:load                # 16 eight-seat Relay rooms by default
TEST_MODE=classic npm run test:load # 4 full 30-seat rooms by default
```

Set `REAL_TIMERS=1` for unaccelerated Playwright runs. Every test uses an isolated local server, not a public service. `npm run verify` is the standard local release check. See [RELEASE.md](RELEASE.md) for measured coverage and remaining gates and [PLAYTEST.md](PLAYTEST.md) for real-device checks.

Caption Relay is independently implemented in React, Vite, Node, Express and Colyseus. It takes the [Make It Meme party loop](https://makeitmeme.com/help/) as a functional benchmark. It does not use its name, art, private APIs or source code.
