import * as pc from 'playcanvas';
import { easeInOut, interpolatePose } from './cameraMath';

export class GaussianSplatViewer {
  constructor(container, {
    url,
    debug = false,
    performanceMode = false,
    performanceScale = 1,
    performanceSplatBudget = 0,
  } = {}) {
    this.container = container;
    this.url = url;
    this.debug = debug;
    this.performanceMode = performanceMode;
    this.performanceScale = performanceScale;
    this.performanceSplatBudget = performanceSplatBudget;
    this.resolutionScale = 1;
    this.supportsTaa = false;
    this.canvas = document.createElement('canvas');
    this.canvas.setAttribute('aria-hidden', 'true');
    container.append(this.canvas);
    this.app = null;
    this.camera = null;
    this.asset = null;
    this.ready = false;
    this.destroyed = false;
    this.resizeObserver = null;
  }

  async initialize() {
    try {
      this.app = new pc.Application(this.canvas, {
        graphicsDeviceOptions: { antialias: false, alpha: true, powerPreference: 'high-performance' },
      });
      this.app.setCanvasFillMode(pc.FILLMODE_NONE);
      // The actual drawing-buffer size is controlled by resize(). Do not leave
      // PlayCanvas in fixed 1x1 resolution: that makes the WebGL canvas appear
      // as a solid background even when its CSS size fills the viewport.
      this.app.scene.ambientLight = new pc.Color(0.7, 0.7, 0.7);
      // Keep streamed SOG data resident and avoid a global splat cap that can
      // make the reconstruction visibly fall back to coarse/raw splats during moves.
      this.app.scene.gsplat.splatBudget = this.performanceMode
        ? this.performanceSplatBudget
        : 0;
      this.app.scene.gsplat.cooldownTicks = 600;
      this.app.scene.gsplat.lodUnderfillLimit = 4;

      this.camera = new pc.Entity('gs-camera');
      this.camera.addComponent('camera', {
        clearColor: new pc.Color(0.02, 0.03, 0.05, 1),
        fov: 75,
        nearClip: 0.01,
        farClip: 100,
      });
      this.app.root.addChild(this.camera);
      this.app.start();
      this.resize();
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(this.container);

      this.asset = new pc.Asset('StreamedSOG', 'gsplat', { url: this.url });
      await new Promise((resolve, reject) => {
        this.asset.once('load', resolve);
        this.asset.once('error', reject);
        this.app.assets.add(this.asset);
        this.app.assets.load(this.asset);
      });
      const splat = new pc.Entity('gsplat');
      // The reconstruction's X/Y axes are opposite to the tour coordinate
      // system. Reflect only the splat asset; camera positions remain in tour space.
      splat.setLocalScale(-1, -1, 1);
      splat.addComponent('gsplat', { asset: this.asset, unified: true });
      this.app.root.addChild(splat);
      // Let the renderer build its initial GPU data before transitions reveal it.
      await this.warmup(8);
      this.ready = true;
      return true;
    } catch (error) {
      console.error('Gaussian Splat initialization failed', error);
      this.destroy();
      return false;
    }
  }

  setCameraPose(pose) {
    if (!this.camera || this.destroyed) return;
    this.camera.setPosition(pose.position);
    this.camera.setRotation(pose.rotation);
    this.camera.camera.fov = pose.fov;
    // Photo Sphere Viewer exposes a vertical FOV, so keep PlayCanvas in vertical-FOV mode.
    this.camera.camera.horizontalFov = false;
  }

  setResolutionScale(value) {
    this.resolutionScale = Math.min(1, Math.max(0.5, Number(value) || 1));
    this.resize();
  }

  setSplatBudget(value) {
    const budget = Math.min(5000000, Math.max(100000, Math.round(Number(value) || 2000000)));
    const gsplat = this.app?.scene?.gsplat;
    if (!gsplat) return;
    gsplat.splatBudget = budget;
    this.app.renderNextFrame = true;
  }

  setTaaEnabled() {
    // The legacy WebGL renderer has no SuperSplat stochastic TAA pipeline.
  }

  warmup(frameCount = 18) {
    return new Promise((resolve) => {
      let frames = 0;
      const tick = () => {
        if (this.destroyed || frames++ >= frameCount) resolve();
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }

  async animateCamera(startPose, endPose, duration, posePath = null) {
    if (!this.ready) return;
    return new Promise((resolve) => {
      const started = performance.now();
      const tick = (now) => {
        if (this.destroyed) return resolve();
        const progress = Math.min(1, (now - started) / duration);
        const pose = posePath
          ? posePath[Math.min(posePath.length - 1, Math.round(progress * (posePath.length - 1)))]
          : interpolatePose(startPose, endPose, easeInOut(progress));
        this.setCameraPose(pose);
        if (progress < 1) requestAnimationFrame(tick);
        else resolve();
      };
      requestAnimationFrame(tick);
    });
  }

  resize() {
    if (this.app && this.container.clientWidth && this.container.clientHeight) {
      const scale = (this.performanceMode ? this.performanceScale : 1) * this.resolutionScale;
      const pixelRatio = window.devicePixelRatio || 1;
      const width = Math.max(1, Math.round(this.container.clientWidth * pixelRatio * scale));
      const height = Math.max(1, Math.round(this.container.clientHeight * pixelRatio * scale));
      const graphicsDevice = this.app.graphicsDevice;
      if (graphicsDevice.width !== width || graphicsDevice.height !== height) {
        graphicsDevice.setResolution(width, height);
      }
    }
  }

  destroy() {
    this.destroyed = true;
    this.resizeObserver?.disconnect();
    // PlayCanvas can leave graphicsDevice unset when an asset load fails.
    // Application.destroy() assumes it exists, so only destroy a fully created
    // app and still release the canvas in the partial-initialization case.
    if (this.app?.graphicsDevice) this.app.destroy();
    this.app = null;
    this.canvas.remove();
  }
}
