# Apartment Tour

This demo explores how two technologies—panorama tours and Gaussian Splatting—can be combined to create a more immersive and user-friendly apartment tour experience.

<p align="center">
  <img src="./docs/media/panorama-1.gif" width="32%">
  <img src="./docs/media/panorama-2.gif" width="32%">
  <img src="./docs/media/panorama-3.gif" width="32%">
</p>

You can try the demo here:

https://greyscaler.github.io/Appartment-tour/

The demo includes several settings:

- **Splat budget** — controls the visual fidelity of the Gaussian Splat.
- **Resolution** — controls the panorama resolution.
- **Performance** — switches between two different rendering engines.

## The problem with traditional panorama tours

While researching panorama tours, I identified two main limitations.

The first is the lack of immersion during transitions between panoramas. When moving from one panorama to another, the experience can feel like switching between separate images rather than moving through the same physical space.

The second limitation is that panoramas are difficult to edit after they have been captured. The final result depends heavily on the quality and conditions of the original panorama shots. If something is captured incorrectly, it may be necessary to return to the location and photograph the entire space again under the same lighting conditions.

## The idea: using Gaussian Splatting

I began exploring whether Gaussian Splatting could help solve both of these problems.

Gaussian Splatting is a technique for rendering photorealistic 3D scenes in real time. Instead of representing a scene with traditional polygon meshes or relying on slow neural-network rendering, it represents the environment using millions of small, soft 3D shapes called Gaussians.

These Gaussians can be used to reconstruct and explore a real environment in 3D.

### Gaussian Splatting in action

<p align="center">
  <img src="./docs/media/splat-turntable.gif" width="32%">
  <img src="./docs/media/splat-room.gif" width="32%">
  <img src="./docs/media/splat-kitchen.gif" width="32%">
</p>

[Link to the apartment Gaussian Splat](https://superspl.at/scene/65f22eb4)

## Why not use Gaussian Splatting alone?

A Gaussian Splat can be created from a single video or from a set of photographs covering the entire apartment.

However, using Gaussian Splatting alone is not ideal for an interior tour. Many Gaussian Splat players are not designed specifically for this type of experience. Their controls can feel unfamiliar, and continuously rendering the full 3D scene can require significant computing resources.

This demo was captured using a Nothing Phone (3a) Android smartphone with an 8 MP, f/2.2, 15 mm, 120° ultrawide camera, without LiDAR support.

<img src="./docs/media/nothing-phone-3a.webp" width="256">

## Combining both approaches

Because of these limitations, I decided to combine panorama tours with Gaussian Splatting.

The panoramas are used for the main viewing experience, while the Gaussian Splat is displayed during transitions between viewpoints.

This approach provides several benefits:

- Panoramas can be rendered at high resolution and used for normal exploration.
- Gaussian Splatting creates a more immersive transition between viewpoints.
- The number and position of panorama cameras can be chosen freely.
- Connections between viewpoints could be generated automatically from the 3D scene.
- The Gaussian Splat does not need to be rendered continuously, which improves performance.
- The familiar panorama controls are easier for users to understand and make the tour easy to navigate on mobile devices as well.
- The experience feels more immersive, as if the user is moving through the same 3D space rather than leaving one panorama and opening another.

The goal of this experiment is to combine the accessibility and performance of panorama tours with the flexibility and immersion of Gaussian Splatting.
