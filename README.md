# norn

A tactile, registration-free group scheduling web app where dates and time slots organically melt together.

Live: [norn.lingmulongtai.dev](https://norn.lingmulongtai.dev)

## Features

- **Liquid-melting calendar & time grids** — WebGL2 analytical Gaussian-convolved SDF (`erf` product with `fwidth` anti-aliasing and Canvas2D fallback) with damped spring physics, smooth concave inner fillets, and a gliding hover puddle.
- **Liquid Glass sliding controls** — Draggable segmented controls with spring velocity stretch, optical glass elevation, and rubber-band bounds.
- **Three scheduling granularities** — Date-only (`日単位`), custom time periods (`時間帯`), and scrollable 30/60/120-minute grids (`時間刻み`) with sticky date headers and time axis.
- **Calendar import & auto-fill** — Overlay busy events privately in the browser from Google Calendar (OAuth or iCal URL), Apple/Outlook iCal URLs, or local `.ics` files (including RFC 5545 `RRULE` recurrence expansion), with configurable travel buffers and one-click free-slot fill.
- **Dedicated results view & effortless self-edit** — Shareable answer URL (`/e/<id>`) and results-only URL (`/e/<id>?view=results`), topographic liquid heatmap, consecutive time-block merging, member-hover live morphing, organizer decision/passcode lock, and Google Calendar / `.ics` export.

## Development

```bash
npm install
npm run dev
```

Local development persists events to `data/store.json`. On Vercel, setting `BLOB_READ_WRITE_TOKEN` (private Vercel Blob store) switches persistence automatically to Vercel Blob with zero code changes.

## License

Source-Available under **MIT + No Capture License (MITNC-1.1)** — see [LICENSE](./LICENSE).
