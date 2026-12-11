// npm run dev → Vite dev server + desktop window with live reload of the screens.
import { createServer } from "vite";
import { spawn } from "node:child_process";
import { execSync } from "node:child_process";
import electronPath from "electron";

const server = await createServer();
await server.listen();
const url = server.resolvedUrls.local[0];
execSync("node scripts/build-main.mjs", { stdio: "inherit" });
const child = spawn(electronPath, ["."], { stdio: "inherit", env: { ...process.env, VITE_DEV_SERVER_URL: url } });
child.on("close", () => { server.close(); process.exit(0); });
