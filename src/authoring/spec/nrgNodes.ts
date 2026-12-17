import { InteractivityConfigurationValueType } from "../../BasicBehaveEngine/types/InteractivityGraph";
import { AuthoredNode } from "./AuthoredGraph";

// Authoring specs for the NRG interactivity extensions. The operations are specified in
// https://github.com/NOT-REAL-GAMES/glTF/tree/main/extensions/2.0/Vendor (NRG_interactivity_input,
// NRG_interactivity_ui, NRG_interactivity_scene). They are kept apart from the Khronos specs in
// nodes.ts so that merges from upstream stay small.
//
// Value socket types are indices into standardTypes: 0 bool, 1 int, 2 float, 3 float2, 9 ref.
//
// No engine in this tool implements these operations yet, so a graph that uses them runs them as
// no-ops here, exactly as a runtime without the extension would. They are listed as host-provided
// in tst/opRegistryParity.test.ts.
export const NRG_INTERACTIVITY_EXTENSIONS = [
    "NRG_interactivity_input",
    "NRG_interactivity_ui",
    "NRG_interactivity_scene",
] as const;

export const nrgNodeSpecs: Omit<AuthoredNode, "declaration">[] = [
    {
        op: "event/onInputPressed",
        extension: "NRG_interactivity_input",
        description: "Event that is triggered when an input action is pressed",
        aliases: ["button", "key", "press", "gamepad", "keyboard", "action"],
        configuration: {
            action: {
                type: InteractivityConfigurationValueType.INT,
                description: "Index of the input action in NRG_interactivity_input.actions",
                value: [undefined]
            }
        },
        flows: {
            output: {
                out: {
                    node: undefined,
                    socket: undefined
                }
            }
        },
        values: {
            output: {
                controllerIndex: {
                    description: "Index of the controller that generated the event",
                    typeOptions: [1],
                    type: 1,
                    value: [undefined]
                },
                event: {
                    description: "The event reference",
                    typeOptions: [9],
                    type: 9,
                    value: [undefined]
                }
            }
        }
    },
    {
        op: "event/onInputReleased",
        extension: "NRG_interactivity_input",
        description: "Event that is triggered when an input action is released",
        aliases: ["button", "key", "release", "gamepad", "keyboard", "action"],
        configuration: {
            action: {
                type: InteractivityConfigurationValueType.INT,
                description: "Index of the input action in NRG_interactivity_input.actions",
                value: [undefined]
            }
        },
        flows: {
            output: {
                out: {
                    node: undefined,
                    socket: undefined
                }
            }
        },
        values: {
            output: {
                controllerIndex: {
                    description: "Index of the controller that generated the event",
                    typeOptions: [1],
                    type: 1,
                    value: [undefined]
                },
                duration: {
                    description: "Seconds the action was held",
                    typeOptions: [2],
                    type: 2,
                    value: [undefined]
                },
                event: {
                    description: "The event reference",
                    typeOptions: [9],
                    type: 9,
                    value: [undefined]
                }
            }
        }
    },
    {
        op: "input/get",
        extension: "NRG_interactivity_input",
        description: "Read the current state of an input action",
        aliases: ["axis", "stick", "move", "look", "held"],
        configuration: {
            action: {
                type: InteractivityConfigurationValueType.INT,
                description: "Index of the input action in NRG_interactivity_input.actions",
                value: [undefined]
            }
        },
        values: {
            output: {
                pressed: {
                    description: "True while the action is held",
                    typeOptions: [0],
                    type: 0,
                    value: [undefined]
                },
                value: {
                    description: "Current value; a button yields (1, 0) or (0, 0)",
                    typeOptions: [3],
                    type: 3,
                    value: [undefined, undefined]
                }
            }
        }
    },
    {
        op: "ui/showLine",
        extension: "NRG_interactivity_ui",
        description: "Present one line of text, such as a line of dialogue",
        aliases: ["dialogue", "dialog", "subtitle", "say", "speak", "text"],
        flows: {
            input: {
                in: {
                    node: undefined,
                    socket: undefined
                },
                cancel: {
                    node: undefined,
                    socket: undefined
                }
            },
            output: {
                out: {
                    node: undefined,
                    socket: undefined
                },
                done: {
                    node: undefined,
                    socket: undefined
                },
                err: {
                    node: undefined,
                    socket: undefined
                }
            }
        },
        values: {
            input: {
                text: {
                    description: "Index of the line in NRG_interactivity_ui.strings",
                    typeOptions: [1],
                    type: 1,
                    value: [undefined]
                },
                speaker: {
                    description: "Index of the speaker in NRG_interactivity_ui.speakers, or -1",
                    typeOptions: [1],
                    type: 1,
                    value: [-1]
                },
                duration: {
                    description: "Seconds to show the line; unset means until the player dismisses it",
                    typeOptions: [2],
                    type: 2,
                    value: [undefined]
                }
            }
        }
    },
    {
        op: "ui/showChoices",
        extension: "NRG_interactivity_ui",
        description: "Ask the player to pick one of up to four options",
        aliases: ["choice", "choose", "option", "decision", "dialogue", "branch", "menu"],
        flows: {
            input: {
                in: {
                    node: undefined,
                    socket: undefined
                },
                cancel: {
                    node: undefined,
                    socket: undefined
                }
            },
            output: {
                out: {
                    node: undefined,
                    socket: undefined
                },
                chosen: {
                    node: undefined,
                    socket: undefined
                },
                timeout: {
                    node: undefined,
                    socket: undefined
                },
                err: {
                    node: undefined,
                    socket: undefined
                }
            }
        },
        values: {
            input: {
                prompt: {
                    description: "String index of the question, or -1",
                    typeOptions: [1],
                    type: 1,
                    value: [-1]
                },
                text0: {
                    description: "String index of option 0, or -1 to leave it out",
                    typeOptions: [1],
                    type: 1,
                    value: [-1]
                },
                text1: {
                    description: "String index of option 1, or -1 to leave it out",
                    typeOptions: [1],
                    type: 1,
                    value: [-1]
                },
                text2: {
                    description: "String index of option 2, or -1 to leave it out",
                    typeOptions: [1],
                    type: 1,
                    value: [-1]
                },
                text3: {
                    description: "String index of option 3, or -1 to leave it out",
                    typeOptions: [1],
                    type: 1,
                    value: [-1]
                },
                enabled0: {
                    description: "Whether option 0 can be picked",
                    typeOptions: [0],
                    type: 0,
                    value: [true]
                },
                enabled1: {
                    description: "Whether option 1 can be picked",
                    typeOptions: [0],
                    type: 0,
                    value: [true]
                },
                enabled2: {
                    description: "Whether option 2 can be picked",
                    typeOptions: [0],
                    type: 0,
                    value: [true]
                },
                enabled3: {
                    description: "Whether option 3 can be picked",
                    typeOptions: [0],
                    type: 0,
                    value: [true]
                },
                timeout: {
                    description: "Seconds allowed; unset means no limit",
                    typeOptions: [2],
                    type: 2,
                    value: [undefined]
                }
            },
            output: {
                choice: {
                    description: "Index of the picked option, or -1",
                    typeOptions: [1],
                    type: 1,
                    value: [undefined]
                }
            }
        }
    },
    {
        op: "ui/showPrompt",
        extension: "NRG_interactivity_ui",
        description: "Attach a short label to a node, such as \"Open\" on a door",
        aliases: ["label", "hint", "tooltip", "interact"],
        flows: {
            input: {
                in: {
                    node: undefined,
                    socket: undefined
                },
                hide: {
                    node: undefined,
                    socket: undefined
                }
            },
            output: {
                out: {
                    node: undefined,
                    socket: undefined
                },
                err: {
                    node: undefined,
                    socket: undefined
                }
            }
        },
        values: {
            input: {
                node: {
                    description: "The glTF node the prompt belongs to",
                    typeOptions: [9],
                    type: 9,
                    value: [undefined]
                },
                text: {
                    description: "Index of the label in NRG_interactivity_ui.strings",
                    typeOptions: [1],
                    type: 1,
                    value: [undefined]
                },
                action: {
                    description: "Index of an input action to show beside the label, or -1",
                    typeOptions: [1],
                    type: 1,
                    value: [-1]
                }
            }
        }
    },
    {
        op: "scene/load",
        extension: "NRG_interactivity_scene",
        description: "Fetch and prepare a linked asset without showing it",
        aliases: ["preload", "asset", "level", "chapter"],
        flows: {
            input: {
                in: {
                    node: undefined,
                    socket: undefined
                }
            },
            output: {
                out: {
                    node: undefined,
                    socket: undefined
                },
                done: {
                    node: undefined,
                    socket: undefined
                },
                err: {
                    node: undefined,
                    socket: undefined
                }
            }
        },
        values: {
            input: {
                asset: {
                    description: "Index of the asset in NRG_interactivity_scene.assets",
                    typeOptions: [1],
                    type: 1,
                    value: [undefined]
                }
            }
        }
    },
    {
        op: "scene/switch",
        extension: "NRG_interactivity_scene",
        description: "Replace the running asset with a linked one",
        aliases: ["level", "chapter", "episode", "goto", "transition", "asset"],
        flows: {
            input: {
                in: {
                    node: undefined,
                    socket: undefined
                }
            },
            output: {
                err: {
                    node: undefined,
                    socket: undefined
                }
            }
        },
        values: {
            input: {
                asset: {
                    description: "Index of the asset in NRG_interactivity_scene.assets",
                    typeOptions: [1],
                    type: 1,
                    value: [undefined]
                }
            }
        }
    },
];
