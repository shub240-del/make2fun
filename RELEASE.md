# Caption Relay 3.0 release

## Delivered in the browser

- Classic, Topics, Same Image, and Relaxed, plus the original Caption Relay mode.
- Private invite links and room codes, configurable seats, rounds and timers, avatar selection, lobby chat, host seat removal, a limited word filter and opt-in discovery on the authorized host.
- Timed top/bottom editor, preview, reload recovery, blind per-card ratings, optional Spotlight, scoreboards, results recap, PNG downloads and rematch.
- Local Meme Studio with bundled art or local PNG/JPEG/WebP input and a searchable device-only collection.
- Private single-instance deployment with bounded resource controls, logs, health check, Docker/Compose configuration and rollback notes.

## Launch boundary

This is a standalone **private browser release**, not a pixel-for-pixel or service-for-service clone. There is no internet-wide matchmaking or human moderation queue, cross-device account layer, friends/achievements, advertising, paid memberships, animated media, or native app packaging. It uses original art and branding. A public launch would be a separate decision and needs identity, abuse response, content governance, remote load/availability testing and an operating owner.

No public or remote deployment was made. The supplied single process holds matches in RAM; a restart clears them. The local Studio keeps files on the device; it does not distribute custom/animated templates to live rooms. Verify an authenticated remote game with physical phones before giving out real invites.

## Verified

- Fresh npm install and production build, with eight passing game and settings unit tests.
- Headless Chromium on desktop and phone-sized views: real-time Classic game, opt-in discovery, private code join, filtering/chat, blind ratings and score math, collection save, lobby return and host seat removal. Original Relay, reconnect, vote boundaries and PNG export also passed browser regression tests (accelerated for the Relay regression).
- Studio photo import/export, search, persistence across reload and deletion passed. Desktop, 390px and 320px screens fit without horizontal overflow.
- Local simulated load: 4 simultaneous 30-person Classic rooms (120 clients) and 16 simultaneous 8-person Relay rooms (128 clients) completed their tested matches with correct scoring. These runs used accelerated clocks and do not measure production traffic across the Internet.
- Not tested on a physical phone, with Docker runtime, or at a publicly reachable host.
