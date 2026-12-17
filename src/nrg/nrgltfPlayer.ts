// A typed face on the nrglTF WebAssembly module (public/nrgltf): load an asset, run its graph and
// hear what it asks of a host. nrglTF never draws or opens files; everything a game shows goes
// through the handlers below, which is what lets the same file play in this tool and in an engine.

/** The parts of the Emscripten module this file uses. */
export interface NrgltfModule {
    _malloc(size: number): number;
    _free(pointer: number): void;
    addFunction(fn: (...args: number[]) => void, signature: string): number;
    removeFunction(pointer: number): void;
    UTF8ToString(pointer: number): string;
    getValue(pointer: number, type: string): number;
    setValue(pointer: number, value: number, type: string): void;
    HEAPU8: Uint8Array;
    [exported: string]: any;
}

export interface NrgltfModuleOptions {
    /** The bytes of nrgltf.wasm, for hosts that cannot fetch it (tests under Node). */
    wasmBinary?: ArrayBuffer | Uint8Array;
    locateFile?: (path: string) => string;
}

/**
 * Loads the module from the app's public folder. The import is hidden from the bundler on purpose:
 * the module is a prebuilt file served as is, not something webpack should try to compile.
 */
export async function loadNrgltfModule(baseUrl: string, options: NrgltfModuleOptions = {}): Promise<NrgltfModule> {
    const moduleUrl = `${baseUrl.replace(/\/$/, "")}/nrgltf.mjs`;
    const imported = await (new Function("url", "return import(url)") as (url: string) => Promise<any>)(moduleUrl);
    return imported.default(options);
}

export type NrgltfValue = boolean | number | number[] | string | null;

export interface NrgltfLine {
    /** The text in the player's locale. */
    text: string;
    textIndex: number;
    /** The speaker's name in the player's locale, or undefined when nobody is named. */
    speaker?: string;
    speakerIndex: number;
    /** Seconds the line stays, or 0 for until it is dismissed. */
    duration: number;
}

export interface NrgltfChoice {
    slot: number;
    text: string;
    enabled: boolean;
}

export interface NrgltfChoices {
    prompt?: string;
    /** The options that are present, in slot order. Pass an option's `slot` to choose(). */
    options: NrgltfChoice[];
    /** Seconds the player has, or 0 for no limit. */
    timeout: number;
}

export interface NrgltfPrompt {
    node: number;
    text: string;
    /** Index of the input action to show beside the text, or -1. */
    action: number;
}

export interface NrgltfInputAction {
    name: string;
    kind: "button" | "axis1d" | "axis2d";
    hint?: string;
}

export interface NrgltfLinkedAsset {
    /** Undefined when the file gives no usable relative URI; such an asset cannot be switched to. */
    uri?: string;
    name?: string;
}

export interface NrgltfHandlers {
    onEvent?: (id: string, values: Record<string, NrgltfValue>) => void;
    onLog?: (severity: number, message: string) => void;
    onLine?: (line: NrgltfLine | undefined) => void;
    onChoices?: (choices: NrgltfChoices | undefined) => void;
    onPrompt?: (prompt: NrgltfPrompt) => void;
    onPromptHidden?: (node: number) => void;
    /** The graph ended by switching to a linked asset. */
    onSwitch?: (asset: number) => void;
}

const INPUT_KINDS = ["button", "axis1d", "axis2d"] as const;
const COMPONENTS = [1, 1, 1, 2, 3, 4, 4, 9, 16];
const TYPE_BOOL = 0, TYPE_INT = 1, TYPE_REF = 9;
// wasm32 layout of nrgltf_value: the type, sixteen doubles from offset 8, the pointer of a ref at 136
const VALUE_SIZE = 144, VALUE_NUMBERS = 8, VALUE_POINTER = 136;

export class NrgltfLoadError extends Error {}

/**
 * One asset being played. Create it, then call tick() with the seconds that passed; the first
 * tick starts the graph. Call destroy() when done: the module's memory is not garbage collected.
 */
export class NrgltfPlayer {
    private readonly m: NrgltfModule;
    private asset = 0;
    private runtime = 0;
    private readonly callbacks: number[] = [];
    private localeIndex = 0;
    readonly handlers: NrgltfHandlers;

    constructor(module: NrgltfModule, gltf: Uint8Array | string, handlers: NrgltfHandlers = {}) {
        this.m = module;
        this.handlers = handlers;
        const m = this.m;
        const bytes = typeof gltf === "string" ? new TextEncoder().encode(gltf) : gltf;
        const data = m._malloc(Math.max(bytes.length, 1));
        const out = m._malloc(4);
        try {
            m.HEAPU8.set(bytes, data);
            const loaded = m._nrgltf_asset_load_memory(data, bytes.length, out);
            if (loaded !== 0) {
                throw new NrgltfLoadError(`nrglTF could not read the file: ${m.UTF8ToString(m._nrgltf_result_string(loaded))}`);
            }
            this.asset = m.getValue(out, "*");
            const status = m._nrgltf_asset_interactivity_status(this.asset);
            if (status !== 1) {
                const reason = status === 0 ? "the file has no KHR_interactivity graph" : m.UTF8ToString(m._nrgltf_asset_interactivity_error(this.asset));
                throw new NrgltfLoadError(`nrglTF rejected the graph: ${reason}`);
            }
            const created = m._nrgltf_runtime_create(this.asset, out);
            if (created !== 0) {
                throw new NrgltfLoadError(`nrglTF could not start the graph: ${m.UTF8ToString(m._nrgltf_result_string(created))}`);
            }
            this.runtime = m.getValue(out, "*");
            this.connect();
        } catch (error) {
            this.destroy();
            throw error;
        } finally {
            m._free(data);
            m._free(out);
        }
    }

    private callback(fn: (...args: number[]) => void, signature: string): number {
        const pointer = this.m.addFunction(fn, signature);
        this.callbacks.push(pointer);
        return pointer;
    }

    private connect(): void {
        const m = this.m;
        m._nrgltf_runtime_set_event_callback(this.runtime, this.callback((_user, id, valueIds, values, count) => {
            const read: Record<string, NrgltfValue> = {};
            for (let i = 0; i < count; i++) {
                read[m.UTF8ToString(m.getValue(valueIds + 4 * i, "*"))] = this.readValue(values + VALUE_SIZE * i);
            }
            this.handlers.onEvent?.(m.UTF8ToString(id), read);
        }, "viiiii"), 0);
        m._nrgltf_runtime_set_log_callback(this.runtime, this.callback((_user, severity, message) => {
            this.handlers.onLog?.(severity, m.UTF8ToString(message));
        }, "viii"), 0);

        // nrgltf_ui_callbacks: user, then six function pointers
        const ui = m._malloc(28);
        m.setValue(ui, 0, "*");
        m.setValue(ui + 4, this.callback((_user, line) => {
            const textIndex = m.getValue(line, "i32"), speakerIndex = m.getValue(line + 4, "i32");
            const name = speakerIndex >= 0 ? m._nrgltf_asset_speaker_name(this.asset, speakerIndex) : -1;
            this.handlers.onLine?.({
                text: this.string(textIndex) ?? "", textIndex,
                speaker: name >= 0 ? this.string(name) : undefined, speakerIndex,
                duration: m.getValue(line + 8, "double"),
            });
        }, "vii"), "*");
        m.setValue(ui + 8, this.callback(() => this.handlers.onLine?.(undefined), "vi"), "*");
        m.setValue(ui + 12, this.callback((_user, choices) => {
            // nrgltf_choices: prompt, text[4], enabled[4] as bytes, timeout
            const prompt = m.getValue(choices, "i32");
            const options: NrgltfChoice[] = [];
            for (let slot = 0; slot < 4; slot++) {
                const text = m.getValue(choices + 4 + 4 * slot, "i32");
                if (text >= 0) {
                    options.push({ slot, text: this.string(text) ?? "", enabled: m.getValue(choices + 20 + slot, "i8") !== 0 });
                }
            }
            this.handlers.onChoices?.({ prompt: prompt >= 0 ? this.string(prompt) : undefined, options, timeout: m.getValue(choices + 24, "double") });
        }, "vii"), "*");
        m.setValue(ui + 16, this.callback(() => this.handlers.onChoices?.(undefined), "vi"), "*");
        m.setValue(ui + 20, this.callback((_user, node, text, action) => {
            this.handlers.onPrompt?.({ node, text: this.string(text) ?? "", action });
        }, "viiii"), "*");
        m.setValue(ui + 24, this.callback((_user, node) => this.handlers.onPromptHidden?.(node), "vii"), "*");
        m._nrgltf_runtime_set_ui_callbacks(this.runtime, ui);
        m._free(ui);

        // nrgltf_scene_callbacks: user, load_asset (left empty: this host loads as part of switching), switch_asset
        const scene = m._malloc(12);
        m.setValue(scene, 0, "*");
        m.setValue(scene + 4, 0, "*");
        m.setValue(scene + 8, this.callback((_user, asset) => this.handlers.onSwitch?.(asset), "vii"), "*");
        m._nrgltf_runtime_set_scene_callbacks(this.runtime, scene);
        m._free(scene);
    }

    private readValue(pointer: number): NrgltfValue {
        const m = this.m;
        const type = m.getValue(pointer, "i32");
        if (type === TYPE_REF) {
            const text = m.getValue(pointer + VALUE_POINTER, "*");
            return text !== 0 ? m.UTF8ToString(text) : null;
        }
        const count = COMPONENTS[type] ?? 0;
        const numbers: number[] = [];
        for (let i = 0; i < count; i++) { numbers.push(m.getValue(pointer + VALUE_NUMBERS + 8 * i, "double")); }
        if (type === TYPE_BOOL) { return numbers[0] !== 0; }
        return count === 1 ? numbers[0] : numbers;
    }

    private text(pointer: number): string | undefined {
        return pointer !== 0 ? this.m.UTF8ToString(pointer) : undefined;
    }

    /** Advances the graph by `deltaSeconds`. Does nothing once the graph has switched away. */
    tick(deltaSeconds: number): void {
        if (this.runtime !== 0) { this.m._nrgltf_runtime_tick(this.runtime, deltaSeconds); }
    }

    /** Sends a custom event to the graph; false when it declares no event with this id. */
    sendEvent(id: string, values: Record<string, number | boolean> = {}): boolean {
        if (this.runtime === 0) { return false; }
        const m = this.m;
        const names = Object.keys(values);
        const allocations: number[] = [];
        const allocate = (size: number) => { const p = m._malloc(Math.max(size, 1)); allocations.push(p); return p; };
        const cString = (text: string) => {
            const bytes = new TextEncoder().encode(text);
            const pointer = allocate(bytes.length + 1);
            m.HEAPU8.set(bytes, pointer);
            m.HEAPU8[pointer + bytes.length] = 0;
            return pointer;
        };
        try {
            const idPointer = cString(id);
            const ids = allocate(4 * names.length);
            const array = allocate(VALUE_SIZE * names.length);
            m.HEAPU8.fill(0, array, array + VALUE_SIZE * names.length);
            names.forEach((name, i) => {
                const value = values[name];
                m.setValue(ids + 4 * i, cString(name), "*");
                // whole numbers go as int and the rest as float; a value of another type takes the event's default
                const type = typeof value === "boolean" ? TYPE_BOOL : Number.isInteger(value) ? TYPE_INT : 2;
                m.setValue(array + VALUE_SIZE * i, type, "i32");
                m.setValue(array + VALUE_SIZE * i + VALUE_NUMBERS, Number(value), "double");
            });
            return m._nrgltf_runtime_send_event(this.runtime, idPointer, ids, array, names.length) === 0;
        } finally {
            allocations.forEach((pointer) => m._free(pointer));
        }
    }

    get inputActions(): NrgltfInputAction[] {
        const m = this.m;
        const actions: NrgltfInputAction[] = [];
        for (let i = 0; i < m._nrgltf_asset_input_action_count(this.asset); i++) {
            actions.push({
                name: this.text(m._nrgltf_asset_input_action_name(this.asset, i)) ?? "",
                kind: INPUT_KINDS[m._nrgltf_asset_input_action_kind(this.asset, i)] ?? "button",
                hint: this.text(m._nrgltf_asset_input_action_hint(this.asset, i)),
            });
        }
        return actions;
    }

    /** Reports the state of an input action; the graph hears a change on its next tick. */
    setInput(action: number, pressed: boolean, x = pressed ? 1 : 0, y = 0, controller = 0): void {
        if (this.runtime !== 0) { this.m._nrgltf_runtime_set_input(this.runtime, action, controller, pressed ? 1 : 0, x, y); }
    }

    get locales(): string[] {
        const m = this.m;
        const tags: string[] = [];
        for (let i = 0; i < m._nrgltf_asset_locale_count(this.asset); i++) { tags.push(this.text(m._nrgltf_asset_locale(this.asset, i)) ?? ""); }
        return tags;
    }

    get locale(): number { return this.localeIndex; }

    /** The locale texts are read in, which the graph can read too. */
    set locale(index: number) {
        this.localeIndex = index;
        if (this.runtime !== 0) { this.m._nrgltf_runtime_set_locale(this.runtime, index); }
    }

    /** A text of the string table in the current locale, or undefined when out of range. */
    string(index: number): string | undefined {
        return index >= 0 ? this.text(this.m._nrgltf_asset_string(this.asset, index, this.localeIndex)) : undefined;
    }

    /** The player dismissed the line on show; false when there is none. */
    dismissLine(): boolean {
        return this.runtime !== 0 && this.m._nrgltf_runtime_dismiss_line(this.runtime) === 0;
    }

    /** The player picked the option in `slot`; false when it cannot be picked now. */
    choose(slot: number): boolean {
        return this.runtime !== 0 && this.m._nrgltf_runtime_choose(this.runtime, slot) === 0;
    }

    get linkedAssets(): NrgltfLinkedAsset[] {
        const m = this.m;
        const assets: NrgltfLinkedAsset[] = [];
        for (let i = 0; i < m._nrgltf_asset_linked_asset_count(this.asset); i++) {
            assets.push({ uri: this.text(m._nrgltf_asset_linked_asset_uri(this.asset, i)), name: this.text(m._nrgltf_asset_linked_asset_name(this.asset, i)) });
        }
        return assets;
    }

    /** The linked asset the graph switched to, or -1 while it is running. */
    get switchTarget(): number {
        return this.runtime !== 0 ? this.m._nrgltf_runtime_switch_target(this.runtime) : -1;
    }

    /** Seconds of graph time so far. */
    get time(): number {
        return this.runtime !== 0 ? this.m._nrgltf_runtime_time(this.runtime) : 0;
    }

    destroy(): void {
        if (this.runtime !== 0) { this.m._nrgltf_runtime_destroy(this.runtime); this.runtime = 0; }
        if (this.asset !== 0) { this.m._nrgltf_asset_destroy(this.asset); this.asset = 0; }
        this.callbacks.splice(0).forEach((pointer) => this.m.removeFunction(pointer));
    }
}

/**
 * The .gltf JSON nrglTF plays in the tool: the model's own JSON (or an empty asset) with the graph
 * being edited as its default graph. Buffers are not carried along, so animations that need them
 * do not play here.
 */
export function buildPlayableGltf(modelGltf: any | undefined, graph: any, writeNrgData?: (gltf: any) => void): string {
    const gltf = modelGltf !== undefined ? JSON.parse(JSON.stringify(modelGltf)) : { asset: { version: "2.0" } };
    gltf.extensions = { ...(gltf.extensions ?? {}), KHR_interactivity: { graphs: [graph], graph: 0 } };
    writeNrgData?.(gltf);
    const used = new Set<string>(gltf.extensionsUsed ?? []);
    Object.keys(gltf.extensions).filter((name) => name === "KHR_interactivity" || name.startsWith("NRG_")).forEach((name) => used.add(name));
    gltf.extensionsUsed = Array.from(used);
    return JSON.stringify(gltf);
}
