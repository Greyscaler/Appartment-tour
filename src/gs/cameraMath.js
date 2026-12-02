import { Quat, Vec3 } from 'playcanvas';

const UP = new Vec3(0, 1, 0);

export function normalize(vector) {
  const result = vector.clone();
  if (result.lengthSq() === 0) return new Vec3(0, 0, 1);
  return result.normalize();
}

export function referenceBasis(scene) {
  const forward = normalize(new Vec3(
    scene.cameraTarget[0] - scene.position[0],
    scene.cameraTarget[1] - scene.position[1],
    scene.cameraTarget[2] - scene.position[2],
  ));
  const right = normalize(new Vec3().cross(forward, UP));
  return { forward, right, up: UP.clone() };
}

export function panoramaToWorldDirection(scene, yaw, pitch) {
  const { forward, right, up } = referenceBasis(scene);
  const horizontal = Math.cos(pitch);
  return normalize(new Vec3()
    .add(new Vec3().copy(forward).mulScalar(Math.cos(yaw) * horizontal))
    .add(new Vec3().copy(right).mulScalar(Math.sin(yaw) * horizontal))
    .add(new Vec3().copy(up).mulScalar(Math.sin(pitch))));
}

export function worldToPanoramaPosition(scene, direction) {
  const { forward, right, up } = referenceBasis(scene);
  const normalized = normalize(direction);
  return {
    yaw: Math.atan2(normalized.dot(right), normalized.dot(forward)),
    pitch: Math.asin(Math.max(-1, Math.min(1, normalized.dot(up)))),
  };
}

export function poseFromDirection(position, direction, fov) {
  const pos = new Vec3(position[0], position[1], position[2]);
  const normalizedDirection = normalize(direction);
  const target = pos.clone().add(normalizedDirection);
  // Build the orientation from yaw/pitch with a fixed world-up axis. Using a
  // shortest-arc quaternion alone can introduce unwanted roll near steep views.
  const horizontalDistance = Math.hypot(normalizedDirection.x, normalizedDirection.z);
  const yaw = Math.atan2(-normalizedDirection.x, -normalizedDirection.z);
  const pitch = Math.atan2(normalizedDirection.y, horizontalDistance);
  const angles = new Vec3(
    pitch * 180 / Math.PI,
    yaw * 180 / Math.PI,
    0,
  );
  const rotation = new Quat().setFromEulerAngles(angles.x, angles.y, angles.z);
  return { position: pos, target, rotation, angles, fov };
}

export function interpolatePose(start, end, amount) {
  const position = new Vec3().lerp(start.position, end.position, amount);
  // Interpolate the camera's yaw/pitch explicitly. Quaternion interpolation can
  // choose an equivalent Euler representation with a 180-degree roll when the
  // view crosses the +/-180-degree boundary. The viewer keeps the horizon level,
  // so a shortest-path yaw plus linear pitch is the stable representation here.
  const startAngles = start.angles ?? start.rotation.getEulerAngles();
  const endAngles = end.angles ?? end.rotation.getEulerAngles();
  const yawDelta = ((endAngles.y - startAngles.y + 540) % 360) - 180;
  const angles = new Vec3(
    startAngles.x + (endAngles.x - startAngles.x) * amount,
    startAngles.y + yawDelta * amount,
    0,
  );
  const rotation = new Quat().setFromEulerAngles(angles.x, angles.y, angles.z);
  const target = position.clone().add(rotation.transformVector(new Vec3(0, 0, -1)));
  return {
    position,
    target,
    rotation,
    angles,
    fov: start.fov + (end.fov - start.fov) * amount,
  };
}

export function easeInOut(amount) {
  // Trapezoidal velocity profile: smooth acceleration/deceleration with a
  // constant-speed middle section. The 35% ramps are symmetric and normalized
  // so the total travelled distance remains exactly 0..1.
  const ramp = 0.35;
  const plateauVelocity = 1 / (1 - ramp);
  if (amount <= ramp) {
    return 0.5 * plateauVelocity * amount * amount / ramp;
  }
  if (amount >= 1 - ramp) {
    const remaining = 1 - amount;
    return 1 - 0.5 * plateauVelocity * remaining * remaining / ramp;
  }
  return 0.5 * plateauVelocity * ramp + plateauVelocity * (amount - ramp);
}

export function precomputePosePath(start, end, duration) {
  const frameCount = Math.max(2, Math.ceil(duration / (1000 / 60)) + 1);
  const path = new Array(frameCount);
  for (let index = 0; index < frameCount; index += 1) {
    path[index] = interpolatePose(start, end, easeInOut(index / (frameCount - 1)));
  }
  return path;
}
