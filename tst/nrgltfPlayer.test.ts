/**
 * @jest-environment node
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { buildPlayableGltf, loadNrgltfModule, NrgltfChoices, NrgltfLine, NrgltfLoadError, NrgltfModule, NrgltfPlayer } from "../src/nrg/nrgltfPlayer";

const moduleDir = resolve(process.cwd(), "public/nrgltf");
const ui = { extension: "NRG_interactivity_ui" };

// on start: Mara says a line, then asks; the answer leaves as the event "answer". Pressing "Interact" logs.
const dialogueGraph = {
    types: [{ signature: "int" }, { signature: "float" }, { signature: "ref" }],
    events: [{ id: "answer", values: { choice: { type: 0 } } }, { id: "poke", values: { n: { type: 0, value: [1] } } }],
    declarations: [
        { op: "event/onStart" },
        { op: "ui/showLine", ...ui, inputValueSockets: { text: { type: 0 }, speaker: { type: 0 } } },
        { op: "ui/showChoices", ...ui, inputValueSockets: { prompt: { type: 0 }, text0: { type: 0 }, text2: { type: 0 } }, outputValueSockets: { choice: { type: 0 } } },
        { op: "event/send" },
        { op: "event/onInputPressed", extension: "NRG_interactivity_input", outputValueSockets: { controllerIndex: { type: 0 }, event: { type: 2 } } },
        { op: "debug/log" },
        { op: "event/receive" },
    ],
    nodes: [
        { declaration: 0, flows: { out: { node: 1 } } },
        { declaration: 1, values: { text: { type: 0, value: [1] }, speaker: { type: 0, value: [0] } }, flows: { done: { node: 2 } } },
        { declaration: 2, values: { prompt: { type: 0, value: [2] }, text0: { type: 0, value: [3] }, text2: { type: 0, value: [4] } }, flows: { chosen: { node: 3 } } },
        { declaration: 3, configuration: { event: { value: [0] } }, values: { choice: { node: 2, socket: "choice" } } },
        { declaration: 4, configuration: { action: { value: [0] } }, flows: { out: { node: 5 } } },
        { declaration: 5, configuration: { message: { value: ["interact"] } } },
        { declaration: 6, configuration: { event: { value: [1] } }, flows: { out: { node: 7 } } },
        { declaration: 5, configuration: { message: { value: ["poked {n}"] } }, values: { n: { node: 6, socket: "n" } } },
    ],
};

const nrgData = {
    NRG_interactivity_input: { actions: [{ name: "Interact", kind: "button", hint: "confirm" }] },
    NRG_interactivity_ui: {
        locales: ["en", "is"],
        strings: [{ text: ["Mara"] }, { text: ["You came back.", "Þú komst aftur."] }, { text: ["Stay?"] }, { text: ["Yes", "Já"] }, { text: ["No", "Nei"] }],
        speakers: [{ name: 0 }],
    },
    NRG_interactivity_scene: { assets: [{ uri: "harbor.glb", name: "Harbor" }] },
};

describe("nrglTF player", () => {
    let module: NrgltfModule;

    beforeAll(async () => {
        module = await loadNrgltfModule(pathToFileURL(moduleDir).href, { wasmBinary: readFileSync(resolve(moduleDir, "nrgltf.wasm")) });
    });

    const play = (events: string[]) => {
        const gltf = buildPlayableGltf({ asset: { version: "2.0" }, nodes: [{}] }, dialogueGraph, (target) => Object.assign(target.extensions, nrgData));
        let line: NrgltfLine | undefined;
        let choices: NrgltfChoices | undefined;
        const player = new NrgltfPlayer(module, gltf, {
            onLine: (shown) => { line = shown; },
            onChoices: (shown) => { choices = shown; },
            onEvent: (id, values) => events.push(`${id} ${JSON.stringify(values)}`),
            onLog: (_severity, message) => events.push(`log ${message}`),
        });
        return { player, line: () => line, choices: () => choices };
    };

    it("lists what the asset declares", () => {
        const { player } = play([]);
        expect(player.inputActions).toEqual([{ name: "Interact", kind: "button", hint: "confirm" }]);
        expect(player.locales).toEqual(["en", "is"]);
        expect(player.linkedAssets).toEqual([{ uri: "harbor.glb", name: "Harbor" }]);
        expect(player.string(1)).toBe("You came back.");
        player.locale = 1;
        expect(player.string(1)).toBe("Þú komst aftur.");
        // a text missing in a locale falls back to the first one
        expect(player.string(0)).toBe("Mara");
        expect(player.string(99)).toBeUndefined();
        player.destroy();
    });

    it("plays a line and a choice", () => {
        const events: string[] = [];
        const { player, line, choices } = play(events);
        player.tick(0);
        expect(line()).toEqual({ text: "You came back.", textIndex: 1, speaker: "Mara", speakerIndex: 0, duration: 0 });
        expect(player.choose(0)).toBe(false);
        expect(player.dismissLine()).toBe(true);
        player.tick(0.1);
        expect(choices()).toEqual({ prompt: "Stay?", options: [{ slot: 0, text: "Yes", enabled: true }, { slot: 2, text: "No", enabled: true }], timeout: 0 });
        expect(player.choose(1)).toBe(false);
        expect(player.choose(2)).toBe(true);
        player.tick(0.1);
        expect(events).toEqual(['answer {"choice":2}']);
        expect(player.time).toBeCloseTo(0.2);
        player.destroy();
    });

    it("passes input and host events to the graph", () => {
        const events: string[] = [];
        const { player } = play(events);
        player.tick(0);
        player.setInput(0, true);
        player.tick(0.1);
        expect(player.sendEvent("poke", { n: 7 })).toBe(true);
        expect(player.sendEvent("nope")).toBe(false);
        player.tick(0.1);
        expect(events).toEqual(["log interact", "log poked 7"]);
        player.destroy();
    });

    it("explains why a file cannot be played", () => {
        expect(() => new NrgltfPlayer(module, "not json")).toThrow(NrgltfLoadError);
        expect(() => new NrgltfPlayer(module, JSON.stringify({ asset: { version: "2.0" } }))).toThrow(/no KHR_interactivity graph/);
        const broken = buildPlayableGltf(undefined, { declarations: [{ op: "event/unknown" }], nodes: [{ declaration: 0 }] });
        expect(() => new NrgltfPlayer(module, broken)).toThrow(/rejected the graph/);
    });
});
