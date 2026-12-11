/**
 * Desktop shell (Electron main process).
 * - Serves the built screens from app://pongsakul/ (a proper origin, so the
 *   Firestore offline cache in IndexedDB works)
 * - OCR (Tesseract offline / Typhoon online) runs here, called from the window via IPC
 * - Secrets (Typhoon API key) are encrypted with the Windows user account (safeStorage)
 */
import { app, BrowserWindow, ipcMain, protocol, net, dialog, safeStorage, shell, Menu } from "electron";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import { pathToFileURL } from "node:url";
import { ocrWithTesseract, warmUpTesseract } from "./ocr/tesseract";
import { ocrWithTyphoon } from "./ocr/typhoon";

const isDev = !app.isPackaged && !!process.env.VITE_DEV_SERVER_URL;
const RENDERER_DIR = path.join(__dirname, "../renderer");

protocol.registerSchemesAsPrivileged([
  { scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

if (!app.requestSingleInstanceLock()) app.quit();

let win: BrowserWindow | null = null;

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    title: "Pongsakul — คำนวณราคาคอนกรีตสำเร็จรูป",
    backgroundColor: "#f7f7f7",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  win.once("ready-to-show", () => win?.maximize());
  // Open external links in the normal browser
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  if (isDev) win.loadURL(process.env.VITE_DEV_SERVER_URL!);
  else win.loadURL("app://pongsakul/index.html");
}

app.on("second-instance", () => {
  if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
});

const CSP = [
  "default-src 'self' app:",
  "script-src 'self' app:",
  "style-src 'self' 'unsafe-inline' app:",
  "img-src 'self' app: data: blob:",
  "font-src 'self' app: data:",
  "connect-src 'self' app: https://*.googleapis.com https://*.firebaseio.com wss://*.firebaseio.com https://*.google.com",
].join("; ");

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  protocol.handle("app", async (req) => {
    const { pathname } = new URL(req.url);
    const rel = decodeURIComponent(pathname).replace(/^\/+/, "") || "index.html";
    const file = path.normalize(path.join(RENDERER_DIR, rel));
    if (!file.startsWith(RENDERER_DIR)) return new Response("forbidden", { status: 403 });
    const target = fs.existsSync(file) && fs.statSync(file).isFile() ? file : path.join(RENDERER_DIR, "index.html");
    const res = await net.fetch(pathToFileURL(target).toString());
    const headers = new Headers(res.headers);
    if (target.endsWith(".html")) headers.set("Content-Security-Policy", CSP);
    return new Response(res.body, { status: res.status, headers });
  });
  createWindow();
  setTimeout(warmUpTesseract, 1500);
});

app.on("window-all-closed", () => app.quit());

// ---------------------------------------------------------------------------
// Secrets (per computer, encrypted)
// ---------------------------------------------------------------------------
const secretsFile = () => path.join(app.getPath("userData"), "secrets.json");
function readSecrets(): Record<string, string> {
  try { return JSON.parse(fs.readFileSync(secretsFile(), "utf8")); } catch { return {}; }
}
function getSecret(name: string): string {
  const v = readSecrets()[name];
  if (!v) return "";
  try {
    return safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(Buffer.from(v, "base64")) : Buffer.from(v, "base64").toString("utf8");
  } catch { return ""; }
}
function setSecret(name: string, value: string) {
  const all = readSecrets();
  if (!value) delete all[name];
  else all[name] = (safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(value) : Buffer.from(value, "utf8")).toString("base64");
  fs.writeFileSync(secretsFile(), JSON.stringify(all, null, 2));
}

// ---------------------------------------------------------------------------
// IPC
// ---------------------------------------------------------------------------
ipcMain.handle("ocr:tesseract", (_e, png: Uint8Array) => ocrWithTesseract(png));
ipcMain.handle("ocr:typhoon", (_e, dataUrl: string) => ocrWithTyphoon(dataUrl, getSecret("typhoonApiKey")));
ipcMain.handle("secret:get", (_e, name: string) => (name === "typhoonApiKey" ? (getSecret(name) ? "••••••••" + getSecret(name).slice(-4) : "") : ""));
ipcMain.handle("secret:set", (_e, name: string, value: string) => setSecret(name, String(value || "").trim()));
ipcMain.handle("app:info", () => ({ version: app.getVersion(), device: os.hostname(), userData: app.getPath("userData"), platform: process.platform }));
ipcMain.handle("file:save", async (_e, suggestedName: string, content: string) => {
  const r = await dialog.showSaveDialog(win!, { defaultPath: suggestedName, filters: [{ name: "JSON / Text", extensions: ["json", "txt", "csv"] }] });
  if (r.canceled || !r.filePath) return null;
  fs.writeFileSync(r.filePath, content, "utf8");
  return r.filePath;
});
ipcMain.handle("file:open", async () => {
  const r = await dialog.showOpenDialog(win!, { properties: ["openFile"], filters: [{ name: "JSON", extensions: ["json"] }] });
  if (r.canceled || !r.filePaths[0]) return null;
  return { name: path.basename(r.filePaths[0]), content: fs.readFileSync(r.filePaths[0], "utf8") };
});
