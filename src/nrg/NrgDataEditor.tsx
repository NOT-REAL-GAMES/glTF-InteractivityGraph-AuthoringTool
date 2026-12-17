import React, { useState, useSyncExternalStore } from "react";
import { Button, Form, Nav } from "react-bootstrap";
import {
    addNrgLocale,
    addNrgString,
    emptyNrgExtensionData,
    NRG_INPUT_HINTS,
    NRG_INPUT_KINDS,
    NrgExtensionData,
    nrgExtensionDataStore,
    NrgInputKind,
    removeNrgLocale,
    removeNrgString,
    validateNrgExtensionData,
    writeNrgExtensionData,
} from "./nrgExtensionData";

type NrgDataTab = "actions" | "strings" | "speakers" | "assets";

const TABS: ReadonlyArray<{ id: NrgDataTab; label: string; count: (data: NrgExtensionData) => number }> = [
    { id: "actions", label: "Input actions", count: (data) => data.actions.length },
    { id: "strings", label: "Strings", count: (data) => data.strings.length },
    { id: "speakers", label: "Speakers", count: (data) => data.speakers.length },
    { id: "assets", label: "Linked assets", count: (data) => data.assets.length },
];

const HEADER_STYLE: React.CSSProperties = { fontSize: 11, color: "#999" };
const ROW_STYLE: React.CSSProperties = { display: "flex", alignItems: "center", gap: 6, marginTop: 6 };
const INDEX_STYLE: React.CSSProperties = {
    flex: "0 0 auto", minWidth: 28, textAlign: "center", fontSize: 11, fontFamily: "monospace",
    color: "#555", background: "#eee", borderRadius: 4, padding: "2px 4px",
};

// the number a graph node uses to refer to the entry
const IndexBadge = (props: { index: number }) => (
    <span style={INDEX_STYLE} title={`Nodes refer to this entry as ${props.index}`}>{props.index}</span>
);

const RemoveButton = (props: { label: string; onClick: () => void }) => (
    <Button variant={"outline-secondary"} size={"sm"} aria-label={props.label} title={props.label} onClick={props.onClick} style={{ flex: "0 0 auto" }}>
        ✕
    </Button>
);

const EmptyHint = (props: { children: React.ReactNode }) => (
    <p style={{ color: "#888", textAlign: "center", marginTop: 32 }}>{props.children}</p>
);

const replaceAt = <T,>(list: T[], index: number, value: T): T[] => list.map((entry, i) => (i === index ? value : entry));
const removeAt = <T,>(list: T[], index: number): T[] => list.filter((_, i) => i !== index);

/** The JSON this data becomes at the root of the exported glTF. */
const previewJson = (data: NrgExtensionData): string => {
    const gltf: any = {};
    writeNrgExtensionData(gltf, data);
    return JSON.stringify(gltf.extensions ?? {}, undefined, 2);
};

/**
 * Editor for the root data of the NRG interactivity extensions. It reads and writes
 * nrgExtensionDataStore, the same value the model loader fills and the exporter embeds.
 * `nodeCount` is the number of nodes in the loaded model, when one is loaded.
 */
export const NrgDataEditor = (props: { nodeCount?: number; onChange?: () => void }) => {
    const stored = useSyncExternalStore(nrgExtensionDataStore.subscribe, nrgExtensionDataStore.get);
    const data = stored ?? emptyNrgExtensionData();
    const [tab, setTab] = useState<NrgDataTab>("actions");

    const commit = (next: NrgExtensionData) => {
        nrgExtensionDataStore.set(next);
        props.onChange?.();
    };

    const problems = validateNrgExtensionData(data, props.nodeCount);
    const stringLabel = (index: number): string => {
        const text = data.strings[index]?.text[0] ?? "";
        return text === "" ? `${index}` : `${index}: ${text.length > 40 ? `${text.slice(0, 40)}…` : text}`;
    };

    const actionsTab = (
        <div data-testid={"nrg-actions"}>
            {data.actions.length === 0 && <EmptyHint>No input actions yet. Input event nodes pick an action by its number.</EmptyHint>}
            {data.actions.length > 0 && (
                <div style={{ ...ROW_STYLE, marginTop: 0 }}>
                    <span style={{ minWidth: 28 }}/>
                    <span style={{ ...HEADER_STYLE, flex: "2 1 0" }}>Name shown to the player</span>
                    <span style={{ ...HEADER_STYLE, flex: "1 1 0" }}>Kind</span>
                    <span style={{ ...HEADER_STYLE, flex: "1 1 0" }}>Binding hint</span>
                    <span style={{ ...HEADER_STYLE, flex: "0 0 70px" }}>Enabled</span>
                    <span style={{ flex: "0 0 31px" }}/>
                </div>
            )}
            {data.actions.map((action, index) => {
                const update = (patch: Partial<typeof action>) => {
                    const next = { ...action, ...patch };
                    if (next.hint === undefined || next.hint === "") { delete next.hint; }
                    if (next.enabled !== false) { delete next.enabled; }
                    commit({ ...data, actions: replaceAt(data.actions, index, next) });
                };
                return (
                    <div key={index} style={ROW_STYLE}>
                        <IndexBadge index={index}/>
                        <Form.Control size={"sm"} type={"text"} style={{ flex: "2 1 0" }} value={action.name} placeholder={`action #${index}`}
                            aria-label={`Action ${index} name`} onChange={(e) => update({ name: e.target.value })}/>
                        <Form.Control as={"select"} size={"sm"} style={{ flex: "1 1 0" }} value={action.kind} aria-label={`Action ${index} kind`}
                            onChange={(e) => {
                                // a hint belongs to one kind, so it cannot survive a change of kind
                                const kind = e.target.value as NrgInputKind;
                                const keepHint = NRG_INPUT_HINTS.some((entry) => entry.hint === action.hint && entry.kind === kind);
                                update({ kind, hint: keepHint ? action.hint : undefined });
                            }}>
                            {NRG_INPUT_KINDS.map((kind) => <option key={kind} value={kind}>{kind}</option>)}
                        </Form.Control>
                        <Form.Control as={"select"} size={"sm"} style={{ flex: "1 1 0" }} value={action.hint ?? ""} aria-label={`Action ${index} hint`}
                            onChange={(e) => update({ hint: e.target.value })}>
                            <option value={""}>none</option>
                            {NRG_INPUT_HINTS.filter((entry) => entry.kind === action.kind).map((entry) => (
                                <option key={entry.hint} value={entry.hint}>{entry.hint}</option>
                            ))}
                            {/* a hint this tool does not know stays selectable so that it is not lost */}
                            {action.hint !== undefined && !NRG_INPUT_HINTS.some((entry) => entry.hint === action.hint && entry.kind === action.kind) && (
                                <option value={action.hint}>{action.hint}</option>
                            )}
                        </Form.Control>
                        <span style={{ flex: "0 0 70px", textAlign: "center" }}>
                            <Form.Check type={"checkbox"} checked={action.enabled !== false} aria-label={`Action ${index} enabled`}
                                onChange={(e) => update({ enabled: e.target.checked ? undefined : false })}/>
                        </span>
                        <RemoveButton label={`Remove action ${index}`} onClick={() => commit({ ...data, actions: removeAt(data.actions, index) })}/>
                    </div>
                );
            })}
            <hr style={{ borderTop: "1px solid #ddd", margin: "8px 0" }}/>
            <Button variant={"outline-primary"} id={"nrg-add-action-btn"}
                onClick={() => commit({ ...data, actions: [...data.actions, { name: `Action ${data.actions.length + 1}`, kind: "button" }] })}>
                + Add Action
            </Button>
        </div>
    );

    const stringsTab = (
        <div data-testid={"nrg-strings"}>
            <div style={{ ...ROW_STYLE, marginTop: 0, flexWrap: "wrap" }}>
                <span style={HEADER_STYLE}>Locales (BCP 47 tags)</span>
                {data.locales.map((locale, index) => (
                    <span key={index} style={{ display: "inline-flex", gap: 2 }}>
                        <Form.Control size={"sm"} type={"text"} style={{ width: 80 }} value={locale} placeholder={"en"} aria-label={`Locale ${index}`}
                            onChange={(e) => commit({ ...data, locales: replaceAt(data.locales, index, e.target.value) })}/>
                        {/* the table needs one locale for as long as it holds text */}
                        {(data.locales.length > 1 || data.strings.length === 0) && (
                            <RemoveButton label={`Remove locale ${index} and its translations`} onClick={() => commit(removeNrgLocale(data, index))}/>
                        )}
                    </span>
                ))}
                <Button variant={"outline-primary"} size={"sm"} id={"nrg-add-locale-btn"} onClick={() => commit(addNrgLocale(data, ""))}>
                    + Add Locale
                </Button>
            </div>
            {data.strings.length === 0 && <EmptyHint>No strings yet. Dialogue nodes pick their text by its number.</EmptyHint>}
            {data.strings.map((entry, index) => (
                <div key={index} style={{ ...ROW_STYLE, alignItems: "flex-start" }}>
                    <IndexBadge index={index}/>
                    <div style={{ flex: "1 1 0", display: "flex", flexDirection: "column", gap: 4 }}>
                        {data.locales.map((locale, localeIndex) => (
                            <div key={localeIndex} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                {data.locales.length > 1 && <span style={{ ...HEADER_STYLE, flex: "0 0 36px" }}>{locale || "?"}</span>}
                                <Form.Control size={"sm"} type={"text"} value={entry.text[localeIndex] ?? ""} placeholder={`string #${index}`}
                                    aria-label={`String ${index} ${locale}`}
                                    onChange={(e) => commit({ ...data, strings: replaceAt(data.strings, index, { text: replaceAt(data.locales.map((_, i) => entry.text[i] ?? ""), localeIndex, e.target.value) }) })}/>
                            </div>
                        ))}
                    </div>
                    <RemoveButton label={`Remove string ${index}`} onClick={() => commit(removeNrgString(data, index))}/>
                </div>
            ))}
            <hr style={{ borderTop: "1px solid #ddd", margin: "8px 0" }}/>
            <Button variant={"outline-primary"} id={"nrg-add-string-btn"} onClick={() => commit(addNrgString(data))}>
                + Add String
            </Button>
        </div>
    );

    const speakersTab = (
        <div data-testid={"nrg-speakers"}>
            {data.speakers.length === 0 && <EmptyHint>No speakers yet. A speaker is a name from the string table, optionally attached to a node.</EmptyHint>}
            {data.speakers.length > 0 && (
                <div style={{ ...ROW_STYLE, marginTop: 0 }}>
                    <span style={{ minWidth: 28 }}/>
                    <span style={{ ...HEADER_STYLE, flex: "2 1 0" }}>Name (a string)</span>
                    <span style={{ ...HEADER_STYLE, flex: "1 1 0" }}>Node index (optional)</span>
                    <span style={{ flex: "0 0 31px" }}/>
                </div>
            )}
            {data.speakers.map((speaker, index) => (
                <div key={index} style={ROW_STYLE}>
                    <IndexBadge index={index}/>
                    <Form.Control as={"select"} size={"sm"} style={{ flex: "2 1 0" }} value={speaker.name} aria-label={`Speaker ${index} name`}
                        onChange={(e) => commit({ ...data, speakers: replaceAt(data.speakers, index, { ...speaker, name: Number(e.target.value) }) })}>
                        {data.strings.map((_, stringIndex) => <option key={stringIndex} value={stringIndex}>{stringLabel(stringIndex)}</option>)}
                        {speaker.name >= data.strings.length && <option value={speaker.name}>{speaker.name} (missing)</option>}
                    </Form.Control>
                    <Form.Control size={"sm"} type={"number"} min={0} step={1} style={{ flex: "1 1 0" }} value={speaker.node ?? ""} placeholder={"none"}
                        aria-label={`Speaker ${index} node`}
                        onChange={(e) => {
                            const next = { ...speaker };
                            const node = Number(e.target.value);
                            if (e.target.value !== "" && Number.isInteger(node) && node >= 0) { next.node = node; } else { delete next.node; }
                            commit({ ...data, speakers: replaceAt(data.speakers, index, next) });
                        }}/>
                    <RemoveButton label={`Remove speaker ${index}`} onClick={() => commit({ ...data, speakers: removeAt(data.speakers, index) })}/>
                </div>
            ))}
            <hr style={{ borderTop: "1px solid #ddd", margin: "8px 0" }}/>
            <Button variant={"outline-primary"} id={"nrg-add-speaker-btn"} disabled={data.strings.length === 0}
                title={data.strings.length === 0 ? "Add the speaker's name to the string table first" : undefined}
                onClick={() => commit({ ...data, speakers: [...data.speakers, { name: 0 }] })}>
                + Add Speaker
            </Button>
        </div>
    );

    const assetsTab = (
        <div data-testid={"nrg-assets"}>
            {data.assets.length === 0 && <EmptyHint>No linked assets yet. Scene nodes load or switch to another glTF file by its number.</EmptyHint>}
            {data.assets.length > 0 && (
                <div style={{ ...ROW_STYLE, marginTop: 0 }}>
                    <span style={{ minWidth: 28 }}/>
                    <span style={{ ...HEADER_STYLE, flex: "1 1 0" }}>Name (optional)</span>
                    <span style={{ ...HEADER_STYLE, flex: "2 1 0" }}>Relative URI of a .gltf or .glb file</span>
                    <span style={{ flex: "0 0 31px" }}/>
                </div>
            )}
            {data.assets.map((asset, index) => {
                const update = (patch: Partial<typeof asset>) => {
                    const next = { ...asset, ...patch };
                    if (next.name === undefined || next.name === "") { delete next.name; }
                    commit({ ...data, assets: replaceAt(data.assets, index, next) });
                };
                return (
                    <div key={index} style={ROW_STYLE}>
                        <IndexBadge index={index}/>
                        <Form.Control size={"sm"} type={"text"} style={{ flex: "1 1 0" }} value={asset.name ?? ""} placeholder={`asset #${index}`}
                            aria-label={`Asset ${index} name`} onChange={(e) => update({ name: e.target.value })}/>
                        <Form.Control size={"sm"} type={"text"} style={{ flex: "2 1 0" }} value={asset.uri} placeholder={"harbor.glb"}
                            aria-label={`Asset ${index} URI`} onChange={(e) => update({ uri: e.target.value })}/>
                        <RemoveButton label={`Remove asset ${index}`} onClick={() => commit({ ...data, assets: removeAt(data.assets, index) })}/>
                    </div>
                );
            })}
            <hr style={{ borderTop: "1px solid #ddd", margin: "8px 0" }}/>
            <Button variant={"outline-primary"} id={"nrg-add-asset-btn"} onClick={() => commit({ ...data, assets: [...data.assets, { uri: "" }] })}>
                + Add Asset
            </Button>
        </div>
    );

    return (
        <div className={"graph-overlay-columns graph-overlay-columns--wide-main"}>
            <div className={"graph-overlay-columns__main"}>
                <Nav variant={"tabs"} activeKey={tab} onSelect={(key) => key && setTab(key as NrgDataTab)} style={{ marginBottom: 8 }}>
                    {TABS.map((entry) => (
                        <Nav.Item key={entry.id}>
                            <Nav.Link eventKey={entry.id} id={`nrg-tab-${entry.id}`}>{entry.label} ({entry.count(data)})</Nav.Link>
                        </Nav.Item>
                    ))}
                </Nav>
                <div style={{ flex: "1 1 auto", minHeight: 0, overflowY: "auto", overflowX: "hidden", overscrollBehavior: "contain", textAlign: "left", paddingRight: 4 }}>
                    {tab === "actions" && actionsTab}
                    {tab === "strings" && stringsTab}
                    {tab === "speakers" && speakersTab}
                    {tab === "assets" && assetsTab}
                    <p style={{ ...HEADER_STYLE, marginTop: 12 }}>
                        Nodes refer to entries by number. Removing an entry renumbers the ones after it, and nodes are not updated to follow.
                    </p>
                    {problems.length > 0 && (
                        <ul data-testid={"nrg-data-problems"} style={{ color: "#b45309", fontSize: 12, paddingLeft: 18 }}>
                            {problems.map((problem) => <li key={problem}>{problem}</li>)}
                        </ul>
                    )}
                </div>
            </div>
            <div className={"graph-overlay-columns__json"}>
                <span className={"graph-overlay-columns__json-label"}>glTF root extensions</span>
                <pre data-testid={"nrg-data-json"}>{previewJson(data)}</pre>
            </div>
        </div>
    );
};
