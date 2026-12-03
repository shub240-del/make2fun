# Template data

`template-briefs.json` is the Blank_Meme_Templates_verified_list sheet, converted.
It is **reference material, not application data** — nothing in `src/` or `server/`
imports it, and it is not in the client bundle.

## Why the image URLs are not here

The sheet's own Method tab records the finding: of 100 Imgflip templates examined,
36 survived the film-still/character-art exclusion, and **none of the 36 is confirmed
free for commercial use**. Most trace to a stock photo, a press photo or a private
individual's photo, and four of the owners actively license their likeness.

Shipping those URLs would also mean hotlinking another service's CDN from production.

## What the sheet is actually for

Its value is the `vibe` column: 35 distinct comedic emotion slots, each with a
one-line description of the situation. That is a casting brief. Each brief gets
original art — an animal in the same emotional situation — which carries no
copyright and needs no model release, because there is no model.

`castAs` on an entry names the original template now standing in for it:

| Brief (sheet row)        | Vibe                        | Cast as          |
|--------------------------|-----------------------------|------------------|
| Inhaling Seagull         | building up to a rant       | `seagull`        |
| Hide the Pain Harold     | forced smile / masking pain | `capybara`       |
| Disaster Girl            | smug / chaos                | `duckling`       |
| Two Paths                | two paths / hard choice     | `tortoise`       |
| Mother Ignoring Kid      | neglect / ignoring          | `flamingo`       |
| Expanding Brain          | escalating self-regard      | `goat`           |

29 briefs are uncast. That is the drawing backlog, in priority order of how often
the emotion actually appears in play.

## Adding a template

1. Pick an uncast brief. Draw `public/memes/<id>.svg` at `viewBox="0 0 640 420"`.
2. Keep the subject clear of the top and bottom ~70px — captions overlay there.
3. **Append** to `TEMPLATES` in `src/protocol.ts`. Never reorder or insert.
   Template indices travel over the wire (`server/game.ts:124`, `:206`) and are
   persisted in saved collections as `template:number` (`src/party-ui.tsx:35`).
   Reordering repoints every meme a player has already saved.
4. Set `castAs` on the brief it fills.
