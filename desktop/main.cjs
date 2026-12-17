// Desktop shell for the authoring tool. It is deliberately thin: the tool itself stays an ordinary
// web bundle (../build), so that another host, such as a game editor with a web view, can show
// the same bundle without any of this code. The shell only provides a window, serves the bundle
// from disk and keeps the page away from Node.js.
const { app, BrowserWindow, Menu, net, protocol, shell } = require("electron");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const APP_SCHEME = "app";
const APP_ORIGIN = `${APP_SCHEME}://tool`;
// `ELECTRON_START_URL=http://localhost:3000 npm start` shows the dev server instead of the bundle
const START_URL = process.env.ELECTRON_START_URL || `${APP_ORIGIN}/index.html`;

const bundleRoot = () => (app.isPackaged
    ? path.join(process.resourcesPath, "app")
    : path.resolve(__dirname, "..", "build"));

// A real origin (instead of file://) lets fetch, module scripts and relative URLs behave as they
// do on a web server. Must be registered before the app is ready.
protocol.registerSchemesAsPrivileged([
    { scheme: APP_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);

/** Maps an app:// URL to a file inside the bundle, or to null when it would leave the bundle. */
const resolveBundleFile = (root, requestUrl) => {
    const { pathname } = new URL(requestUrl);
    let relative;
    try {
        relative = decodeURIComponent(pathname);
    } catch {
        return null;
    }
    // paths without a file extension are views of the single page application
    if (relative === "/" || path.extname(relative) === "") { relative = "/index.html"; }
    const file = path.resolve(root, `.${path.posix.normalize(relative)}`);
    return file === root || file.startsWith(root + path.sep) ? file : null;
};

const isAppUrl = (url) => url.startsWith(`${APP_ORIGIN}/`) || (process.env.ELECTRON_START_URL !== undefined && url.startsWith(process.env.ELECTRON_START_URL));
const isWebUrl = (url) => /^https?:\/\//i.test(url);

const createWindow = () => {
    const window = new BrowserWindow({
        width: 1600,
        height: 1000,
        minWidth: 900,
        minHeight: 600,
        title: "glTF Interactivity Authoring",
        backgroundColor: "#f4f6f8",
        webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
        },
    });
    // links to the specification and other sites open in the system browser, never in the shell
    window.webContents.setWindowOpenHandler(({ url }) => {
        if (isWebUrl(url)) { shell.openExternal(url); }
        return { action: "deny" };
    });
    window.webContents.on("will-navigate", (event, url) => {
        if (isAppUrl(url)) { return; }
        event.preventDefault();
        if (isWebUrl(url)) { shell.openExternal(url); }
    });
    window.loadURL(START_URL);
    return window;
};

const buildMenu = () => Menu.buildFromTemplate([
    ...(process.platform === "darwin" ? [{ role: "appMenu" }] : []),
    { role: "fileMenu" },
    { role: "editMenu" },
    {
        label: "View",
        submenu: [
            { role: "reload" },
            { role: "toggleDevTools" },
            { type: "separator" },
            { role: "resetZoom" },
            { role: "zoomIn" },
            { role: "zoomOut" },
            { type: "separator" },
            { role: "togglefullscreen" },
        ],
    },
    { role: "windowMenu" },
]);

app.whenReady().then(() => {
    const root = bundleRoot();
    protocol.handle(APP_SCHEME, (request) => {
        const file = resolveBundleFile(root, request.url);
        if (file === null) { return new Response("Not found", { status: 404 }); }
        return net.fetch(pathToFileURL(file).toString()).catch(() => new Response("Not found", { status: 404 }));
    });
    Menu.setApplicationMenu(buildMenu());
    createWindow();
    app.on("activate", () => {
        if (BrowserWindow.getAllWindows().length === 0) { createWindow(); }
    });
});

app.on("window-all-closed", () => {
    if (process.platform !== "darwin") { app.quit(); }
});
