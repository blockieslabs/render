# Blockies Render (A4)

Read-only presentation layer. Renderers consume committed snapshots and return serialisable scene
nodes; they never receive a handle to the engine, World state, or any write path.

## Contents

- `src/contracts.ts` — A4 contracts: `RenderNode` (Effect Schema-validated), `RenderContext`,
  `RendererRef`, `RendererPackage`, `ViewSpec`, plus `deepFreeze` and node validation.
- `src/renderers.ts` — renderer registry with digest-pinned resolution and built-in renderer
  packages: `renderer.cell`, `renderer.gauge`, `renderer.lamp`, `renderer.button`.
- `src/compose.ts` — `composeScene(snapshot, { view, registry, values?, lod?, generation? })`:
  - deep-freezes a cloned committed snapshot and every renderer context;
  - resolves Blueprints by `(id, version, digest)` within the snapshot;
  - filters blockies by the view's `entitySet`;
  - passes geometry, transform, state, config, read-only values, and LOD to renderers;
  - validates every returned scene node.
- `src/svg.ts` — `renderSceneToSvg(scene)` preview serialiser with XML escaping.

## Commands

```sh
pnpm install
pnpm check        # tsc --noEmit && vitest run
```
