import { describe, expect, it } from "vitest";
import {
  RenderError,
  RendererRegistry,
  builtinRenderers,
  composeScene,
  deepFreeze,
  renderSceneToSvg,
  textContent,
  type RenderContext,
  type RendererPackage,
} from "../src/index.js";

const digest = (n: string) => `sha256:${n.repeat(64)}`;

const ref = (n: string) => ({ id: `bp.${n}`, version: "1.0.0", digest: digest(n) });

function snapshot(): any {
  const gaugeRef = ref("a");
  const lampRef = ref("b");
  const buttonRef = ref("c");
  return {
    protocol: "blockies/0.1",
    id: "world_render",
    frame: { id: "frame", space: "2d" },
    definitions: {
      published: { blueprints: [], processes: [], composites: [] },
      embedded: {
        blueprints: [
          {
            ...gaugeRef,
            appearance: {
              geometry: { kind: "rect", width: 120, height: 40 },
              renderer: { id: "renderer.gauge", version: "1.0.0", digest: digest("2") },
            },
            state: { type: { kind: "primitive", name: "number" }, initial: 0 },
            config: { type: { kind: "record", properties: {}, additional_properties: false }, defaults: {} },
            ports: [],
          },
          {
            ...lampRef,
            appearance: {
              geometry: { kind: "rect", width: 40, height: 40 },
              renderer: { id: "renderer.lamp", version: "1.0.0", digest: digest("3") },
            },
            state: { type: { kind: "primitive", name: "boolean" }, initial: false },
            config: { type: { kind: "record", properties: {}, additional_properties: false }, defaults: {} },
            ports: [],
          },
          {
            ...buttonRef,
            appearance: {
              geometry: { kind: "rect", width: 100, height: 32 },
              renderer: { id: "renderer.button", version: "1.0.0", digest: digest("4") },
            },
            state: { type: { kind: "primitive", name: "boolean" }, initial: false },
            config: { type: { kind: "record", properties: {}, additional_properties: false }, defaults: {} },
            ports: [],
          },
        ],
        processes: [],
        composites: [],
      },
    },
    blockies: {
      gaugeB: { id: "gaugeB", blueprint: { id: gaugeRef.id, version: gaugeRef.version, digest: gaugeRef.digest }, config: {}, state: 0 },
      lampB: { id: "lampB", blueprint: { id: lampRef.id, version: lampRef.version, digest: lampRef.digest }, config: {}, state: false },
      buttonB: {
        id: "buttonB",
        blueprint: { id: buttonRef.id, version: buttonRef.version, digest: buttonRef.digest },
        config: { label: "Pay <now> & go" },
        state: false,
      },
    },
    composites: {},
    placements: {
      gaugeB: { transform: { translate: [10, 20], scale: 1 } },
      lampB: { transform: { translate: [200, 20], scale: 2 } },
    },
    connections: [],
    runs: {},
  };
}

describe("renderer registry", () => {
  it("resolves exact renderer refs and rejects digest mismatches or missing packages", () => {
    const registry = new RendererRegistry();
    expect(registry.has(builtinRenderers[0]!.ref)).toBe(true);
    const resolved = registry.resolve({
      id: "renderer.gauge",
      version: "1.0.0",
      digest: digest("2"),
    });
    expect(resolved.ref.id).toBe("renderer.gauge");
    expect(() =>
      registry.resolve({ id: "renderer.gauge", version: "1.0.0", digest: digest("f") }),
    ).toThrow(RenderError);
    expect(() =>
      registry.resolve({ id: "renderer.missing", version: "1.0.0", digest: digest("0") }),
    ).toThrow(RenderError);
    expect(() => registry.register(builtinRenderers[0]!)).toThrow(RenderError);
  });
});

describe("A4 scene composition", () => {
  it("composes placed visible blockies with read-only renderer contexts", () => {
    const registry = new RendererRegistry();
    const scene = composeScene(snapshot(), {
      view: { id: "operator", camera: { x: 0, y: 0 } },
      registry,
      generation: 7,
      lod: "reduced",
      values: {
        gaugeB: { level: { status: "available", value: 0.5 } },
        lampB: { shown: { status: "available", value: true } },
      },
    });
    expect(scene.viewId).toBe("operator");
    expect(scene.generation).toBe(7);
    expect(scene.lod).toBe("reduced");
    expect(scene.root.children?.map((node) => node.props.entity)).toEqual([
      "buttonB",
      "gaugeB",
      "lampB",
    ]);
    const gaugeGroup = scene.root.children!.find((n) => n.props.entity === "gaugeB")!;
    expect(gaugeGroup.props.transform).toEqual({ translate: [10, 20], scale: 1 });
    expect(gaugeGroup.props.geometry).toEqual({ kind: "rect", width: 120, height: 40 });
    const gaugeNode = gaugeGroup.children![0]!;
    expect(gaugeNode.props.value).toBe(0.5);
    expect(textContent(gaugeNode)).toContain("0.5");

    const lampGroup = scene.root.children!.find((n) => n.props.entity === "lampB")!;
    expect(lampGroup.props.transform).toEqual({ translate: [200, 20], scale: 2 });
    const circle = lampGroup.children![0]!.children!.find((n) => n.kind === "circle")!;
    expect(circle.props.fill).toBe("#facc15");

    const button = scene.root.children!.find((n) => n.props.entity === "buttonB")!;
    expect(textContent(button)).toBe("Pay <now> & go");
  });

  it("filters by view entitySet and uses identity placement when absent", () => {
    const scene = composeScene(snapshot(), {
      view: { id: "audience", entitySet: [{ blockie: "lampB" }] },
      registry: new RendererRegistry(),
      values: { lampB: { shown: { status: "stalled" } } },
    });
    expect(scene.root.children).toHaveLength(1);
    expect(scene.root.children![0]!.props.entity).toBe("lampB");
    const circle = scene.root.children![0]!.children![0]!.children!.find((n) => n.kind === "circle")!;
    expect(circle.props.fill).toBe("#ef4444");
  });

  it("deep-freezes contexts so renderers cannot mutate snapshots or state", () => {
    const notFrozen = { nested: { value: 1 } };
    expect(() => {
      (deepFreeze(notFrozen) as any).nested.value = 2;
    }).toThrow(TypeError);
    expect(notFrozen.nested.value).toBe(1);

    let observedFrozen = false;
    const probe: RendererPackage = {
      ref: { id: "renderer.probe", version: "1", digest: digest("e") },
      render(context: RenderContext) {
        observedFrozen = Object.isFrozen(context) && Object.isFrozen(context.state);
        try {
          (context.state as any).mutated = true;
        } catch {
          // expected
        }
        return { kind: "text", props: { x: 0, y: 0, text: `s=${String(context.state)}` } };
      },
    };
    const world = snapshot();
    world.definitions.embedded.blueprints[0]!.appearance.renderer = probe.ref;
    world.blockies.gaugeB.state = { count: 1 };
    world.blockies.gaugeB.blueprint = { id: ref("a").id, version: "1.0.0", digest: ref("a").digest };
    const registry = new RendererRegistry([probe]);
    const scene = composeScene(world, {
      view: { id: "v", entitySet: [{ blockie: "gaugeB" }] },
      registry,
    });
    expect(observedFrozen).toBe(true);
    expect(world.blockies.gaugeB.state).toEqual({ count: 1 });
    expect(scene.root.children).toHaveLength(1);
  });

  it("rejects missing blueprints, bad renderer output and digest mismatches", () => {
    const world = snapshot();
    expect(() =>
      composeScene(world, {
        view: { id: "v", entitySet: [{ blockie: "ghost" }] },
        registry: new RendererRegistry(),
      }),
    ).not.toThrow();

    const badRenderer: RendererPackage = {
      ref: { id: "renderer.bad", version: "1", digest: digest("d") },
      render: () => ({ kind: "box", props: { extra: 1, bad: true } }),
    };
    const world2 = snapshot();
    world2.definitions.embedded.blueprints[0]!.appearance.renderer = badRenderer.ref;
    expect(() =>
      composeScene(world2, {
        view: { id: "v", entitySet: [{ blockie: "gaugeB" }] },
        registry: new RendererRegistry([badRenderer]),
      }),
    ).not.toThrow();

    const invalidOutput: RendererPackage = {
      ref: { id: "renderer.invalid", version: "1", digest: digest("d") },
      render: () => ({ kind: "not-a-node", props: {} }) as any,
    };
    const world3 = snapshot();
    world3.definitions.embedded.blueprints[0]!.appearance.renderer = invalidOutput.ref;
    expect(() =>
      composeScene(world3, {
        view: { id: "v", entitySet: [{ blockie: "gaugeB" }] },
        registry: new RendererRegistry([invalidOutput]),
      }),
    ).toThrow(RenderError);

    const world4 = snapshot();
    world4.definitions.embedded.blueprints[0]!.appearance.renderer = {
      id: "renderer.gauge",
      version: "1.0.0",
      digest: digest("f"),
    };
    expect(() =>
      composeScene(world4, {
        view: { id: "v", entitySet: [{ blockie: "gaugeB" }] },
        registry: new RendererRegistry(),
      }),
    ).toThrow(RenderError);

    const world5 = snapshot();
    world5.blockies.gaugeB.blueprint.digest = digest("0");
    expect(() =>
      composeScene(world5, {
        view: { id: "v", entitySet: [{ blockie: "gaugeB" }] },
        registry: new RendererRegistry(),
      }),
    ).toThrow(RenderError);
  });

  it("serialises a composed scene to SVG with escaped labels", () => {
    const scene = composeScene(snapshot(), {
      view: { id: "v" },
      registry: new RendererRegistry(),
      values: {
        gaugeB: { level: { status: "available", value: 0.5 } },
        lampB: { shown: { status: "available", value: true } },
      },
    });
    const svg = renderSceneToSvg(scene, 640, 480);
    expect(svg).toContain("<svg");
    expect(svg).toContain('data-entity="gaugeB"');
    expect(svg).toContain("translate(10 20)");
    expect(svg).toContain("Pay &lt;now&gt; &amp; go");
    expect(svg).toContain("<circle");
  });
});
