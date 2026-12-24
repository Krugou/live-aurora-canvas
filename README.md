# Live Aurora Canvas

Slow northern lights over a matte black sky, for [Lively Wallpaper](https://www.rocksdanister.com/lively/). The curtains follow live NOAA space weather and the cloud cover at your location. No API keys.

**Live:** https://krugou.github.io/live-aurora-canvas/

![Live Aurora Canvas](lively/thumbnail.png)

## Add it to Lively

| | Lively package | Pasted URL |
| --- | --- | --- |
| Aurora, live data, readout | Yes | Yes |
| Customise menu | Yes | No, use the query string |
| Explicit pause event | Yes | No, relies on Lively suspending the page |
| Updates by itself | No | Yes |

- **Package:** download [live-aurora-canvas.zip](https://krugou.github.io/live-aurora-canvas/live-aurora-canvas.zip) and drag it onto the Lively window.
- **URL:** choose Add wallpaper in Lively and paste the live address.

## Settings

| Name | Values | Default |
| --- | --- | --- |
| `latitude` | -90 to 90 | 69.65 (Tromsø) |
| `longitude` | -180 to 180 | 18.96 |
| `ribbonIntensity` | 0 to 100 | 60 |
| `animationSpeed` | 0 to 100 | 40 |
| `telemetry` | true or false | true |
| `palette` | `classic`, `violet`, `mono` | `classic` |

For a URL wallpaper, put them in the address: `https://krugou.github.io/live-aurora-canvas/?latitude=60.17&longitude=24.94&palette=violet`

Add `demo` to simulate the space weather, or `demo=0` to `demo=100` to hold it at one level from calm to storm.

## What drives the lights

| Reading | Source | Effect |
| --- | --- | --- |
| Kp index | NOAA SWPC, every 5 min | Curtain height, brightness, color |
| Bz | NOAA SWPC, every 3 min | Southward (negative) adds height, brightness, violet tops and sharper rays |
| Solar wind speed | NOAA SWPC, every 3 min | Ripple speed, ray sharpness |
| Cloud cover | Open-Meteo, every 20 min | Veils the lights and hides the stars |

The aurora shows global activity, so it is not a forecast of what is visible from your location. Coordinates are rounded to two decimals and sent only to Open-Meteo.

If a feed fails, the last reading is kept until it is too old, then shows as `--`. If no NOAA reading is usable, the wallpaper simulates a slow storm cycle and the readout starts with `DEMO`. Failed requests are retried after 1 minute, backing off to about 30.

## Develop

```sh
npm install
npm run dev
npm run build
```

Pushing to `main` builds and deploys to GitHub Pages. Weather data by [NOAA SWPC](https://www.swpc.noaa.gov/) and [Open-Meteo](https://open-meteo.com/).
