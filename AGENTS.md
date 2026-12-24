# Agent instructions

## Shipping changes

- **Always push all completed changes directly to the `main` branch.** Do not leave finished work uncommitted, on another branch or in an open pull request.
- **Changes must build cleanly.** Run `npm run build` (type check plus production build) before every push, and do not push if it fails.
- **Every push to `main` deploys automatically to GitHub Pages** through `.github/workflows/deploy.yml`. After pushing, confirm the run succeeded (`gh run watch`) and that https://krugou.github.io/live-aurora-canvas/ loads. If the deployment fails, fix it straight away.

## Project notes

- `lively/LivelyProperties.json` is the single source of setting names and defaults. `src/settings.ts` imports it. Palette order must match `src/palettes.ts`.
- `lively/` is copied into `dist/`, and the build zips `dist/` into `live-aurora-canvas.zip`, the importable Lively package.
- Lively gives URL wallpapers no pause events or Customise menu. Those need the zip. Keep both routes working.
- Lively's pause hook is the global `livelyWallpaperPlaybackChanged`. The `lively-pause` and `lively-resume` DOM events are extras of this page.
- The build must also run from `file://`, so the script is a plain deferred one, not a module.
- Simulated space weather must always be labelled `DEMO` in the readout. A single missing reading shows as `--`.
- NOAA and Open-Meteo are free shared services: keep the polling intervals and the back-off in `src/weather.ts`.
- This runs all day on a desktop: keep the 30 fps cap, stop the loop while paused, and ease every change.
- The empty sky is exactly `#050608`.
