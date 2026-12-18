import {
  RenderError,
  type ReadValue,
  type RenderContext,
  type RenderNode,
  type RendererPackage,
  type RendererRef,
} from "./contracts.js";

function runtimeValue(context: RenderContext, port: string): ReadValue | undefined {
  return context.values[port];
}

function availableNumber(context: RenderContext, port: string): number | null {
  const read = runtimeValue(context, port);
  if (read?.status === "available" && typeof read.value === "number") return read.value;
  return null;
}

function statusLabel(context: RenderContext, port: string): string {
  const read = runtimeValue(context, port);
  return read?.status ?? "unavailable";
}

const cell: RendererPackage = {
  ref: { id: "renderer.cell", version: "1.0.0", digest: `sha256:${"1".repeat(64)}` },
  render(context) {
    const read = runtimeValue(context, "value");
    const text =
      read?.status === "available"
        ? String(read.value)
        : read?.status === "unavailable" || read === undefined
          ? String(context.state ?? "")
          : `[${read.status}]`;
    return {
      kind: "box",
      props: { x: 0, y: 0, width: context.geometry.width, height: context.geometry.height, fill: "#111827" },
      children: [{ kind: "text", props: { x: 8, y: 24, fill: "#f9fafb", "data-port": "value", text }, children: [] }],
    };
  },
};

const gauge: RendererPackage = {
  ref: { id: "renderer.gauge", version: "1.0.0", digest: `sha256:${"2".repeat(64)}` },
  render(context) {
    const level = availableNumber(context, "level") ?? 0;
    const clamped = Math.max(0, Math.min(1, level));
    const width = Math.max(2, context.geometry.width * clamped);
    const status = statusLabel(context, "level");
    return {
      kind: "group",
      props: { "data-renderer": "gauge", value: level, status },
      children: [
        { kind: "text", props: { x: 0, y: 16, fill: "#f9fafb", "data-port": "level", text: `${level}` }, children: [] },
        { kind: "line", props: { x1: 0, y1: 24, x2: context.geometry.width, y2: 24, stroke: "#374151", width: 8 } },
        { kind: "line", props: { x1: 0, y1: 24, x2: width, y2: 24, stroke: "#22c55e", width: 8 } },
      ],
    };
  },
};

const lamp: RendererPackage = {
  ref: { id: "renderer.lamp", version: "1.0.0", digest: `sha256:${"3".repeat(64)}` },
  render(context) {
    const lit = runtimeValue(context, "shown") ?? runtimeValue(context, "lit");
    const on = lit?.status === "available" && lit.value === true;
    const status = lit?.status ?? "unavailable";
    const radius = Math.min(context.geometry.width, context.geometry.height) / 2;
    return {
      kind: "group",
      props: { "data-renderer": "lamp", status },
      children: [
        {
          kind: "circle",
          props: {
            cx: radius,
            cy: radius,
            r: Math.max(1, radius - 2),
            fill: on ? "#facc15" : status === "stalled" || status === "error" ? "#ef4444" : "#4b5563",
            "data-port": "shown",
          },
        },
        { kind: "text", props: { x: 0, y: context.geometry.height + 14, fill: "#e5e7eb", text: on ? "on" : status }, children: [] },
      ],
    };
  },
};

const button: RendererPackage = {
  ref: { id: "renderer.button", version: "1.0.0", digest: `sha256:${"4".repeat(64)}` },
  render(context) {
    return {
      kind: "group",
      props: { "data-renderer": "button" },
      children: [
        {
          kind: "box",
          props: { x: 0, y: 0, width: context.geometry.width, height: context.geometry.height, fill: "#2563eb" },
        },
        {
          kind: "text",
          props: {
            x: 8,
            y: 20,
            fill: "#ffffff",
            text: typeof context.config?.label === "string" ? context.config.label : "Button",
          },
          children: [],
        },
      ],
    };
  },
};

export const builtinRenderers: readonly RendererPackage[] = [cell, gauge, lamp, button];

export class RendererRegistry {
  private readonly packages = new Map<string, RendererPackage>();

  constructor(packages: readonly RendererPackage[] = builtinRenderers) {
    for (const pkg of packages) this.register(pkg);
  }

  private key(ref: RendererRef): string {
    return `${ref.id}\u0000${ref.version}`;
  }

  register(pkg: RendererPackage): this {
    const key = this.key(pkg.ref);
    if (this.packages.has(key)) {
      throw new RenderError(`renderer ${pkg.ref.id}@${pkg.ref.version} is already registered`);
    }
    this.packages.set(key, pkg);
    return this;
  }

  resolve(ref: RendererRef): RendererPackage {
    const pkg = this.packages.get(this.key(ref));
    if (!pkg) {
      throw new RenderError(`renderer ${ref.id}@${ref.version} is not registered`);
    }
    if (pkg.ref.digest !== ref.digest) {
      throw new RenderError(
        `renderer ${ref.id}@${ref.version} digest mismatch: expected ${pkg.ref.digest}, got ${ref.digest}`,
      );
    }
    return pkg;
  }

  has(ref: RendererRef): boolean {
    return this.packages.has(this.key(ref));
  }
}

export function textContent(node: RenderNode): string {
  const own = typeof node.props.text === "string" ? node.props.text : "";
  return own + (node.children ?? []).map(textContent).join("");
}
