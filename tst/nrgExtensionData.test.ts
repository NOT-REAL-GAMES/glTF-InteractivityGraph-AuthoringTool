import {
    addNrgLocale,
    addNrgString,
    emptyNrgExtensionData,
    isNrgExtensionDataEmpty,
    NrgExtensionData,
    nrgExtensionDataStore,
    readNrgExtensionData,
    removeNrgLocale,
    removeNrgString,
    validateNrgExtensionData,
    writeNrgExtensionData,
} from "../src/nrg/nrgExtensionData";
import { packageAsGlb, packageAsGltfFiles } from "../src/objectModel/gltfPackaging";
import { readGlbJsonFromArrayBuffer } from "../src/objectModel/glTFBinary";
import { TextDecoder as NodeTextDecoder, TextEncoder as NodeTextEncoder } from "util";

// jsdom does not provide these
Object.defineProperties(globalThis, {
    TextEncoder: { configurable: true, value: NodeTextEncoder },
    TextDecoder: { configurable: true, value: NodeTextDecoder },
});

const sampleGltf = () => ({
    asset: { version: "2.0" },
    extensionsUsed: ["KHR_interactivity", "NRG_interactivity_input", "NRG_interactivity_ui", "NRG_interactivity_scene"],
    extensions: {
        KHR_materials_variants: { variants: [{ name: "a" }] },
        NRG_interactivity_input: {
            actions: [
                { name: "Interact", kind: "button", hint: "confirm" },
                { name: "Walk", kind: "axis2d", hint: "move", enabled: false },
            ],
        },
        NRG_interactivity_ui: {
            locales: ["en", "is"],
            strings: [
                { text: ["Mara", "Mara"] },
                { text: ["You came back.", "Þú komst aftur."] },
            ],
            speakers: [{ name: 0, node: 12 }],
        },
        NRG_interactivity_scene: {
            assets: [{ name: "Harbor", uri: "harbor.glb" }],
            shared: [{ name: "trustedMara", signature: "bool", value: [false] }],
        },
    },
});

const encode = (gltf: unknown): ArrayBuffer => {
    const bytes = new TextEncoder().encode(JSON.stringify(gltf));
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
};
const noResources = async (): Promise<Uint8Array> => { throw new Error("no external resources expected"); };

describe("NRG extension data", () => {
    it("reads nothing from a glTF without the extensions", () => {
        expect(isNrgExtensionDataEmpty(readNrgExtensionData({ asset: { version: "2.0" } }))).toBe(true);
        expect(isNrgExtensionDataEmpty(readNrgExtensionData(undefined))).toBe(true);
    });

    it("round-trips the extension objects of the specification examples", () => {
        const source = sampleGltf();
        const target: any = { asset: { version: "2.0" } };
        writeNrgExtensionData(target, readNrgExtensionData(source));
        expect(target.extensions.NRG_interactivity_input).toEqual(source.extensions.NRG_interactivity_input);
        expect(target.extensions.NRG_interactivity_ui).toEqual(source.extensions.NRG_interactivity_ui);
        expect(target.extensions.NRG_interactivity_scene).toEqual(source.extensions.NRG_interactivity_scene);
        expect(target.extensionsUsed).toEqual(["NRG_interactivity_input", "NRG_interactivity_ui", "NRG_interactivity_scene"]);
    });

    it("repairs malformed entries without changing list positions", () => {
        const data = readNrgExtensionData({
            extensions: {
                NRG_interactivity_input: { actions: [null, { name: 3, kind: "lever" }, { name: "Ok", kind: "axis1d" }] },
                NRG_interactivity_ui: { strings: [{ text: ["a", "extra"] }, {}, "nope"], speakers: [{ name: -1, node: 1.5 }] },
                NRG_interactivity_scene: { assets: [{}, { uri: "b.glb" }] },
            },
        });
        expect(data.actions).toEqual([{ name: "", kind: "button" }, { name: "", kind: "button" }, { name: "Ok", kind: "axis1d" }]);
        expect(data.locales).toEqual(["en"]);
        expect(data.strings).toEqual([{ text: ["a"] }, { text: [""] }, { text: [""] }]);
        expect(data.speakers).toEqual([{ name: 0 }]);
        expect(data.assets).toEqual([{ uri: "" }, { uri: "b.glb" }]);
    });

    it("removes an extension object that has no data left and keeps other extensions", () => {
        const gltf: any = sampleGltf();
        writeNrgExtensionData(gltf, emptyNrgExtensionData());
        expect(gltf.extensions).toEqual({ KHR_materials_variants: { variants: [{ name: "a" }] } });
        const bare: any = { extensions: { NRG_interactivity_input: { actions: [{ name: "a", kind: "button" }] } } };
        writeNrgExtensionData(bare, emptyNrgExtensionData());
        expect(bare.extensions).toBeUndefined();
    });

    it("writes a default locale when strings exist without one", () => {
        const gltf: any = {};
        writeNrgExtensionData(gltf, { ...emptyNrgExtensionData(), strings: [{ text: [] }] });
        expect(gltf.extensions.NRG_interactivity_ui).toEqual({ locales: ["en"], strings: [{ text: [""] }] });
    });

    it("keeps every string aligned with the locales when locales change", () => {
        let data = addNrgString(emptyNrgExtensionData());
        expect(data.locales).toEqual(["en"]);
        data = { ...data, strings: [{ text: ["Hello"] }] };
        data = addNrgLocale(data, "is");
        expect(data.strings).toEqual([{ text: ["Hello", ""] }]);
        data = removeNrgLocale(data, 0);
        expect(data.locales).toEqual(["is"]);
        expect(data.strings).toEqual([{ text: [""] }]);
    });

    it("renumbers speaker names when an earlier string is removed", () => {
        const data: NrgExtensionData = {
            ...emptyNrgExtensionData(),
            locales: ["en"],
            strings: [{ text: ["line"] }, { text: ["Mara"] }, { text: ["Odd"] }],
            speakers: [{ name: 1 }, { name: 2, node: 4 }, { name: 0 }],
        };
        const next = removeNrgString(data, 0);
        expect(next.strings).toEqual([{ text: ["Mara"] }, { text: ["Odd"] }]);
        expect(next.speakers).toEqual([{ name: 0 }, { name: 1, node: 4 }, { name: 0 }]);
    });

    it("reports problems an author should fix", () => {
        const problems = validateNrgExtensionData({
            ...emptyNrgExtensionData(),
            actions: [{ name: " ", kind: "button", hint: "move" }],
            locales: ["en", "en", ""],
            strings: [{ text: ["a", "", ""] }],
            speakers: [{ name: 4, node: 9 }],
            assets: [{ uri: "" }],
        }, 3);
        expect(problems).toEqual([
            "Input action 0 has no name.",
            'Input action 0: hint "move" is for axis2d actions, not button.',
            'Locale "en" is listed more than once.',
            "Locale 2 has no language tag.",
            "Speaker 0 uses string 4 as its name, which does not exist.",
            "Speaker 0 is attached to node 9, which does not exist.",
            "Linked asset 0 has no URI.",
        ]);
        expect(validateNrgExtensionData(readNrgExtensionData(sampleGltf()), 13)).toEqual([]);
    });

    it("notifies subscribers of the store", () => {
        let calls = 0;
        const unsubscribe = nrgExtensionDataStore.subscribe(() => { calls++; });
        const data = emptyNrgExtensionData();
        nrgExtensionDataStore.set(data);
        expect(nrgExtensionDataStore.get()).toBe(data);
        unsubscribe();
        nrgExtensionDataStore.set(undefined);
        expect(calls).toBe(1);
        expect(nrgExtensionDataStore.get()).toBeUndefined();
    });
});

describe("NRG extension data in exported models", () => {
    const graph = { declarations: [{ op: "ui/showLine", extension: "NRG_interactivity_ui" }], nodes: [{ declaration: 0 }] };
    const edited = (): NrgExtensionData => ({
        ...emptyNrgExtensionData(),
        actions: [{ name: "Jump", kind: "button" }],
        locales: ["en"],
        strings: [{ text: ["Hi"] }],
    });

    it("keeps the source model's data when none is given", async () => {
        const gltf = readGlbJsonFromArrayBuffer(await packageAsGlb(encode(sampleGltf()), graph, noResources));
        expect(gltf.extensions.NRG_interactivity_input).toEqual(sampleGltf().extensions.NRG_interactivity_input);
        expect(gltf.extensions.NRG_interactivity_scene).toEqual(sampleGltf().extensions.NRG_interactivity_scene);
    });

    it("replaces the source model's data in a .glb", async () => {
        const gltf = readGlbJsonFromArrayBuffer(await packageAsGlb(encode(sampleGltf()), graph, noResources, edited()));
        expect(gltf.extensions.NRG_interactivity_input).toEqual({ actions: [{ name: "Jump", kind: "button" }] });
        expect(gltf.extensions.NRG_interactivity_ui).toEqual({ locales: ["en"], strings: [{ text: ["Hi"] }] });
        expect(gltf.extensions.NRG_interactivity_scene).toBeUndefined();
        expect(gltf.extensions.KHR_interactivity.graphs[0]).toEqual(graph);
        expect(gltf.extensions.KHR_materials_variants).toBeDefined();
    });

    it("adds the data and extensionsUsed entries to a .gltf", async () => {
        const files = await packageAsGltfFiles(encode({ asset: { version: "2.0" } }), graph, noResources, "model", edited());
        const gltf = JSON.parse(new TextDecoder().decode(files[0].data));
        expect(gltf.extensions.NRG_interactivity_input.actions).toHaveLength(1);
        expect(gltf.extensionsUsed).toEqual(["KHR_interactivity", "NRG_interactivity_ui", "NRG_interactivity_input"]);
    });
});
