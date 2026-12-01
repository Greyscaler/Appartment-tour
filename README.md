# Harbor House 360° Apartment Tour

A small, modular panorama tour player built with Vite, JavaScript ES modules, Photo Sphere Viewer v5, and its Virtual Tour Plugin.

## Run locally

```bash
npm install
npm run dev
```

Open the local URL printed by Vite. `npm run build` creates the production site in `dist/`; `npm run preview` serves that build locally.

## Tour data

All tour content lives in [`public/tour.json`](./public/tour.json), so the player logic can be reused with a different apartment. The file contains a `startScene` ID and a `scenes` array. Every scene requires:

- `id`: unique string used by scene links
- `panorama`: absolute URL or path relative to `public/`
- `title`: display name
- `links`: array of neighboring scene links

Each link requires a `nodeId` that matches another scene and a `position` with numeric `yaw` and `pitch` values in radians. Optional `label` and scene `description` values improve the UI. Relative panorama paths are resolved against the deployed site base URL.

The app validates required fields, duplicate IDs, unknown connections, and marker positions before initializing the viewer. When a scene has `position` and `cameraTarget`, both are interpreted as local Cartesian `[x, y, z]` coordinates, with `y` as height. The player calculates each link direction relative to the current camera target. Replace the sample URLs with your own equirectangular panoramas, for example `panoramas/space-01.jpg` for `public/panoramas/space-01.jpg`.

## Deployment to GitHub Pages

The workflow in [`.github/workflows/deploy.yml`](./.github/workflows/deploy.yml) builds and deploys on pushes to `main`. Vite derives the project-site base path from `GITHUB_REPOSITORY`, so asset and JSON URLs work on `https://<user>.github.io/<repository>/`. In the repository settings, set Pages → Build and deployment → Source to **GitHub Actions**.

## Scope

This MVP includes the panorama viewer, 3D manual-position navigation markers, smooth plugin transitions, direction continuity handled by Photo Sphere Viewer, responsive controls, loading/error states, and external JSON configuration. COLMAP, automatic camera graphs, floor plans, and Gaussian Splatting transitions are intentionally not included.
# Apartment tour

This Vite application combines the existing Photo Sphere Viewer virtual tour with a background Gaussian Splat renderer. The panorama remains the final visible renderer; the splat layer is used only during movement between viewpoints.

## Development

```bash
npm install
npm run dev
```

Build and preview the production bundle with:

```bash
npm run build
npm run preview
```

The app uses `@playcanvas/supersplat-viewer` and `playcanvas`. The reconstruction is loaded once from `public/Appartment.sog` (the spelling is intentional) using Vite's `BASE_URL`, so GitHub Pages sub-path deployments continue to work.

## Camera and transitions

Each scene's `position` and `cameraTarget` in `public/tour.json` are preserved as the source of truth. Coordinates use X/Z for the horizontal plane and Y-up. The panorama's current yaw/pitch is converted relative to the scene's `cameraTarget`, then applied to the PlayCanvas camera. The final world direction is mapped back into the destination panorama before its fade-in.

Transition configuration lives in `src/gs/TransitionController.js`:

```js
const GS_TRANSITION_CONFIG = {
  enabled: true,
  duration: 1200,
  fadeOutDuration: 250,
  fadeInDuration: 250,
  debug: false,
};
```

The SOG is loaded once, while the PlayCanvas camera is translated and quaternion-interpolated for each navigation. If WebGL or SOG initialization fails, the app reports the issue in the console and falls back to normal panorama navigation.

## Deployment

Run `npm run build` and deploy the generated `dist` directory. `vite.config.js` contains the existing GitHub Pages base-path configuration.

The installed SuperSplat Viewer API does not expose a general arbitrary camera-pose setter. The integration therefore uses the supported PlayCanvas engine layer directly for precise per-frame camera control, without relying on SuperSplat Viewer private properties. Actual GPU/browser rendering still needs verification in a browser with WebGL support; the production build validates the module and asset wiring.
