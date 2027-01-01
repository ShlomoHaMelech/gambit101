# Gambit101

<p align="center">
  <img src="https://gambit101.com/assets/gambit-general.webp" alt="The Gambit General" width="180" />
</p>

**Conquer the opening.**

176 free chess opening, gambit, and defense lessons plus 10 endgame
lessons with the Gambit General, and a free game Analyzer.
No account, no ads.

**Play it live: https://gambit101.com**

## How it works

1. **Learn** — the Gambit General walks you through each opening move by move.
2. **Drill** — recall the line from memory, with hints when you need them.
3. **Play it out** — test the opening against the General, matched to your level (200–2000).
4. **Analyzer** — pair your Lichess and/or Chess.com account (public games only,
   never a password), or paste a PGN, and get a Stockfish review of your game:
   move classifications (Masterstroke, Genius, Sharp, Strong, Sound, Best,
   Book, Inaccuracy, Mistake, Blunder, Missed opportunity), accuracy, key
   moments, retry-this-moment training, opening detection, a personal
   opening report, and a recommendation for what to train next.

Plus a Daily Trap, spaced repetition for mastered lessons, an opening quiz
for first-time visitors, "I'm feeling lucky," mistake review, challenge
links, customizable piece sets, saved progress on your device, installable
PWA with offline lessons, and five languages (English, Spanish, Russian,
German, French).

## Repository layout

- `public/index.html` — the whole app (single file, no framework)
- `public/assets/` — icons, share image, service worker, Stockfish engine
- `assets-src/` — binary assets (images, Stockfish WASM) stored as
  base64 text; `node build.mjs` decodes them into `public/`
- `functions/api/` — Cloudflare Pages Functions: Chess.com proxy,
  anonymous feedback, anonymous visit counting (no IP, cookies, or
  user-agent stored)
- `wrangler.toml` — Cloudflare Pages config (output dir `public`)

Hosted on Cloudflare Pages (free tier). Build command `node build.mjs`,
build output directory `public`.

## License notes

- Chess piece artwork: Cburnett piece set by Colin M. L. Burnett, via
  Wikimedia Commons, BSD 3-Clause.
- Caliente piece set by Leonid Gordenin ("avi"), CC BY-SA 4.0.
- Cartoon piece set: RhosGFX vector chess pieces, CC0 1.0.
- Stockfish 19 (lite, single-threaded) is GPLv3, used unmodified as a
  separate engine process; source at https://github.com/official-stockfish/Stockfish
