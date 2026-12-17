// SaveOnce auto-updater (GitHub route).
// Chrome extension apni files khud nahi badal sakti, is liye pehli dafa user
// apna SaveOnce folder select karta hai (permission ek dafa). Phir "Update"
// button GitHub se naya ZIP la kar usi folder mein files likh deta hai aur
// extension reload ho jati hai. History storage mein hai — kabhi nahi urti.
const RELEASE_API = "https://api.github.com/repos/hamid348/saveonce-extension/releases/latest";

function parseVer(v) { return String(v).replace(/^v/, "").split(".").map(n => parseInt(n, 10) || 0); }
function isNewerVer(latest, current) {
  const a = parseVer(latest), b = parseVer(current);
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}

async function fetchLatestRelease() {
  const res = await fetch(RELEASE_API, { headers: { Accept: "application/vnd.github+json" } });
  if (!res.ok) throw new Error("GitHub check fail (" + res.status + ")");
  const rel = await res.json();
  const zip = (rel.assets || []).find(a => a.name.includes("INSTALL")) || (rel.assets || []).find(a => a.name.endsWith(".zip"));
  return { version: rel.tag_name, zipUrl: zip?.browser_download_url, pageUrl: rel.html_url };
}

// --- Folder handle IndexedDB mein yaad rakho (ek dafa select, phir hamesha) ---
function idb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("saveonce", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("handles");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function saveFolderHandle(handle) {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("handles", "readwrite");
    tx.objectStore("handles").put(handle, "extensionFolder");
    tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
  });
}
async function loadFolderHandle() {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const req = db.transaction("handles").objectStore("handles").get("extensionFolder");
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

async function pickExtensionFolder() {
  const handle = await showDirectoryPicker({ mode: "readwrite" });
  // Verify: yehi SaveOnce folder hai?
  try {
    const fh = await handle.getFileHandle("manifest.json");
    const manifest = JSON.parse(await (await fh.getFile()).text());
    if (!String(manifest.name).includes("SaveOnce")) throw new Error("wrong");
  } catch {
    throw new Error("Ye SaveOnce wala folder nahi hai — woh folder select karo jis mein manifest.json hai.");
  }
  await saveFolderHandle(handle);
  return handle;
}

async function ensureFolderPermission() {
  let handle = await loadFolderHandle();
  if (handle) {
    const opts = { mode: "readwrite" };
    if ((await handle.queryPermission(opts)) === "granted") return handle;
    if ((await handle.requestPermission(opts)) === "granted") return handle;
  }
  return pickExtensionFolder();
}

// --- Minimal ZIP reader (store + deflate) ---
async function unzipEntries(arrayBuffer) {
  const view = new DataView(arrayBuffer);
  const bytes = new Uint8Array(arrayBuffer);
  // End of central directory dhoondo
  let eocd = -1;
  for (let i = bytes.length - 22; i >= 0; i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("ZIP file sahi nahi hai");
  const count = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  const entries = [];
  const decoder = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (view.getUint32(offset, true) !== 0x02014b50) throw new Error("ZIP kharab hai");
    const method = view.getUint16(offset + 10, true);
    const compSize = view.getUint32(offset + 20, true);
    const nameLen = view.getUint16(offset + 28, true);
    const extraLen = view.getUint16(offset + 30, true);
    const commentLen = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLen));
    // Local header se data ki jagah
    const lNameLen = view.getUint16(localOffset + 26, true);
    const lExtraLen = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    const comp = bytes.subarray(dataStart, dataStart + compSize);
    entries.push({ name, method, comp });
    offset += 46 + nameLen + extraLen + commentLen;
  }
  const files = [];
  for (const e of entries) {
    if (e.name.endsWith("/")) continue;
    let data;
    if (e.method === 0) data = e.comp;
    else if (e.method === 8) {
      const stream = new Blob([e.comp]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      data = new Uint8Array(await new Response(stream).arrayBuffer());
    } else throw new Error("ZIP format support nahi: " + e.name);
    files.push({ name: e.name, data });
  }
  return files;
}

async function writeFilesToFolder(dirHandle, files, onProgress) {
  for (let i = 0; i < files.length; i++) {
    const parts = files[i].name.split("/").filter(Boolean);
    let dir = dirHandle;
    for (const part of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(part, { create: true });
    const fh = await dir.getFileHandle(parts[parts.length - 1], { create: true });
    const writable = await fh.createWritable();
    await writable.write(files[i].data);
    await writable.close();
    onProgress?.(i + 1, files.length, files[i].name);
  }
}

// Poora update: GitHub ZIP -> folder mein likho -> reload. History mehfooz.
async function performAutoUpdate(release, onStatus) {
  onStatus("Folder ki permission check ho rahi hai…");
  const folder = await ensureFolderPermission();
  onStatus(`GitHub se ${release.version} download ho raha hai…`);
  const res = await fetch(release.zipUrl);
  if (!res.ok) throw new Error("Download fail (" + res.status + ")");
  const files = await unzipEntries(await res.arrayBuffer());
  const manifestFile = files.find(f => f.name === "manifest.json");
  if (!manifestFile) throw new Error("ZIP mein manifest.json nahi — update rok diya");
  const newManifest = JSON.parse(new TextDecoder().decode(manifestFile.data));
  if (!String(newManifest.name).includes("SaveOnce")) throw new Error("Ye SaveOnce ka ZIP nahi — update rok diya");
  onStatus("Files update ho rahi hain…");
  await writeFilesToFolder(folder, files, (done, total) => onStatus(`Files update ho rahi hain… ${done}/${total}`));
  onStatus(`✅ ${release.version} lag gaya — extension reload ho rahi hai, history mehfooz hai`);
  setTimeout(() => chrome.runtime.reload(), 1200);
}
