import { createViewer } from '@playcanvas/supersplat-viewer/viewer';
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
    this.ready = false;
    this.destroyed = false;
  }

  async initialize() {
    try {
      this.viewer = await createViewer({
        container: this.container,
        settings: {},
        contentUrl: this.url,
        renderer: 'webgpu',
        ui: false,
        framesInFlight: 1,
        debug: this.debug,
      });

      // createViewer may fall back to WebGL when WebGPU is unavailable. In that
      // case this class declines ownership so main.js can use the legacy viewer.
      if (this.viewer.app.graphicsDevice.deviceType !== 'webgpu') {
        this.destroy();
        return false;
      }

      this.viewer.state.performanceMode = true;
      this.camera = this.viewer.app.root.findByName('camera');
      if (!this.camera) throw new Error('SuperSplat camera was not found.');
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
    this.camera.setPosition(pose.position);
    this.camera.setRotation(pose.rotation);
    this.camera.camera.fov = pose.fov;
    this.camera.camera.horizontalFov = false;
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
    this.viewer?.destroy();
    this.viewer = null;
    this.camera = null;
    this.ready = false;
  }
}
