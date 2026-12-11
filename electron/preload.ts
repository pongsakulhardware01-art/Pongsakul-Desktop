/** Safe bridge between the window and the desktop shell (window.pk). */
import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("pk", {
  ocrTesseract: (png: Uint8Array) => ipcRenderer.invoke("ocr:tesseract", png),
  ocrTyphoon: (dataUrl: string) => ipcRenderer.invoke("ocr:typhoon", dataUrl),
  getSecret: (name: string) => ipcRenderer.invoke("secret:get", name),
  setSecret: (name: string, value: string) => ipcRenderer.invoke("secret:set", name, value),
  appInfo: () => ipcRenderer.invoke("app:info"),
  saveTextFile: (name: string, content: string) => ipcRenderer.invoke("file:save", name, content),
  openTextFile: () => ipcRenderer.invoke("file:open"),
});
