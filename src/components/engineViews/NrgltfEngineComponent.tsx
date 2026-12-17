import React, {useContext, useEffect, useRef, useState} from "react";
import { InteractivityGraphContext } from "../../InteractivityGraphContext";
import { readGltfJsonFromArrayBuffer } from "../../objectModel/glTFObjectModel";
import { omitEmptyGraphArrays } from "../../authoring/executableGraph";
import { nrgExtensionDataStore, readNrgExtensionData, writeNrgExtensionData } from "../../nrg/nrgExtensionData";
import {
    buildPlayableGltf, loadNrgltfModule, NrgltfChoices, NrgltfInputAction, NrgltfLine, NrgltfLinkedAsset, NrgltfModule, NrgltfPlayer, NrgltfPrompt,
} from "../../nrg/nrgltfPlayer";
import { pruneUnusedTypes } from "./modelExport";
import { IconPlay } from "../toolbarIcons";

interface NrgltfEngineComponentProps {
    modelUrl?: string | null;
}

// one module per page: it is the compiled runtime, each play creates its own asset and graph in it
let modulePromise: Promise<NrgltfModule> | undefined;
const nrgltfModule = (): Promise<NrgltfModule> => {
    modulePromise ??= loadNrgltfModule(new URL(`${process.env.PUBLIC_URL ?? ""}/nrgltf/`, document.baseURI).href)
        .catch((error) => { modulePromise = undefined; throw error; });
    return modulePromise;
};

const TICK_MS = 1000 / 60;

// the toolbar button style is made for a light bar; on the dark dialogue box it needs its own colours
const dialogueButton: React.CSSProperties = {background: "#e6e9ef", color: "#12161d", border: "1px solid #c7ceda"};

/**
 * Plays the graph in nrglTF, the runtime games ship with, instead of the tool's own reference
 * engine. There is no 3D view here: what the graph says and asks is shown as a host would show
 * it (a line of dialogue, a set of choices, prompts), next to its log and the events it sends.
 */
export const NrgltfEngineComponent: React.FC<NrgltfEngineComponentProps> = ({ modelUrl }) => {
    const [log, setLog] = useState<string[]>([]);
    const [line, setLine] = useState<NrgltfLine | undefined>();
    const [choices, setChoices] = useState<NrgltfChoices | undefined>();
    const [prompts, setPrompts] = useState<NrgltfPrompt[]>([]);
    const [actions, setActions] = useState<NrgltfInputAction[]>([]);
    const [locales, setLocales] = useState<string[]>([]);
    const [locale, setLocale] = useState(0);
    const [linkedAssets, setLinkedAssets] = useState<NrgltfLinkedAsset[]>([]);
    const [switchedTo, setSwitchedTo] = useState<number | undefined>();
    const [running, setRunning] = useState(false);
    const playerRef = useRef<NrgltfPlayer | null>(null);
    const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const modelGltfRef = useRef<any | undefined>(undefined);
    // a play that is still loading when the next one starts must not take over the panel
    const playCountRef = useRef(0);

    const {getExecutableGraph, loadGraphFromJson, clearGraphDirty, registerPlayHandler} = useContext(InteractivityGraphContext);

    const stop = () => {
        if (timerRef.current !== null) { clearInterval(timerRef.current); timerRef.current = null; }
        playerRef.current?.destroy();
        playerRef.current = null;
        setRunning(false);
    };

    const append = (entry: string) => setLog((previous) => [...previous, entry]);

    // `importedGraph` is the graph a model just brought along: it plays as it is in the file, while the editor catches up
    const play = async (importedGraph?: any) => {
        const playCount = ++playCountRef.current;
        stop();
        setLog([]);
        setLine(undefined);
        setChoices(undefined);
        setPrompts([]);
        setSwitchedTo(undefined);
        clearGraphDirty();
        try {
            const module = await nrgltfModule();
            if (playCount !== playCountRef.current) { return; }
            const graph = importedGraph ?? omitEmptyGraphArrays(pruneUnusedTypes(getExecutableGraph()));
            const nrgData = nrgExtensionDataStore.get();
            const gltf = buildPlayableGltf(modelGltfRef.current, graph, nrgData !== undefined ? (target) => writeNrgExtensionData(target, nrgData) : undefined);
            const player = new NrgltfPlayer(module, gltf, {
                onLog: (severity, message) => append(`[log ${severity}] ${message}`),
                onEvent: (id, values) => append(`[event] ${id} ${JSON.stringify(values)}`),
                onLine: setLine,
                onChoices: setChoices,
                onPrompt: (prompt) => setPrompts((previous) => [...previous.filter((shown) => shown.node !== prompt.node), prompt]),
                onPromptHidden: (node) => setPrompts((previous) => previous.filter((shown) => shown.node !== node)),
                onSwitch: (asset) => { setSwitchedTo(asset); setRunning(false); },
            });
            playerRef.current = player;
            setActions(player.inputActions);
            setLocales(player.locales);
            setLinkedAssets(player.linkedAssets);
            player.locale = Math.min(locale, Math.max(player.locales.length - 1, 0));
            setRunning(true);
            let last = performance.now();
            player.tick(0);
            timerRef.current = setInterval(() => {
                const now = performance.now();
                player.tick((now - last) / 1000);
                last = now;
            }, TICK_MS);
        } catch (error) {
            if (playCount === playCountRef.current) { append(`[error] ${error instanceof Error ? error.message : String(error)}`); }
        }
    };

    const playRef = useRef(play);
    playRef.current = play;
    useEffect(() => {
        registerPlayHandler(() => { void playRef.current(); });
        return () => {
            registerPlayHandler(null);
            playCountRef.current++;
            stop();
        };
    }, []);

    // the model gives the graph its scene: nodes, materials, cameras and the rest of the object model
    useEffect(() => {
        modelGltfRef.current = undefined;
        if (!modelUrl) { return; }
        let cancelled = false;
        fetch(modelUrl)
            .then((response) => response.arrayBuffer())
            .then((buffer) => {
                if (cancelled) { return; }
                const gltf = readGltfJsonFromArrayBuffer(buffer);
                modelGltfRef.current = gltf;
                // a model that carries a graph and game data opens them in the editor, as in the 3D view
                const interactivity = gltf?.extensions?.KHR_interactivity;
                const embedded = interactivity?.graphs?.[interactivity?.graph ?? 0];
                nrgExtensionDataStore.set(readNrgExtensionData(gltf));
                if (embedded !== undefined) { void loadGraphFromJson(JSON.parse(JSON.stringify(embedded))); }
                void playRef.current(embedded);
            })
            .catch((error) => { if (!cancelled) { append(`[error] Failed to load the model: ${error instanceof Error ? error.message : String(error)}`); } });
        return () => { cancelled = true; };
    }, [modelUrl]);

    const changeLocale = (index: number) => {
        setLocale(index);
        if (playerRef.current !== null) { playerRef.current.locale = index; }
    };

    const switchedAsset = switchedTo !== undefined ? linkedAssets[switchedTo] : undefined;

    return (
        <div className={"panel"} data-testid={"nrgltf-engine"}>
            <div className={"panel__toolbar"}>
                <button type="button" className="panel__toolbar-btn" data-testid={"nrgltf-engine-play-btn"} onClick={() => { void play(); }}>
                    <IconPlay/>
                    Play
                </button>
                {actions.map((action, index) => (
                    <button
                        key={index} type="button" className="panel__toolbar-btn" disabled={!running}
                        title={`Input action "${action.name}"${action.hint ? ` (${action.hint})` : ""}: hold to keep it pressed`}
                        data-testid={`nrgltf-engine-action-${index}`}
                        onMouseDown={() => playerRef.current?.setInput(index, true)}
                        onMouseUp={() => playerRef.current?.setInput(index, false)}
                        onMouseLeave={() => playerRef.current?.setInput(index, false)}
                    >
                        {action.name || `Action ${index}`}
                    </button>
                ))}
                <span className={"panel__toolbar-spacer"}/>
                {locales.length > 1 && (
                    <select aria-label={"Locale"} value={locale} onChange={(event) => changeLocale(Number(event.target.value))} data-testid={"nrgltf-engine-locale"}>
                        {locales.map((tag, index) => <option key={index} value={index}>{tag}</option>)}
                    </select>
                )}
                <span className={"panel__toolbar-label"}>nrglTF runtime</span>
            </div>
            <div className={"panel__body"} style={{background: "#12161d", color: "#e6e9ef"}}>
                <pre style={{flex: "1 1 auto", minHeight: 0, fontFamily: "var(--font-mono)", fontSize: "var(--fs-sm)", padding: "var(--sp-3)", margin: 0, overflow: "auto", color: "inherit"}} data-testid={"nrgltf-engine-log"}>
                    {log.join("\n")}
                </pre>
                {prompts.length > 0 && (
                    <div style={{padding: "var(--sp-2) var(--sp-3)", fontSize: "var(--fs-sm)", color: "#aab4c3"}} data-testid={"nrgltf-engine-prompts"}>
                        {prompts.map((prompt) => (
                            <div key={prompt.node}>
                                Prompt on node {prompt.node}: {prompt.text}{prompt.action >= 0 && actions[prompt.action] ? ` [${actions[prompt.action].name}]` : ""}
                            </div>
                        ))}
                    </div>
                )}
                {switchedTo !== undefined && (
                    <div style={{padding: "var(--sp-3)", background: "#1d2531"}} data-testid={"nrgltf-engine-switched"}>
                        The graph switched to linked asset {switchedTo}{switchedAsset ? `: ${switchedAsset.name ?? switchedAsset.uri ?? ""}${switchedAsset.name && switchedAsset.uri ? ` (${switchedAsset.uri})` : ""}` : ""}. A game would load that file now.
                    </div>
                )}
                {line !== undefined && (
                    <div style={{padding: "var(--sp-4)", background: "#1d2531", borderTop: "1px solid #2c3746"}} data-testid={"nrgltf-engine-line"}>
                        {line.speaker !== undefined && <div style={{fontWeight: 600, color: "#f8a848", marginBottom: "var(--sp-1)"}}>{line.speaker}</div>}
                        <div style={{fontSize: "1.05rem"}}>{line.text}</div>
                        <button type="button" className="panel__toolbar-btn" style={{...dialogueButton, marginTop: "var(--sp-2)"}} data-testid={"nrgltf-engine-continue"} onClick={() => { if (playerRef.current?.dismissLine()) { setLine(undefined); } }}>
                            Continue
                        </button>
                    </div>
                )}
                {choices !== undefined && (
                    <div style={{padding: "var(--sp-4)", background: "#1d2531", borderTop: "1px solid #2c3746"}} data-testid={"nrgltf-engine-choices"}>
                        {choices.prompt !== undefined && <div style={{fontSize: "1.05rem", marginBottom: "var(--sp-2)"}}>{choices.prompt}</div>}
                        <div style={{display: "flex", flexWrap: "wrap", gap: "var(--sp-2)"}}>
                            {choices.options.map((option) => (
                                <button
                                    key={option.slot} type="button" className="panel__toolbar-btn" disabled={!option.enabled}
                                    style={{...dialogueButton, opacity: option.enabled ? 1 : 0.45}}
                                    data-testid={`nrgltf-engine-choice-${option.slot}`}
                                    onClick={() => { if (playerRef.current?.choose(option.slot)) { setChoices(undefined); } }}
                                >
                                    {option.text}
                                </button>
                            ))}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};
