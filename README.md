# norn

A tactile, registration-free group scheduling web app where dates and time slots organically melt together.

Live: [norn.lingmulongtai.dev](https://norn.lingmulongtai.dev)

## Features

- **Liquid-melting calendar & time grids** — WebGL2 analytical Gaussian-convolved SDF (`erf` product with `fwidth` anti-aliasing and Canvas2D fallback) with damped spring physics, smooth concave inner fillets, a gliding hover puddle, and automatic Light / Dark theme palettes.
- **Liquid Glass sliding controls & custom event backgrounds** — Native `@glass-hq/liquid-glass` controls with optical refraction over custom event cover photos or curated presets (clear full-bleed background with top-only header gradient blur), plus full Light / Dark / System theme support.
- **Four scheduling granularities** — Date-only (`日単位`), custom time periods (`時間帯`), scrollable 30/60/120-minute grids (`時間刻み`) with mobile paint/scroll toggle and bulk row/column selection, and irregular custom date+time lists (`個別枠`).
- **Calendar import & auto-fill (organizer + respondent)** — Overlay busy events privately in the browser from Google Calendar (OAuth multi-calendar or iCal URL), Apple/Outlook iCal URLs, or local `.ics` files (including RFC 5545 `RRULE` recurrence expansion), with configurable travel buffers and one-click free-slot fill—both when creating a poll and when answering.
- **Privacy, cross-device editing & organizer tools** — Linked visibility controls (`public`, `anonymous`, `organizer_only`), multi-response control, "none work (unavailable)" replies, duplicate-name conflict guard, shareable organizer links (`#manage=`), cross-device personal edit links (`#edit=`) & optional response passcodes, ○△× matrix view with required-participant filtering & CSV copy, QR code & invite/decision announcement copy, timezone conversion, and Google Calendar / `.ics` export.
- **Dynamic OGP cards & 6-language localization** — Server-generated 1200×630 OGP link preview images featuring the event title, candidate range, deadline, and cover photo, plus full Japanese, English, Simplified Chinese, Traditional Chinese, Korean, and Spanish support.

## Development

```bash
npm install
npm run dev
```

Local development persists events to `data/store.json` and uploaded cover images to `data/covers/`. On Vercel, linking **Neon Postgres** (`DATABASE_URL`) switches poll & response storage to atomic per-row Postgres tables (with automatic one-time migration from legacy Blob data), while `BLOB_READ_WRITE_TOKEN` stores uploaded cover images.

## License

Source-Available under **MIT + No Capture License (MITNC-1.1)** — see [LICENSE](./LICENSE).
