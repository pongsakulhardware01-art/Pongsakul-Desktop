import { StrictMode, useMemo } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";
import { CatalogProvider } from "./data/CatalogContext";
import { FirestoreStore } from "./data/firestoreStore";
import { MemoryStore } from "./data/memoryStore";
import type { DataStore } from "./data/store";
import "./bridge";

/**
 * Desktop program → shared Firestore database.
 * Opened in a plain browser with ?demo → in-memory demo store (testing only).
 */
function Root() {
  const store = useMemo<DataStore>(() => {
    const demo = new URLSearchParams(location.search).has("demo");
    if (demo || (window as any).__PK_TEST_STORE__) return (window as any).__PK_TEST_STORE__ ?? new MemoryStore((window as any).__PK_LEGACY__ ?? null);
    const fs = new FirestoreStore("PC");
    window.pk?.appInfo().then((i) => fs.setDevice(i.device)).catch(() => undefined);
    return fs;
  }, []);
  return <CatalogProvider store={store}><App /></CatalogProvider>;
}

createRoot(document.getElementById("root")!).render(<StrictMode><Root /></StrictMode>);
