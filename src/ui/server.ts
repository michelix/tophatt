// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Läuft die Seite über den lokalen Server aus TopHatt.bat (server.mjs), kommt der HO-Datenordner
// von dort statt über die File System Access API. Der Server meldet neue Daten über /api/events.
// Die Seite als Datei (dist/tophatt.html) funktioniert weiter wie bisher.

import type { DirHandle } from "./folder";

interface Entry {
  name: string;
  lastModified: number;
}

export interface ServerInfo {
  app: string;
  folder: string;
  sync: boolean;
}

/** Fragt den Server nach sich selbst; null, wenn die Seite nicht von TopHatt.bat kommt. */
export async function serverInfo(): Promise<ServerInfo | null> {
  if (!/^https?:$/.test(location.protocol)) return null;
  try {
    const r = await fetch("/api/info", { cache: "no-store" });
    if (!r.ok) return null;
    const info = (await r.json()) as ServerInfo;
    return info.app === "tophatt" ? info : null;
  } catch {
    return null;
  }
}

const fileUrl = (name: string) => `/api/files/${encodeURIComponent(name)}`;

function fileHandle(e: Entry) {
  return {
    kind: "file" as const,
    name: e.name,
    async getFile(): Promise<File> {
      const r = await fetch(fileUrl(e.name), { cache: "no-store" });
      if (!r.ok) throw new DOMException(`${e.name} nicht gefunden`, "NotFoundError");
      return new File([await r.blob()], e.name, { lastModified: e.lastModified });
    },
    async createWritable() {
      let body: BlobPart = "";
      return {
        async write(data: BlobPart) {
          body = data;
        },
        async close() {
          const r = await fetch(fileUrl(e.name), { method: "PUT", body });
          if (!r.ok) throw new Error(await r.text());
        },
      };
    },
  };
}

/** Datenordner des Servers in der Form, die folder.ts und der Verlauf erwarten. */
export function serverFolder(name: string): DirHandle {
  const list = async (): Promise<Entry[]> => {
    const r = await fetch("/api/files", { cache: "no-store" });
    if (!r.ok) throw new Error("Datenordner über TopHatt.bat nicht lesbar.");
    return (await r.json()) as Entry[];
  };
  const h = {
    kind: "directory",
    name,
    async *values() {
      for (const e of await list()) yield fileHandle(e);
    },
    async getFileHandle(file: string, o?: { create?: boolean }) {
      const e = (await list()).find((x) => x.name === file);
      if (e) return fileHandle(e);
      if (o?.create) return fileHandle({ name: file, lastModified: Date.now() });
      throw new DOMException(`${file} nicht gefunden`, "NotFoundError");
    },
    async queryPermission() {
      return "granted" as PermissionState;
    },
    async requestPermission() {
      return "granted" as PermissionState;
    },
  };
  return h as unknown as DirHandle;
}

/**
 * Ruft onChange, sobald der Server neue Daten meldet. Der Browser verbindet sich selbst neu.
 * onStatus meldet, ob die Verbindung zu TopHatt.bat steht (z. B. Fenster geschlossen).
 */
export function watchServer(onChange: () => void, onStatus?: (online: boolean) => void) {
  const es = new EventSource("/api/events");
  es.addEventListener("change", onChange);
  if (onStatus) {
    es.addEventListener("open", () => onStatus(true));
    es.addEventListener("error", () => onStatus(false));
  }
  return es;
}
