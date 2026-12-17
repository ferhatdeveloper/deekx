# Deekx brand

Short usage rules for the Deekx remote-support SaaS client (multi-tenant / white-label ready).

## Assets

| File | Use |
|------|-----|
| `public/brand/deekx-logo.svg` | Full horizontal logo (mark + wordmark) on light UI |
| `public/brand/deekx-logo-white.svg` | Full logo on dark or teal headers |
| `public/brand/deekx-mark.svg` | Icon-only mark (nav, favicon source, app tile) |
| `public/favicon.svg` | Browser favicon (same as mark) |

Do not add “RustDesk”, “Alpemix”, or third-party engine names to logos or splash art.

## Colors

| Token | Hex | Role |
|-------|-----|------|
| Accent | `#0d9488` | Primary teal — mark tile, CTAs, focus |
| Accent deep | `#0f766e` | Gradients / pressed states |
| Accent soft | `#99f6e4` / `#5eead4` | Node highlight only |
| Ink | `#0f172a` | Wordmark on light backgrounds |
| White | `#ffffff` | Wordmark / mark on dark or teal headers |

Avoid purple / violet “AI” palettes. Keep teal as the sole brand accent unless a tenant overrides it (see white-label).

## Clear space

- Keep empty margin around the mark of at least **1/8 of the mark width** on all sides.
- Do not place text, badges, or UI chrome inside the rounded tile.
- Minimum mark size: **16×16 CSS px** (favicon), **24×24** in chrome; prefer **32×32+** in product UI.
- Minimum full logo height: **24 CSS px** (wordmark may become hard to read below that — use mark-only).

## Mark motif

Geometric **D** on a rounded teal tile, with two linked **connection nodes** in the counter (remote-session cue) and a small soft highlight node. Keep path geometry intact; do not redraw as a letterform font.

Wordmark **Deekx** is pure SVG path outlines (bold geometric sans). Do not substitute live `<text>` in shipping assets unless regenerating outlines from the same weight.

## Light vs dark headers

- Light surfaces → `deekx-logo.svg` (slate wordmark).
- Dark or teal headers → `deekx-logo-white.svg` (white tile + teal D + white wordmark).
- Never place the teal-tile mark on a same-hue teal bar without enough contrast; prefer the white logo variant.

## SaaS white-label

Tenants may replace:

1. Wordmark string / logo SVG paths  
2. Accent hex (map `--dx-accent` and mark fill)  
3. Product name in window title / splash  

Keep the **connection-node D** structure if the build is still “Deekx-powered”; otherwise supply a full tenant asset set and leave these files unused. Engine / vendor names stay out of customer-facing chrome.

## Regenerating desktop icons

From repo root:

```bash
bash scripts/generate-icons-from-svg.sh
```

Writes PNGs / ICO / ICNS under `src-tauri/icons/` from `public/brand/deekx-mark.svg`.
