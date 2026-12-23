# Weatherform

Weatherform is an interactive 3D weather sandbox set on a floating island. Shape clouds, rain, fog and wind by hand, scrub through a day or a year, or sync the island with the current weather in a real city.

[Open the live demo](https://weatherform.dzlabs.workers.dev)

![Weatherform in daylight, with a mountain village, lake and waterfall surrounded by weather controls](docs/weatherform-preview.jpg)

## Features

- **Paint the weather.** Place and move clouds, trigger lightning, draw wind paths, or paint fog over the terrain. Weather presets provide a starting point for manual adjustments.
- **Change the time and season.** Scrub the sun path, speed up the day, or move through the year. Light, foliage, snow and lake ice respond to the simulation.
- **Bring in a real city.** Search for a city to see current conditions and a short forecast. The island adapts its weather and lighting to the location.
- **Explore the island.** Orbit and zoom freely or choose a camera view. The interface adapts to touch screens, and the optional soundscape responds to the scene.

## Getting started

Use Node.js 22.12 or newer and a browser with WebGL 2. Live weather requires an internet connection. The simulator runs locally without an API key or an `.env` file.

```bash
npm ci
npm run dev
```

Open [localhost:5173](http://localhost:5173/).

## Controls

| Action | Desktop | Touch |
| --- | --- | --- |
| Rotate the camera | Drag with Look selected. Right-drag with any tool. | Drag with Look selected or swipe with two fingers with any tool. |
| Zoom | Scroll | Pinch |
| Choose a weather tool | Click the dock or press `1`–`7` | Tap the dock |
| Reset the weather | Click Reset or press `C` | Tap Reset |
| Pause the clock | Click Pause or press `Space` | Open Time and tap Pause |
| Cycle the camera views | Use the view bar or press `V` | Tap a view at the top |
| Search for live weather | Use the Live panel or press `L` | Open Live and search for a city |
| Toggle audio | Click the speaker or press `M` | Tap the speaker |

## Tech stack

| Area | Technologies |
| --- | --- |
| Languages | TypeScript, HTML, CSS and GLSL |
| Interface | React, Zustand and CSS |
| 3D rendering | Three.js, React Three Fiber, Drei and Postprocessing |
| Audio | Web Audio API and MP3 field recordings |
| Tooling | Vite, npm and the TypeScript compiler |
| Live weather | Open-Meteo Forecast and Geocoding APIs |

## How it works

The island geometry, vegetation, village and weather effects are generated in code. React renders the controls, and Zustand exposes the simulation settings and readouts. The frame loop advances clouds, wind and lighting and updates the shader uniforms. A GPU accumulation map tracks wetness, snow and scorch marks on the terrain.

| Path | Responsibility |
| --- | --- |
| `src/app/` | Canvas, camera, quality settings and post-processing |
| `src/sim/` | Weather model, clock, seasons and live weather integration |
| `src/world/` | Procedural scene geometry, materials and weather effects |
| `src/ui/` | Desktop controls, mobile panels and status readouts |
| `src/audio/` and `public/sounds/` | Soundscape, audio mixing and packaged recordings |

## Build and preview

```bash
npm run typecheck
npm run build
npm run preview
```

The production output is written to `dist/`. The build uses relative asset paths and can be served from the root or a subdirectory of a static host.

## Data and credits

Weather data and city search come from [Open-Meteo](https://open-meteo.com/) under [CC BY 4.0](https://open-meteo.com/en/licence). Weatherform adapts the reported conditions to its stylized simulation.

The ambient soundscape combines synthesized audio with these [Freesound](https://freesound.org/) recordings.

| Sound | Recording |
| --- | --- |
| Light rain and distant thunder | [soundrecorder7 #167034](https://freesound.org/people/soundrecorder7/sounds/167034/), [aesqe #39890](https://freesound.org/people/aesqe/sounds/39890/) |
| Thunder | [Dave Welsh #194364](https://freesound.org/people/Dave%20Welsh/sounds/194364/), [lennyboy #244053](https://freesound.org/people/lennyboy/sounds/244053/), [klangfabrik #495483](https://freesound.org/people/klangfabrik/sounds/495483/) |
| Waterfall and stream | [nsmusic #321886](https://freesound.org/people/nsmusic/sounds/321886/), [BurghRecords #446019](https://freesound.org/people/BurghRecords/sounds/446019/) |
| Fire | [kingsrow #181563](https://freesound.org/people/kingsrow/sounds/181563/), [TheWoodlandNomad #363092](https://freesound.org/people/TheWoodlandNomad/sounds/363092/) |
| Birds and night insects | [richwise #466242](https://freesound.org/people/richwise/sounds/466242/), [sengjinn #175020](https://freesound.org/people/sengjinn/sounds/175020/) |
| Wind | [TRP #575245](https://freesound.org/people/TRP/sounds/575245/) |

The processed loops are included in `public/sounds/`. To regenerate them from the raw recordings in `sounds-src/`, stop the regular dev server, run `npm run prep:sounds` and open [the local sound tool](http://127.0.0.1:5173/tools/sounds.html).

## Copyright

Copyright © 2026 Dmytro Zhuravlov. All rights reserved.

See [LICENSE](LICENSE) for the terms that apply to the original project materials.

Third-party dependencies, weather data, and audio recordings are subject to their respective licenses.
