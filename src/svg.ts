import type { Json, RenderNode, Scene } from "./contracts.js";

function esc(value: unknown): string {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function attrs(props: Readonly<Record<string, Json>>, allowed: readonly string[]): string {
  return allowed
    .filter((key) => props[key] !== undefined && props[key] !== null)
    .map((key) => `${key}="${esc(props[key])}"`)
    .join(" ");
}

function renderNode(node: RenderNode): string {
  const props = node.props;
  const children = (node.children ?? []).map(renderNode).join("");
  switch (node.kind) {
    case "group": {
      const rawTransform = props.transform;
      let transform = "";
      if (
        rawTransform &&
        typeof rawTransform === "object" &&
        Array.isArray(rawTransform.translate)
      ) {
        const [x, y] = rawTransform.translate;
        const scale = typeof rawTransform.scale === "number" ? rawTransform.scale : 1;
        transform = ` transform="translate(${esc(x)} ${esc(y)}) scale(${esc(scale)})"`;
      }
      return `<g${transform} data-entity="${esc(props.entity ?? "")}" data-renderer="${esc(props.renderer ?? "")}">${children}</g>`;
    }
    case "box":
      return `<rect ${attrs(props, ["x", "y", "width", "height", "fill", "stroke"])} />`;
    case "circle":
      return `<circle ${attrs(props, ["cx", "cy", "r", "fill", "stroke"])} />`;
    case "line":
      return `<line ${attrs(props, ["x1", "y1", "x2", "y2", "stroke", "stroke-width"])} />`;
    case "text":
      return `<text ${attrs(props, ["x", "y", "fill"])}>${esc(props.text ?? "")}</text>`;
  }
}

/** Serialise a composed scene to SVG for a preview surface (presentation only). */
export function renderSceneToSvg(scene: Scene, width = 800, height = 600): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" data-view="${esc(scene.viewId)}" data-generation="${esc(scene.generation)}">${renderNode(scene.root)}</svg>`;
}
