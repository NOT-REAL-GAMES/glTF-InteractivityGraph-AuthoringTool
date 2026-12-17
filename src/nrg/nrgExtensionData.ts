// Data that the NRG interactivity extensions keep at the root of a glTF asset, next to the
// KHR_interactivity graph: the input actions, the string table with its speakers, and the linked
// assets. Graph nodes refer to these entries by index (see src/authoring/spec/nrgNodes.ts), so the
// order of every list is significant.

export const NRG_INPUT_EXTENSION = "NRG_interactivity_input";
export const NRG_UI_EXTENSION = "NRG_interactivity_ui";
export const NRG_SCENE_EXTENSION = "NRG_interactivity_scene";

export const NRG_INPUT_KINDS = ["button", "axis1d", "axis2d"] as const;
export type NrgInputKind = typeof NRG_INPUT_KINDS[number];

/** Binding hints defined by NRG_interactivity_input, with the action kind each one applies to. */
export const NRG_INPUT_HINTS: ReadonlyArray<{ hint: string; kind: NrgInputKind }> = [
    { hint: "confirm", kind: "button" },
    { hint: "cancel", kind: "button" },
    { hint: "menu", kind: "button" },
    { hint: "next", kind: "button" },
    { hint: "previous", kind: "button" },
    { hint: "move", kind: "axis2d" },
    { hint: "look", kind: "axis2d" },
];

export interface NrgInputAction {
    name: string;
    kind: NrgInputKind;
    hint?: string;
    /** Omitted when true, which is the default. */
    enabled?: boolean;
}

export interface NrgString {
    /** One entry per locale, in the order of `locales`. */
    text: string[];
}

export interface NrgSpeaker {
    /** Index into `strings`. */
    name: number;
    /** Index of the glTF node the speaker is attached to. */
    node?: number;
}

export interface NrgLinkedAsset {
    uri: string;
    name?: string;
}

export interface NrgExtensionData {
    actions: NrgInputAction[];
    locales: string[];
    strings: NrgString[];
    speakers: NrgSpeaker[];
    assets: NrgLinkedAsset[];
    /** NRG_interactivity_scene shared values. Not editable yet; carried through unchanged. */
    shared: unknown[];
}

export const DEFAULT_NRG_LOCALE = "en";

export const emptyNrgExtensionData = (): NrgExtensionData => ({
    actions: [], locales: [], strings: [], speakers: [], assets: [], shared: [],
});

export const isNrgExtensionDataEmpty = (data: NrgExtensionData): boolean =>
    data.actions.length === 0 && data.locales.length === 0 && data.strings.length === 0
    && data.speakers.length === 0 && data.assets.length === 0 && data.shared.length === 0;

const isObject = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value);

const arrayOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

const isIndex = (value: unknown): value is number =>
    typeof value === "number" && Number.isInteger(value) && value >= 0;

/**
 * Reads the NRG extension data of a glTF JSON object. Malformed entries are repaired rather than
 * rejected (a missing kind becomes "button", a short `text` array is padded), because indices in
 * the graph refer to list positions and dropping an entry would silently retarget every later one.
 */
export function readNrgExtensionData(gltf: any): NrgExtensionData {
    const extensions = isObject(gltf?.extensions) ? gltf.extensions : {};
    const input = isObject(extensions[NRG_INPUT_EXTENSION]) ? extensions[NRG_INPUT_EXTENSION] : {};
    const ui = isObject(extensions[NRG_UI_EXTENSION]) ? extensions[NRG_UI_EXTENSION] : {};
    const scene = isObject(extensions[NRG_SCENE_EXTENSION]) ? extensions[NRG_SCENE_EXTENSION] : {};

    const actions = arrayOf(input.actions).map((raw): NrgInputAction => {
        const entry = isObject(raw) ? raw : {};
        const action: NrgInputAction = {
            name: typeof entry.name === "string" ? entry.name : "",
            kind: NRG_INPUT_KINDS.includes(entry.kind as NrgInputKind) ? entry.kind as NrgInputKind : "button",
        };
        if (typeof entry.hint === "string" && entry.hint !== "") { action.hint = entry.hint; }
        if (entry.enabled === false) { action.enabled = false; }
        return action;
    });

    const rawStrings = arrayOf(ui.strings);
    const locales = arrayOf(ui.locales).map((locale) => (typeof locale === "string" ? locale : ""));
    if (locales.length === 0 && rawStrings.length > 0) { locales.push(DEFAULT_NRG_LOCALE); }
    const strings = rawStrings.map((raw): NrgString => {
        const text = arrayOf(isObject(raw) ? raw.text : undefined);
        return { text: locales.map((_, index) => (typeof text[index] === "string" ? text[index] as string : "")) };
    });

    const speakers = arrayOf(ui.speakers).map((raw): NrgSpeaker => {
        const entry = isObject(raw) ? raw : {};
        const speaker: NrgSpeaker = { name: isIndex(entry.name) ? entry.name : 0 };
        if (isIndex(entry.node)) { speaker.node = entry.node; }
        return speaker;
    });

    const assets = arrayOf(scene.assets).map((raw): NrgLinkedAsset => {
        const entry = isObject(raw) ? raw : {};
        const asset: NrgLinkedAsset = { uri: typeof entry.uri === "string" ? entry.uri : "" };
        if (typeof entry.name === "string" && entry.name !== "") { asset.name = entry.name; }
        return asset;
    });

    return { actions, locales, strings, speakers, assets, shared: JSON.parse(JSON.stringify(arrayOf(scene.shared))) };
}

const setRootExtension = (gltf: any, name: string, value: Record<string, unknown> | undefined): void => {
    if (value === undefined) {
        if (isObject(gltf.extensions)) {
            delete gltf.extensions[name];
            if (Object.keys(gltf.extensions).length === 0) { delete gltf.extensions; }
        }
        return;
    }
    gltf.extensions ??= {};
    gltf.extensions[name] = value;
    gltf.extensionsUsed ??= [];
    if (!gltf.extensionsUsed.includes(name)) { gltf.extensionsUsed.push(name); }
};

/**
 * Writes the data into the root extensions of a glTF JSON object, replacing what was there. An
 * extension with no data is removed from the root. `extensionsUsed` only ever gains names here:
 * an extension can still be in use through a graph declaration (see setInteractivityGraph).
 */
export function writeNrgExtensionData(gltf: any, data: NrgExtensionData): void {
    setRootExtension(gltf, NRG_INPUT_EXTENSION, data.actions.length > 0 ? { actions: data.actions } : undefined);

    let ui: Record<string, unknown> | undefined;
    if (data.strings.length > 0 || data.speakers.length > 0 || data.locales.length > 0) {
        // the extension requires at least one locale and a strings array
        const locales = data.locales.length > 0 ? data.locales : [DEFAULT_NRG_LOCALE];
        ui = {
            locales,
            strings: data.strings.map((entry) => ({ text: locales.map((_, index) => entry.text[index] ?? "") })),
        };
        if (data.speakers.length > 0) { ui.speakers = data.speakers; }
    }
    setRootExtension(gltf, NRG_UI_EXTENSION, ui);

    let scene: Record<string, unknown> | undefined;
    if (data.assets.length > 0 || data.shared.length > 0) {
        scene = {};
        if (data.assets.length > 0) { scene.assets = data.assets; }
        if (data.shared.length > 0) { scene.shared = data.shared; }
    }
    setRootExtension(gltf, NRG_SCENE_EXTENSION, scene);
}

/** Problems an author should fix before shipping; none of them stop an export. */
export function validateNrgExtensionData(data: NrgExtensionData, nodeCount?: number): string[] {
    const problems: string[] = [];
    data.actions.forEach((action, index) => {
        if (action.name.trim() === "") { problems.push(`Input action ${index} has no name.`); }
        const hint = NRG_INPUT_HINTS.find((entry) => entry.hint === action.hint);
        if (hint !== undefined && hint.kind !== action.kind) {
            problems.push(`Input action ${index}: hint "${hint.hint}" is for ${hint.kind} actions, not ${action.kind}.`);
        }
    });
    const seenLocales = new Set<string>();
    data.locales.forEach((locale, index) => {
        if (locale.trim() === "") { problems.push(`Locale ${index} has no language tag.`); }
        else if (seenLocales.has(locale)) { problems.push(`Locale "${locale}" is listed more than once.`); }
        seenLocales.add(locale);
    });
    data.speakers.forEach((speaker, index) => {
        if (speaker.name >= data.strings.length) {
            problems.push(`Speaker ${index} uses string ${speaker.name} as its name, which does not exist.`);
        }
        if (speaker.node !== undefined && nodeCount !== undefined && speaker.node >= nodeCount) {
            problems.push(`Speaker ${index} is attached to node ${speaker.node}, which does not exist.`);
        }
    });
    data.assets.forEach((asset, index) => {
        if (asset.uri.trim() === "") { problems.push(`Linked asset ${index} has no URI.`); }
    });
    return problems;
}

// ---- list edits that keep cross references intact ------------------------------------------

export const addNrgLocale = (data: NrgExtensionData, locale: string): NrgExtensionData => ({
    ...data,
    locales: [...data.locales, locale],
    strings: data.strings.map((entry) => ({ text: [...entry.text, ""] })),
});

export const removeNrgLocale = (data: NrgExtensionData, index: number): NrgExtensionData => ({
    ...data,
    locales: data.locales.filter((_, i) => i !== index),
    strings: data.strings.map((entry) => ({ text: entry.text.filter((_, i) => i !== index) })),
});

/** Adds a string, creating the default locale first when the table has none. */
export const addNrgString = (data: NrgExtensionData): NrgExtensionData => {
    const locales = data.locales.length > 0 ? data.locales : [DEFAULT_NRG_LOCALE];
    return { ...data, locales, strings: [...data.strings, { text: locales.map(() => "") }] };
};

/** Removes a string and moves speaker names that pointed past it down by one. */
export const removeNrgString = (data: NrgExtensionData, index: number): NrgExtensionData => ({
    ...data,
    strings: data.strings.filter((_, i) => i !== index),
    speakers: data.speakers.map((speaker) => (speaker.name > index ? { ...speaker, name: speaker.name - 1 } : speaker)),
});

// ---- the tool's current data ----------------------------------------------------------------

// Kept outside React so that the model loader and the exporter, which are plain functions, read
// and write the same value as the editor panel. `undefined` means nothing was imported or edited:
// an export then leaves the model's own NRG extension data untouched.
let current: NrgExtensionData | undefined;
const listeners = new Set<() => void>();

export const nrgExtensionDataStore = {
    get: (): NrgExtensionData | undefined => current,
    set: (data: NrgExtensionData | undefined): void => {
        current = data;
        listeners.forEach((listener) => listener());
    },
    subscribe: (listener: () => void): (() => void) => {
        listeners.add(listener);
        return () => { listeners.delete(listener); };
    },
};
