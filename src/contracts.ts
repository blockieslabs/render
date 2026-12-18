/**
 * A4 presentation contracts.
 *
 * Renderers receive frozen, read-only slices of a committed generation. They return a serialisable
 * scene node and never receive a handle to the engine, World state, or any write path.
 */

import { Schema } from "effect";

export type Json = any;

export class RenderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RenderError";
  }
}

export type NodeKind = "group" | "box" | "circle" | "line" | "text";

export interface RenderNode {
  readonly kind: NodeKind;
  readonly props: Readonly<Record<string, Json>>;
  readonly children?: readonly RenderNode[];
}

export const RendererRefSchema = Schema.Struct({
  id: Schema.String,
  version: Schema.String,
  digest: Schema.String,
});

export interface RendererRef {
  readonly id: string;
  readonly version: string;
  readonly digest: string;
}

export const RenderNodeSchema: any = Schema.suspend(() =>
  Schema.Struct({
    kind: Schema.Literals(["group", "box", "circle", "line", "text"]),
    props: Schema.Record(Schema.String, Schema.Json),
    children: Schema.optional(Schema.Array(RenderNodeSchema)),
  }),
);

export interface ReadValue {
  readonly status: "available" | "unavailable" | "stalled" | "error";
  readonly value?: Json;
}

export interface Geometry {
  readonly kind: "rect";
  readonly width: number;
  readonly height: number;
}

export interface Transform {
  readonly translate: readonly [number, number];
  readonly scale: number;
}

export type Lod = "full" | "reduced" | "thumbnail";

export interface RenderContext {
  readonly entityId: string;
  readonly viewId: string;
  readonly lod: Lod;
  readonly state: Json;
  readonly config: Json;
  readonly values: Readonly<Record<string, ReadValue>>;
  readonly blueprint: Json;
  readonly transform: Transform;
  readonly geometry: Geometry;
  readonly blockie: Json;
}

export interface RendererPackage {
  readonly ref: RendererRef;
  render(context: RenderContext): RenderNode;
}

export interface ViewSpec {
  readonly id: string;
  readonly camera?: Json;
  readonly entitySet?: ReadonlyArray<{ readonly blockie?: string; readonly composite?: string }>;
  readonly renderer?: Json;
}

export interface Scene {
  readonly viewId: string;
  readonly generation: number;
  readonly lod: Lod;
  readonly root: RenderNode;
}

export function deepFreeze<T>(value: T): Readonly<T> {
  if (value && typeof value === "object") {
    for (const child of Object.values(value as Record<string, unknown>)) {
      deepFreeze(child);
    }
    Object.freeze(value);
  }
  return value as Readonly<T>;
}

export function validateRenderNode(input: unknown, rendererName: string): RenderNode {
  try {
    return Schema.decodeUnknownSync(RenderNodeSchema)(input, {
      onExcessProperty: "error",
    }) as RenderNode;
  } catch (error) {
    throw new RenderError(
      `renderer ${rendererName} returned an invalid scene node: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
}
