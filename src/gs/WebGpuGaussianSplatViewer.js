import { createViewer } from '@playcanvas/supersplat-viewer/viewer';
import { defaultSettings } from '@playcanvas/supersplat-viewer/settings';
import { easeInOut, interpolatePose } from './cameraMath';

/**
 * SuperSplat's official WebGPU viewer with its real Performance Mode enabled.
 * The public viewer API owns the stochastic renderer; this wrapper only exposes
 * the camera methods required by the apartment-tour transition controller.
 */
export class WebGpuGaussianSplatViewer {
  constructor(container, { url, debug = false } = {}) {
    this.container = container;
    this.url = url;
    this.debug = debug;
    this.viewer = null;
    this.camera = null;
    this.activeFov = null;
    this.ready = false;
    this.destroyed = false;
  }

  async initialize() {
    try {
      this.viewer = await createViewer({
        container: this.container,
        settings: defaultSettings('environment'),
        contentUrl: this.url,
        renderer: 'webgpu',
        ui: false,
        noanim: true,
        exposeGlobals: true,
        framesInFlight: 1,
        // The official camera-state hook is exposed by the debug controller.
        // We hide that controller immediately after initialization below.
        debug: true,
      });

      // createViewer may fall back to WebGL when WebGPU is unavailable. In that
      // case this class declines ownership so main.js can use the legacy viewer.
      if (this.viewer.app.graphicsDevice.deviceType !== 'webgpu') {
        this.destroy();
        return false;
      }

      // Keep the real SuperSplat Performance Mode permanently enabled. The
      // viewer has no UI in this integration, but this guard also protects
      // against a stale local-storage preference or external state changes.
      this.viewer.state.performanceMode = true;
      this.viewer.events.on('performanceMode:changed', (enabled) => {
        if (!enabled && !this.destroyed) this.viewer.state.performanceMode = true;
      });
      // Use the lowest quality budget as well. Performance Mode changes the
      // renderer to stochastic rendering; the quality level controls the splat
      // budget and render resolution.
      this.viewer.state.quality = 'performance';
      this.viewer.events.on('quality:changed', (quality) => {
        if (quality !== 'performance' && !this.destroyed) {
          this.viewer.state.quality = 'performance';
        }
      });
      this.camera = this.viewer.app.root.findByName('camera');
      if (!this.camera) throw new Error('SuperSplat camera was not found.');

      // SuperSplat applies its internal camera to the entity on every update.
      // Keep its projection vertical, matching Photo Sphere Viewer.
      this.forceCameraProjection = () => {
        if (this.camera && !this.destroyed) this.camera.camera.horizontalFov = false;
        if (this.camera && !this.destroyed && this.activeFov != null) {
          // FlyController writes its own default FOV during update. Apply the
          // tour FOV after that update so the rendered camera matches the pano.
          this.camera.camera.fov = this.activeFov;
        }
      };
      this.viewer.app.on('update', this.forceCameraProjection);

      // createViewer resolves when the GPU device exists and loading starts,
      // not when the first complete splat frame is visible. Do not let the
      // transition controller reveal this layer until that first frame exists.
      if (!this.viewer.state.loaded) {
        await new Promise((resolve) => {
          this.viewer.events.once('loaded:changed', resolve);
        });
      }
      this.container.querySelector('.sse-debug-panel')?.style.setProperty('display', 'none', 'important');
      this.ready = true;
      return true;
    } catch (error) {
      console.warn('WebGPU Gaussian Splat viewer unavailable; using fallback.', error);
      this.destroy();
      return false;
    }
  }

  setCameraPose(pose) {
    if (!this.camera || this.destroyed) return;
    this.activeFov = pose.fov;
    this.camera.setPosition(pose.position);
    this.camera.setRotation(pose.rotation);
    const angles = pose.angles ?? this.camera.getEulerAngles();
    const snapshot = {
      position: [pose.position.x, pose.position.y, pose.position.z],
      angles: [angles.x, angles.y, angles.z],
      distance: 1,
      fov: pose.fov,
      mode: 'fly',
    };
    if (typeof window.setCameraState === 'function') {
      window.setCameraState(snapshot);
    } else {
      this.camera.camera.fov = pose.fov;
    }
    this.camera.camera.horizontalFov = false;
    this.camera.camera.fov = pose.fov;
    this.viewer.app.renderNextFrame = true;
  }

  warmup(frameCount = 18) {
    return new Promise((resolve) => {
      let frames = 0;
      const tick = () => {
        if (this.destroyed || frames++ >= frameCount) resolve();
        else requestAnimationFrame(tick);
      };
      this.viewer.app.renderNextFrame = true;
      requestAnimationFrame(tick);
    });
  }

  async animateCamera(startPose, endPose, duration) {
    if (!this.ready) return;
    return new Promise((resolve) => {
      const started = performance.now();
      const tick = (now) => {
        if (this.destroyed) return resolve();
        const progress = Math.min(1, (now - started) / duration);
        this.setCameraPose(interpolatePose(startPose, endPose, easeInOut(progress)));
        if (progress < 1) requestAnimationFrame(tick);
        else resolve();
      };
      requestAnimationFrame(tick);
    });
  }

  destroy() {
    this.destroyed = true;
    if (this.viewer?.app && this.forceCameraProjection) {
      this.viewer.app.off('update', this.forceCameraProjection);
    }
    this.viewer?.destroy();
    this.viewer = null;
    this.camera = null;
    this.ready = false;
  }
}
