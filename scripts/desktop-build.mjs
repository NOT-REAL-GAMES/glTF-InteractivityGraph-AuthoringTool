// Builds the web bundle for the desktop shell (see desktop/). The shell serves the bundle from
// its own origin, so asset URLs have to be relative rather than rooted at the `homepage` path.
import { spawnSync } from "node:child_process";

const result = spawnSync("npm", ["run", "build"], {
    stdio: "inherit",
    shell: true,
    env: { ...process.env, PUBLIC_URL: "." },
});
process.exit(result.status ?? 1);
