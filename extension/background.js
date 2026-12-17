importScripts("core.js");
// SaveOnce background worker.
// - Badge: history count, or "NEW" when a GitHub update is available.
// - Update check: GitHub Releases every 6 hours. History is NEVER touched
//   by updates; a backup JSON is saved to Downloads/SaveOnce on every update.
const RELEASE_API = "https://api.github.com/repos/hamid348/saveonce-extension/releases/latest";

function parseVersion(v) { return String(v).replace(/^v/, "").split(".").map(n => parseInt(n, 10) || 0); }
function isNewer(latest, current) {
  const a = parseVersion(latest), b = parseVersion(current);
  for (let i = 0; i < 3; i++) { if (a[i] !== b[i]) return a[i] > b[i]; }
  return false;
}

async function refreshBadge() {
  const { history = [], updateInfo } = await chrome.storage.local.get(["history", "updateInfo"]);
  const hasUpdate = updateInfo && isNewer(updateInfo.version, chrome.runtime.getManifest().version);
  await chrome.action.setBadgeBackgroundColor({ color: hasUpdate ? "#dc2626" : "#0f766e" });
  await chrome.action.setBadgeText({ text: hasUpdate ? "NEW" : (history.length ? String(Math.min(history.length, 999)) : "") });
}

async function checkForUpdate() {
  try {
    const res = await fetch(RELEASE_API, { headers: { Accept: "application/vnd.github+json" } });
    if (!res.ok) return;
    const rel = await res.json();
    const zip = (rel.assets || []).find(a => a.name.endsWith(".zip"));
    await chrome.storage.local.set({
      updateInfo: { version: rel.tag_name, zipUrl: zip?.browser_download_url || rel.html_url, checkedAt: Date.now() }
    });
  } catch { /* offline: try again next alarm */ }
  refreshBadge();
}

async function backupHistory(reason) {
  const { history = [] } = await chrome.storage.local.get("history");
  if (!history.length) return;
  const stamp = new Date().toISOString().slice(0, 10);
  const url = "data:application/json;charset=utf-8," + encodeURIComponent(JSON.stringify(history, null, 2));
  try {
    await chrome.downloads.download({ url, filename: `SaveOnce/history-backup-${reason}-${stamp}.json`, saveAs: false, conflictAction: "uniquify" });
  } catch { /* backup is best-effort; history itself stays in storage */ }
}

chrome.runtime.onInstalled.addListener(async details => {
  if (details.reason === "update") await backupHistory("before-update");
  await chrome.storage.local.set({ schemaVersion: 1 });
  chrome.alarms.create("update-check", { periodInMinutes: 360 });
  chrome.alarms.create("weekly-backup", { periodInMinutes: 60 * 24 * 7 });
  checkForUpdate();
  refreshBadge();
});
chrome.runtime.onStartup.addListener(() => { checkForUpdate(); refreshBadge(); });
chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === "update-check") checkForUpdate();
  if (alarm.name === "weekly-backup") backupHistory("weekly");
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && (changes.history || changes.updateInfo)) refreshBadge();
});

// In-page download button (content.js) yahan message bhejta hai.
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type !== "saveonce-download") return;
  (async () => {
    try {
      const history = await getHistory();
      const dup = findDuplicate(history, msg.pageUrl, msg.title).exact;
      if (dup && !msg.force) return sendResponse({ duplicate: true, savedAt: dup.savedAt, title: dup.title });
      const filename = `SaveOnce/${safeFilename(msg.title, extOf(msg.url, msg.kind))}`;
      await chrome.downloads.download({ url: msg.url, filename, saveAs: false, conflictAction: "uniquify" });
      await recordDownload({ url: msg.url, pageUrl: msg.pageUrl, title: msg.title, kind: msg.kind, filename });
      sendResponse({ ok: true });
    } catch (e) { sendResponse({ ok: false, error: e.message }); }
  })();
  return true; // async response
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === "saveonce-check") {
    getHistory().then(history => {
      const dup = findDuplicate(history, msg.pageUrl, msg.title).exact;
      sendResponse(dup ? { duplicate: true, savedAt: dup.savedAt } : { duplicate: false });
    });
    return true;
  }
  if (msg?.type === "saveonce-record") {
    recordDownload(msg.entry).then(() => sendResponse({ ok: true }));
    return true;
  }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === "saveonce-open-download") {
    const url = msg.pageUrl.split("#")[0] + "#saveonce-download";
    chrome.tabs.create({ url, active: false }).then(tab => {
      sendResponse({ ok: true, tabId: tab.id });
      setTimeout(() => chrome.tabs.remove(tab.id).catch(() => {}), 90000);
    });
    return true;
  }
  if (msg?.type === "saveonce-close-tab" && sender.tab?.id) {
    setTimeout(() => chrome.tabs.remove(sender.tab.id).catch(() => {}), 1500);
  }
});

// Player jo asal video file mangta hai, woh URL yaad rakho (har tab ke liye).
// TikTok ka data na mile to yehi URL download ke kaam aata hai.
const capturedVideoUrls = new Map();
chrome.webRequest.onBeforeRequest.addListener(
  details => {
    if (details.tabId < 0) return;
    if (!/mime_type=video_mp4|\.mp4(\?|$)/.test(details.url)) return;
    const list = capturedVideoUrls.get(details.tabId) || [];
    if (!list.includes(details.url)) list.push(details.url);
    capturedVideoUrls.set(details.tabId, list.slice(-8));
  },
  { urls: ["*://*.tiktokcdn.com/*", "*://*.tiktok.com/video/*", "*://*.tiktokcdn-us.com/*", "*://*.tiktokcdn-eu.com/*"] }
);
chrome.tabs.onRemoved.addListener(tabId => capturedVideoUrls.delete(tabId));
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === "saveonce-captured-url") {
    const list = capturedVideoUrls.get(sender.tab?.id) || [];
    sendResponse({ url: list[list.length - 1] || "" });
  }
});
