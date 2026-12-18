import {
  RenderError,
  deepFreeze,
  validateRenderNode,
  type Geometry,
  type Json,
  type Lod,
  type ReadValue,
  type RenderContext,
  type RenderNode,
  type RendererRef,
  type Scene,
  type Transform,
  type ViewSpec,
} from "./contracts.js";
import type { RendererRegistry } from "./renderers.js";

export interface ComposeOptions {
  readonly view: ViewSpec;
  readonly registry: RendererRegistry;
  readonly values?: Readonly<Record<string, Readonly<Record<string, ReadValue>>>>;
  readonly lod?: Lod;
  readonly generation?: number;
}

function entityKey(ref: unknown): string | null {
  if (!ref || typeof ref !== "object" || Array.isArray(ref)) return null;
  const record = ref as Record<string, unknown>;
  if (typeof record.blockie === "string") return `blockie:${record.blockie}`;
  if (typeof record.composite === "string") return `composite:${record.composite}`;
  return null;
}

function findBlueprint(snapshot: Json, ref: Json): Json {
  const definitions = snapshot?.definitions;
  const lists = [
    ...(definitions?.embedded?.blueprints ?? []),
    ...(definitions?.published?.blueprints ?? []),
  ];
  const found = lists.find(
    (blueprint: Json) =>
      blueprint?.id === ref?.id &&
      blueprint?.version === ref?.version &&
      blueprint?.digest === ref?.digest,
  );
  if (!found) {
    throw new RenderError(
      `blueprint ${String(ref?.id)}@${String(ref?.version)} (${String(ref?.digest)}) is not embedded in the committed snapshot`,
    );
  }
  return found;
}

function geometryOf(blueprint: Json): Geometry {
  const geometry = blueprint?.appearance?.geometry;
  if (
    geometry?.kind !== "rect" ||
    typeof geometry.width !== "number" ||
    typeof geometry.height !== "number" ||
    geometry.width <= 0 ||
    geometry.height <= 0
  ) {
    throw new RenderError("blueprint appearance geometry is not a valid rect descriptor");
  }
  return { kind: "rect", width: geometry.width, height: geometry.height };
}

function transformOf(snapshot: Json, entityId: string): Transform {
  const transform = snapshot?.placements?.[entityId]?.transform;
  const translate = Array.isArray(transform?.translate) ? transform.translate : [0, 0];
  const x = typeof translate[0] === "number" ? translate[0] : 0;
  const y = typeof translate[1] === "number" ? translate[1] : 0;
  const scale = typeof transform?.scale === "number" ? transform.scale : 1;
  return { translate: [x, y], scale };
}

/**
 * Compose a read-only scene from a committed view snapshot (A4).
 *
 * The snapshot and every context are deep-frozen before reaching renderer code. The returned
 * scene is serialisable data; there is no path back to engine or World state.
 */
export function composeScene(snapshotInput: Json, options: ComposeOptions): Scene {
  const snapshot = deepFreeze(structuredClone(snapshotInput)) as Json;
  const lod = options.lod ?? "full";
  const visible: Set<string> | null =
    options.view.entitySet === undefined
      ? null
      : new Set(
          options.view.entitySet
            .map(entityKey)
            .filter((key): key is string => key !== null),
        );

  const blockies = snapshot?.blockies ?? {};
  const entityIds = Object.keys(blockies)
    .filter((id) => visible === null || visible.has(`blockie:${id}`))
    .sort();

  const children: RenderNode[] = [];
  for (const id of entityIds) {
    const blockie = blockies[id];
    const blueprint = findBlueprint(snapshot, blockie?.blueprint);
    const rendererRef = blueprint?.appearance?.renderer as RendererRef | undefined;
    if (!rendererRef || typeof rendererRef.id !== "string" || typeof rendererRef.version !== "string" || typeof rendererRef.digest !== "string") {
      throw new RenderError(`blockie ${id} blueprint has no renderer DefRef`);
    }
    const renderer = options.registry.resolve(rendererRef);
    const values = deepFreeze(
      structuredClone(options.values?.[id] ?? {}),
    ) as Readonly<Record<string, ReadValue>>;
    const context: RenderContext = deepFreeze({
      entityId: id,
      viewId: options.view.id,
      lod,
      state: blockie.state,
      config: blockie.config,
      values,
      blueprint,
      transform: transformOf(snapshot, id),
      geometry: geometryOf(blueprint),
      blockie,
    });
    const rendered = validateRenderNode(renderer.render(context), rendererRef.id);
    children.push({
      kind: "group",
      props: {
        entity: id,
        renderer: rendererRef.id,
        rendererVersion: rendererRef.version,
        rendererDigest: rendererRef.digest,
        transform: context.transform,
        geometry: context.geometry,
        lod,
      },
      children: [rendered],
    });
  }

  return deepFreeze({
    viewId: options.view.id,
    generation: options.generation ?? 0,
    lod,
    root: {
      kind: "group",
      props: {
        view: options.view.id,
        camera: options.view.camera ?? null,
        lod,
      },
      children,
    },
  });
}
