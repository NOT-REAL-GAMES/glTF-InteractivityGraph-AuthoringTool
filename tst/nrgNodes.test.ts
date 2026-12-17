import { NRG_INTERACTIVITY_EXTENSIONS, nrgNodeSpecs } from "../src/authoring/spec/nrgNodes";
import { getNodeSpec, interactivityNodeSpecs, standardTypes, toInteractivityDeclaration } from "../src/authoring/spec/nodes";
import { BasicBehaveEngine } from "../src/BasicBehaveEngine/BasicBehaveEngine";
import { DOMEventBus } from "../src/BasicBehaveEngine/eventBuses/DOMEventBus";
import { LoggingDecorator } from "../src/decorators/LoggingDecorator";
import { setInteractivityGraph } from "../src/objectModel/glTFBinary";

const typeIndex = (signature: string) => standardTypes.findIndex((type) => type.signature === signature);

describe("NRG interactivity node specs", () => {
    it("are part of the authoring palette", () => {
        for (const spec of nrgNodeSpecs) {
            expect(getNodeSpec(spec.op)).toBeDefined();
        }
        expect(nrgNodeSpecs.map((spec) => spec.op).sort()).toEqual([
            "event/onInputPressed", "event/onInputReleased", "input/get",
            "scene/load", "scene/switch",
            "ui/showChoices", "ui/showLine", "ui/showPrompt",
        ]);
    });

    it("name one of the three NRG extensions and do not shadow a Khronos operation", () => {
        const allOps = interactivityNodeSpecs.map((spec) => spec.op);
        for (const spec of nrgNodeSpecs) {
            expect(NRG_INTERACTIVITY_EXTENSIONS).toContain(spec.extension);
            expect(allOps.filter((op) => op === spec.op)).toHaveLength(1);
        }
    });

    it("use only value types that exist in the standard type table", () => {
        for (const spec of nrgNodeSpecs) {
            const sockets = [...Object.values(spec.values?.input ?? {}), ...Object.values(spec.values?.output ?? {})];
            for (const socket of sockets) {
                expect(standardTypes[socket.type!]).toBeDefined();
                expect(socket.typeOptions).toEqual([socket.type]);
            }
        }
    });

    it("export a declaration that carries the extension name and typed value sockets", () => {
        expect(toInteractivityDeclaration(getNodeSpec("event/onInputReleased")!)).toEqual({
            op: "event/onInputReleased",
            extension: "NRG_interactivity_input",
            outputValueSockets: {
                controllerIndex: { type: typeIndex("int") },
                duration: { type: typeIndex("float") },
                event: { type: typeIndex("ref") },
            },
        });

        const choices = toInteractivityDeclaration(getNodeSpec("ui/showChoices")!);
        expect(choices.extension).toBe("NRG_interactivity_ui");
        expect(Object.keys(choices.inputValueSockets!).sort()).toEqual([
            "enabled0", "enabled1", "enabled2", "enabled3",
            "prompt", "text0", "text1", "text2", "text3", "timeout",
        ]);
        expect(choices.inputValueSockets!.enabled2).toEqual({ type: typeIndex("bool") });
        expect(choices.outputValueSockets).toEqual({ choice: { type: typeIndex("int") } });

        const input = toInteractivityDeclaration(getNodeSpec("input/get")!);
        expect(input.inputValueSockets).toBeUndefined();
        expect(input.outputValueSockets).toEqual({
            pressed: { type: typeIndex("bool") },
            value: { type: typeIndex("float2") },
        });
    });
});

describe("NRG interactivity export", () => {
    it("lists each NRG extension that a declaration uses, once", () => {
        const gltf: any = { asset: { version: "2.0" }, extensionsUsed: ["NRG_interactivity_ui"] };
        setInteractivityGraph(gltf, {
            declarations: [
                { op: "flow/sequence" },
                { op: "ui/showLine", extension: "NRG_interactivity_ui" },
                { op: "ui/showChoices", extension: "NRG_interactivity_ui" },
                { op: "event/onInputPressed", extension: "NRG_interactivity_input" },
                { op: "event/onSelect", extension: "KHR_node_selectability" },
            ],
        });
        expect(gltf.extensionsUsed).toEqual(["NRG_interactivity_ui", "KHR_interactivity", "NRG_interactivity_input"]);
    });

    it("adds nothing for a graph without NRG operations", () => {
        const gltf: any = { asset: { version: "2.0" } };
        setInteractivityGraph(gltf, { declarations: [{ op: "event/onStart" }] });
        expect(gltf.extensionsUsed).toEqual(["KHR_interactivity"]);
    });
});

describe("NRG interactivity operations in an engine without the extensions", () => {
    it("load as no-ops, so the rest of the graph still runs", async () => {
        const logs: string[] = [];
        const engine = new LoggingDecorator(new BasicBehaveEngine(60, new DOMEventBus()), (line: string) => logs.push(line), {});
        const int = typeIndex("int");
        const graph = {
            types: standardTypes.map((type) => ({ signature: type.signature })),
            declarations: [
                { op: "event/onStart" },
                { op: "flow/sequence" },
                toInteractivityDeclaration(getNodeSpec("ui/showLine")!),
                { op: "debug/log" },
            ],
            nodes: [
                { declaration: 0, flows: { out: { node: 1, socket: "in" } } },
                { declaration: 1, flows: { a: { node: 2, socket: "in" }, b: { node: 3, socket: "in" } } },
                { declaration: 2, values: { text: { type: int, value: [0] }, speaker: { type: int, value: [-1] }, duration: { type: typeIndex("float") } }, flows: { done: { node: 3, socket: "in" } } },
                { declaration: 3, configuration: { message: { value: ["after the line"] }, severity: { value: [0] } } },
            ],
        };
        engine.loadBehaveGraph(graph);
        await new Promise((resolve) => setTimeout(resolve, 50));
        expect(logs.filter((line) => line.includes("after the line"))).toHaveLength(1);
    });
});
