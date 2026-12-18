# CueTidy

**See what changed. Catch what broke.** CueTidy checks an SRT or WebVTT subtitle file before delivery, and compares a new version with a previous version. It is for people reviewing captions without sharing unpublished footage or text with a service.

## Quick start

1. Serve the repository folder: `python3 -m http.server 8768 --bind 127.0.0.1`.
2. Open `http://127.0.0.1:8768` or use the deployed site. The app uses ES modules, so opening the source directly as a file is not supported.
3. Try the built-in synthetic example, or open/drop/paste your current subtitles. Add the previous version to get a comparison.
4. Review the warnings and suggested differences. Save JSON if useful. It includes subtitle text; only share the report with people allowed to see the source subtitles.

No account, dependencies, API keys, analytics, uploads, or database. The site assets load from the host, but the app processes inputs in browser memory and does not send them over the network. The browser does not persist inputs across reloads. Files are not edited. Manual timing/text review remains necessary.

## What v0.1 checks

- Parse issues, bad cue durations, chronological order, overlaps, empty text, reading speed, and longest visible line.
- Default starting points: 20 characters/second, 42 characters/line, 0.8–7 seconds. These are adjustable and do **not** certify compliance with any delivery standard.
- Compare matching cues, with per-cue changes in text and timing, added/removed cues, and new/resolved warning types.
- Comparison first matches normalized visible text, then uses nearby timing; repeated dialogue, reordered scenes, split/merged subtitles, large shifts, and overlapping tracks can produce imperfect matches. It does not infer a better timeline, validate translations, or know audio/shot boundaries. It flags overlapping cues for review, not automatic rejection.
- Supports UTF-8 SRT or VTT up to 500 KB and 4,000 cues per file. Not a complete specification validator. Export includes all parsed results; screen shows at most 200 matching rows. The supplied demo is fictional and labeled as an example; it is not user or traction data.

## Development

Use Node.js 20+ (Unicode grapheme segmentation) and run `node --test`. HTML, CSS, UI and deterministic analysis live at the repository root. Deploy the repository root on any static host that serves `.mjs` as JavaScript. No build step.

Please report reproducible bugs with a short **synthetic** cue sample, expected and actual output, and your browser/version. Do not share production subtitles without permission. See [CONTRIBUTING.md](CONTRIBUTING.md).

License: [0BSD](LICENSE).

