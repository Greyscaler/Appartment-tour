import { panoramaToWorldDirection, poseFromDirection, worldToPanoramaPosition, precomputePosePath } from './cameraMath';

export const GS_TRANSITION_CONFIG = {
  enabled: true,
  duration: 1200,
  speed: 1.35,
  fadeOutDuration: 250,
  fadeInDuration: 250,
  debug: false,
};

const wait = (duration) => new Promise((resolve) => setTimeout(resolve, duration));

export class TransitionController {
  constructor({ viewer, virtualTour, scenes, gsViewer, viewerElement, config = GS_TRANSITION_CONFIG }) {
    this.viewer = viewer;
    this.virtualTour = virtualTour;
    this.scenes = scenes;
    this.gsViewer = gsViewer;
    this.viewerElement = viewerElement;
    this.config = config;
    this.active = false;
  }

  scene(id) { return this.scenes.find((scene) => scene.id === id); }

  async navigateToScene(sceneId, originalSetCurrentNode, options, fromLink) {
    const source = this.scene(this.virtualTour.getCurrentNode()?.id);
    const destination = this.scene(sceneId);
    if (!source || !destination || source.id === destination.id || this.active) return false;
    if (!this.config.enabled || !this.gsViewer.ready) {
      return originalSetCurrentNode(sceneId, options, fromLink);
    }

    this.active = true;
    this.viewerElement.style.pointerEvents = 'none';
    const current = this.viewer.getPosition();
    const fov = this.viewer.dataHelper.zoomLevelToFov(this.viewer.getZoomLevel());
    const direction = panoramaToWorldDirection(source, current.yaw, current.pitch);
    const startPose = poseFromDirection(source.position, direction, fov);
    const finalDirection = direction;
    const endPose = poseFromDirection(destination.position, finalDirection, fov);
    const distance = Math.hypot(
      endPose.position.x - startPose.position.x,
      endPose.position.y - startPose.position.y,
      endPose.position.z - startPose.position.z,
    );
    // Keep the camera's world-space speed constant; longer links simply take
    // longer to traverse instead of moving faster than short links.
    const duration = distance > 0
      ? (distance / this.config.speed) * 1000
      : this.config.duration;
    const posePath = precomputePosePath(startPose, endPose, duration);
    this.gsViewer.setCameraPose(startPose);
    // A marker click can move the GS camera to a new source viewpoint. Warm that
    // viewpoint while the panorama is still opaque so intermediate splat frames
    // are never exposed to the user.
    await this.gsViewer.warmup(8);
    this.viewerElement.style.opacity = '1';
    try {
      const destinationLoad = originalSetCurrentNode(sceneId, { ...(options || {}), transition: false }, fromLink);
      this.viewerElement.style.transition = `opacity ${this.config.fadeOutDuration}ms ease`;
      this.viewerElement.style.opacity = '0';
      await wait(this.config.fadeOutDuration);
      await Promise.all([destinationLoad, this.gsViewer.animateCamera(startPose, endPose, duration, posePath)]);
      this.viewer.rotate(worldToPanoramaPosition(destination, finalDirection));
      this.viewerElement.style.transition = `opacity ${this.config.fadeInDuration}ms ease`;
      this.viewerElement.style.opacity = '1';
      await wait(this.config.fadeInDuration);
      return true;
    } catch (error) {
      console.error('GS transition failed', error);
      this.viewerElement.style.opacity = '1';
      return false;
    } finally {
      this.viewerElement.style.transition = '';
      this.viewerElement.style.pointerEvents = '';
      this.active = false;
    }
  }
}
