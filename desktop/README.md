# Desktop shell

A thin [Electron](https://www.electronjs.org/) shell that runs the authoring tool as a desktop
application. The tool itself is unchanged: it is the ordinary web bundle, served from disk under
its own origin (`app://tool/`). Another host with a web view, such as a game editor, can show the
same bundle without this folder.

Run these from the repository root.

| Command | What it does |
|---------|--------------|
| `npm run desktop:install` | Installs Electron and the packager into `desktop/node_modules` (once). |
| `npm run desktop:build` | Builds the web bundle into `build/` with relative asset URLs. |
| `npm run desktop:start` | Opens the shell on the bundle in `build/`. |
| `npm run desktop:dist` | Builds the bundle and packages an installer into `desktop/dist/` for the current platform (AppImage, NSIS or DMG). |

To work on the tool with live reload, run `npm start` in one terminal and
`ELECTRON_START_URL=http://localhost:3000 npm run desktop:start` in another.

The page runs sandboxed, without Node.js. Models are opened and saved through the tool's own
Upload and Download controls, which use the system's file dialogs. Links to other sites open in
the system browser.
