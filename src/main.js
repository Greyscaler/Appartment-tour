import { Viewer } from '@photo-sphere-viewer/core';
import { VirtualTourPlugin } from '@photo-sphere-viewer/virtual-tour-plugin';
import '@photo-sphere-viewer/core/index.css';
import '@photo-sphere-viewer/virtual-tour-plugin/index.css';
import '@playcanvas/supersplat-viewer/viewer.css';
import './style.css';
import { GaussianSplatViewer } from './gs/GaussianSplatViewer';
import { WebGpuGaussianSplatViewer } from './gs/WebGpuGaussianSplatViewer';
import { GS_TRANSITION_CONFIG, TransitionController } from './gs/TransitionController';
import { panoramaToWorldDirection, poseFromDirection } from './gs/cameraMath';

// Increase this value to spread multiple navigation arrows farther apart.
// The value is in radians: 0.14 ≈ 8 degrees per arrow step.
// Increase this value to move navigation arrows farther from the center.
// 1 is the plugin default; values above 1 increase the circle radius.
const ARROW_RADIUS = 1.35;

const viewerElement = document.querySelector('#viewer');
const gsLayer = document.querySelector('#gs-layer');
const loader = document.querySelector('#loader');
const errorElement = document.querySelector('#error');
const sceneTitle = document.querySelector('#scene-title');
const sceneDescription = document.querySelector('#scene-description');
const sceneList = document.querySelector('#scene-list');
const scenePosition = document.querySelector('#scene-position');
const splatBudgetInput = document.querySelector('#splat-budget');
const splatBudgetValue = document.querySelector('#splat-budget-value');
const resolutionScaleInput = document.querySelector('#resolution-scale');
const resolutionScaleValue = document.querySelector('#resolution-scale-value');
const taaToggle = document.querySelector('#taa-toggle');
const taaControl = document.querySelector('#taa-control');
const webGpuToggle = document.querySelector('#webgpu-toggle');
const renderFields = document.querySelector('#render-fields');
const controlsToggle = document.querySelector('#controls-toggle');
const commitHash = document.querySelector('#commit-hash');

let tourData;
let virtualTour;
let panoramaViewer;
let currentSceneId;
let transitionController;
let originalSetCurrentNode;
let gsViewer;
let gsSwitching = false;
let pendingRenderer;
let rendererRetryTimer;

function setResolutionScale(value) {
  const scale = Math.min(1, Math.max(0.5, Number(value) || 1));
  resolutionScaleInput.value = String(scale);
  resolutionScaleValue.value = `${Math.round(scale * 100)}%`;
  resolutionScaleValue.textContent = `${Math.round(scale * 100)}%`;
  gsViewer?.setResolutionScale(scale);
}

function formatSplatBudget(value) {
  const budget = Number(value) || 2000000;
  return budget >= 1000000 ? `${(budget / 1000000).toFixed(1)}M` : `${Math.round(budget / 1000)}K`;
}

function setSplatBudget(value) {
  const budget = Math.min(5000000, Math.max(100000, Math.round(Number(value) || 2000000)));
  splatBudgetInput.value = String(budget);
  splatBudgetValue.value = formatSplatBudget(budget);
  splatBudgetValue.textContent = formatSplatBudget(budget);
  gsViewer?.setSplatBudget(budget);
}

function isMobileDevice() {
  const coarsePointer = window.matchMedia('(pointer: coarse)').matches;
  const mobileUserAgent = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  return coarsePointer || mobileUserAgent;
}

const mobilePerformancePreset = isMobileDevice();
commitHash.textContent = __APP_COMMIT__;
webGpuToggle.checked = mobilePerformancePreset;
setSplatBudget(mobilePerformancePreset ? 1000000 : 5000000);

splatBudgetInput.addEventListener('input', ({ target }) => setSplatBudget(target.value));
resolutionScaleInput.addEventListener('input', ({ target }) => setResolutionScale(target.value));
taaToggle.addEventListener('change', ({ target }) => gsViewer?.setTaaEnabled(target.checked));
controlsToggle.addEventListener('click', () => {
  const hidden = renderFields.hidden;
  renderFields.hidden = !hidden;
  controlsToggle.textContent = hidden ? 'Hide' : 'Show';
  controlsToggle.setAttribute('aria-expanded', String(hidden));
});

function currentGsPose() {
  const scene = tourData?.scenes.find((item) => item.id === currentSceneId);
  if (!scene || !panoramaViewer) return null;
  const position = panoramaViewer.getPosition();
  const fov = panoramaViewer.dataHelper.zoomLevelToFov(panoramaViewer.getZoomLevel());
  return poseFromDirection(scene.position, panoramaToWorldDirection(scene, position.yaw, position.pitch), fov);
}

function scheduleGsRendererSwitch(useWebGpu) {
  pendingRenderer = useWebGpu;
  if (rendererRetryTimer) return;

  const retry = () => {
    rendererRetryTimer = null;
    if (!transitionController || transitionController.active || gsSwitching) {
      rendererRetryTimer = window.setTimeout(retry, 100);
      return;
    }
    const requestedRenderer = pendingRenderer;
    pendingRenderer = undefined;
    if (requestedRenderer !== undefined) void switchGsRenderer(requestedRenderer);
  };

  retry();
}

async function switchGsRenderer(useWebGpu) {
  if (gsSwitching || !gsViewer || !transitionController) return;
  const currentIsWebGpu = gsViewer instanceof WebGpuGaussianSplatViewer;
  if (currentIsWebGpu === useWebGpu) return;

  gsSwitching = true;
  webGpuToggle.disabled = true;
  const previousViewer = gsViewer;
  const pose = currentGsPose();
  const nextViewer = useWebGpu
    ? new WebGpuGaussianSplatViewer(gsLayer, {
        url: `${import.meta.env.BASE_URL}splat/lod-meta.json`,
        debug: GS_TRANSITION_CONFIG.debug,
      })
    : new GaussianSplatViewer(gsLayer, {
        url: `${import.meta.env.BASE_URL}splat/lod-meta.json`,
        debug: GS_TRANSITION_CONFIG.debug,
      });

  try {
    const ready = await nextViewer.initialize();
    if (!ready) throw new Error('The selected Gaussian splat renderer is unavailable.');
    gsViewer = nextViewer;
    transitionController.gsViewer = nextViewer;
    taaToggle.disabled = !nextViewer.supportsTaa;
    taaControl.hidden = !nextViewer.supportsTaa;
    setSplatBudget(splatBudgetInput.value);
    setResolutionScale(resolutionScaleInput.value);
    nextViewer.setTaaEnabled(taaToggle.checked);
    if (pose) nextViewer.setCameraPose(pose);
    previousViewer.destroy();
  } catch (error) {
    nextViewer.destroy();
    webGpuToggle.checked = currentIsWebGpu;
    console.warn('Could not switch Gaussian splat renderer.', error);
  } finally {
    webGpuToggle.disabled = false;
    gsSwitching = false;
  }
}

webGpuToggle.addEventListener('change', ({ target }) => {
  scheduleGsRendererSwitch(target.checked);
});

function showError(message) {
  loader.hidden = true;
  errorElement.textContent = message;
  errorElement.hidden = false;
}

function resolvePanoramaUrl(url) {
  return new URL(url, new URL(import.meta.env.BASE_URL, window.location.href)).href;
}

function validateTour(data) {
  if (!data || !Array.isArray(data.scenes) || data.scenes.length === 0) {
    throw new Error('Tour data must contain a non-empty scenes array.');
  }

  const ids = new Set();
  for (const scene of data.scenes) {
    if (!scene || typeof scene !== 'object') throw new Error('Each scene must be an object.');
    for (const field of ['id', 'panorama', 'title']) {
      if (typeof scene[field] !== 'string' || !scene[field].trim()) {
        throw new Error(`Scene is missing its required ${field}.`);
      }
    }
    if (ids.has(scene.id)) throw new Error(`Scene ID "${scene.id}" is duplicated.`);
    ids.add(scene.id);
    if (!Array.isArray(scene.links)) throw new Error(`Scene "${scene.id}" must have a links array.`);
  }

  for (const scene of data.scenes) {
    for (const link of scene.links) {
      if (!link || typeof link.nodeId !== 'string' || !ids.has(link.nodeId)) {
        throw new Error(`Scene "${scene.id}" contains a link to an unknown scene.`);
      }
      if (!link.position || typeof link.position.yaw !== 'number' || typeof link.position.pitch !== 'number') {
        throw new Error(`Link from "${scene.id}" to "${link.nodeId}" needs a yaw and pitch position.`);
      }
    }
  }
}

function normalizeAngle(angle) {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

function directionBetween(from, to) {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const dz = to[2] - from[2];
  const horizontalDistance = Math.hypot(dx, dz);
  return {
    // The panorama coordinate frame mirrors the tour's X axis.
    yaw: Math.atan2(-dx, dz),
    pitch: Math.atan2(dy, horizontalDistance),
  };
}

function getLinkPosition(scene, targetScene, fallbackPosition) {
  if (!Array.isArray(scene.position) || !Array.isArray(scene.cameraTarget) || !Array.isArray(targetScene?.position)) {
    return fallbackPosition;
  }

  const cameraDirection = directionBetween(scene.position, scene.cameraTarget);
  const linkDirection = directionBetween(scene.position, targetScene.position);
  return {
    yaw: normalizeAngle(linkDirection.yaw - cameraDirection.yaw),
    pitch: linkDirection.pitch - cameraDirection.pitch,
  };
}

function createViewerNodes(scenes) {
  return scenes.map((scene) => ({
    id: scene.id,
    panorama: resolvePanoramaUrl(scene.panorama),
    name: scene.title,
    caption: scene.description || scene.title,
    sphereCorrection: scene.sphereCorrection,
    links: scene.links.map((link) => ({
      nodeId: link.nodeId,
      position: getLinkPosition(scene, scenes.find((item) => item.id === link.nodeId), link.position),
      linkOffset: scene.links.length > 1
        ? {
            depth: ARROW_RADIUS,
          }
        : undefined,
      tooltip: link.label || `Go to ${scenes.find((item) => item.id === link.nodeId)?.title || 'next room'}`,
    })),
  }));
}

function renderSceneList(scenes) {
  sceneList.replaceChildren();
  scenes.forEach((scene, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'scene-button';
    button.dataset.sceneId = scene.id;
    button.innerHTML = `<span class="scene-number">${String(index + 1).padStart(2, '0')}</span><span class="scene-name">${scene.title}</span><span class="scene-arrow" aria-hidden="true">↗</span>`;
    button.addEventListener('click', () => transitionController?.navigateToScene(scene.id, originalSetCurrentNode));
    sceneList.append(button);
  });
}

function updateSceneDetails(sceneId) {
  const scene = tourData.scenes.find((item) => item.id === sceneId);
  if (!scene) return;
  currentSceneId = sceneId;
  sceneTitle.textContent = scene.title;
  sceneDescription.textContent = scene.description || 'Explore this room using the 3D markers.';
  scenePosition.textContent = `${String(tourData.scenes.findIndex((item) => item.id === sceneId) + 1).padStart(2, '0')} / ${String(tourData.scenes.length).padStart(2, '0')}`;
  document.querySelectorAll('.scene-button').forEach((button) => {
    const active = button.dataset.sceneId === sceneId;
    button.classList.toggle('active', active);
    button.setAttribute('aria-current', active ? 'page' : 'false');
  });
}

async function loadTour() {
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}tour.json`);
    if (!response.ok) throw new Error(`Could not load tour.json (${response.status}).`);
    tourData = await response.json();
    validateTour(tourData);
    renderSceneList(tourData.scenes);
    const createWebGpuViewer = () => new WebGpuGaussianSplatViewer(gsLayer, {
      url: `${import.meta.env.BASE_URL}splat/lod-meta.json`,
      debug: GS_TRANSITION_CONFIG.debug,
    });
    const createWebGlViewer = () => new GaussianSplatViewer(gsLayer, {
      url: `${import.meta.env.BASE_URL}splat/lod-meta.json`,
      debug: GS_TRANSITION_CONFIG.debug,
    });
    // Use WebGPU Performance on mobile and WebGL on desktop. If the preferred
    // renderer is unavailable, use the other one as a fallback.
    const preferredViewer = mobilePerformancePreset ? createWebGpuViewer() : createWebGlViewer();
    const createFallbackViewer = mobilePerformancePreset ? createWebGlViewer : createWebGpuViewer;
    const gsReadyPromise = preferredViewer.initialize().then(async (preferredReady) => {
      if (preferredReady) {
        gsViewer = preferredViewer;
        return true;
      }
      gsViewer = createFallbackViewer();
      return gsViewer.initialize();
    });

    const viewer = new Viewer({
      container: viewerElement,
      loadingImg: false,
      touchmoveTwoFingers: false,
      mousewheelCtrlKey: true,
      navbar: ['zoom', 'move', 'fullscreen'],
      plugins: [[VirtualTourPlugin, {
        positionMode: 'manual',
        renderMode: '3d',
        preload: true,
        transitionOptions: {
          showLoader: true,
          speed: '12rpm',
          rotation: true,
        },
      }]],
    });

    panoramaViewer = viewer;
    virtualTour = viewer.getPlugin(VirtualTourPlugin);
    originalSetCurrentNode = virtualTour.setCurrentNode.bind(virtualTour);
    virtualTour.addEventListener('node-changed', ({ node }) => updateSceneDetails(node.id));
    await virtualTour.setNodes(createViewerNodes(tourData.scenes), tourData.startScene || tourData.scenes[0].id);
    updateSceneDetails(currentSceneId || tourData.startScene || tourData.scenes[0].id);
    await gsReadyPromise;
    splatBudgetInput.disabled = typeof gsViewer?.setSplatBudget !== 'function';
    resolutionScaleInput.disabled = typeof gsViewer?.setResolutionScale !== 'function';
    taaToggle.disabled = !gsViewer?.supportsTaa;
    taaControl.hidden = !gsViewer?.supportsTaa;
    // The desktop preset intentionally starts in WebGL, but Performance must
    // remain available so the user can switch to WebGPU manually.
    webGpuToggle.disabled = false;
    webGpuToggle.checked = gsViewer instanceof WebGpuGaussianSplatViewer;
    setSplatBudget(splatBudgetInput.value);
    setResolutionScale(resolutionScaleInput.value);
    gsViewer?.setTaaEnabled(taaToggle.checked);
    transitionController = new TransitionController({
      viewer,
      virtualTour,
      scenes: tourData.scenes,
      gsViewer,
      viewerElement,
      config: GS_TRANSITION_CONFIG,
    });
    // The plugin's arrows call setCurrentNode internally. Wrap that public method so
    // arrows and the scene list share the same transition path.
    virtualTour.setCurrentNode = (sceneId, options, fromLink) =>
      transitionController.navigateToScene(sceneId, originalSetCurrentNode, options, fromLink);
    loader.hidden = true;
  } catch (error) {
    console.error(error);
    showError(error instanceof Error ? error.message : 'The tour could not be loaded.');
  }
}

loadTour();
