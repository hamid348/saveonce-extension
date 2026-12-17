// Shared duplicate-guard logic for SaveOnce.
const TRACKING_PARAMS = /^(utm_|fbclid$|gclid$|igsh|igshid$|si$|feature$|ref$|_r$|_t$|share_|mibextid$)/i;

function platformOf(host) {
  host = host.replace(/^www\.|^m\.|^vm\.|^vt\./, "");
  if (/(^|\.)youtube\.com$|(^|\.)youtu\.be$/.test(host)) return "YouTube";
  if (/(^|\.)tiktok\.com$/.test(host)) return "TikTok";
  if (/(^|\.)instagram\.com$/.test(host)) return "Instagram";
  if (/(^|\.)facebook\.com$|(^|\.)fb\.watch$/.test(host)) return "Facebook";
  return "Web";
}

// Canonical key: same video via different share links = same key.
function mediaKey(rawUrl) {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.toLowerCase();
    const platform = platformOf(host);
    const path = u.pathname.replace(/\/+$/, "");
    let id = "";
    if (platform === "YouTube") {
      id = u.searchParams.get("v") || (path.match(/\/(?:shorts|live|embed)\/([\w-]{6,})/) || [])[1] ||
           (host.includes("youtu.be") ? path.slice(1) : "");
    } else if (platform === "TikTok") {
      id = (path.match(/\/video\/(\d+)/) || [])[1] || "";
    } else if (platform === "Instagram") {
      id = (path.match(/\/(?:reel|reels|p|tv)\/([\w-]+)/) || [])[1] || "";
    } else if (platform === "Facebook") {
      id = (path.match(/\/(?:reel|videos?|watch)\/(\d+)/) || [])[1] ||
           u.searchParams.get("v") || u.searchParams.get("video_id") ||
           (host.includes("fb.watch") ? path.slice(1) : "");
    }
    if (id) return { platform, id, key: `${platform.toLowerCase()}:${id}` };
    const clean = new URL(u.origin + path);
    for (const [k, v] of u.searchParams) if (!TRACKING_PARAMS.test(k)) clean.searchParams.set(k, v);
    return { platform, id: "", key: `url:${clean.toString()}` };
  } catch { return { platform: "Web", id: "", key: `url:${String(rawUrl).trim()}` }; }
}

function normalizeTitle(t) {
  return String(t || "").toLowerCase().replace(/[^a-z0-9\u0600-\u06ff ]+/g, " ").replace(/\s+/g, " ").trim();
}

async function getHistory() {
  const { history = [] } = await chrome.storage.local.get("history");
  return history;
}
async function saveHistory(history) {
  await chrome.storage.local.set({ history: history.slice(0, 5000) });
}
// Returns {exact, similarTitle} matches already in history.
function findDuplicate(history, url, title) {
  const { key } = mediaKey(url);
  const exact = history.find(h => h.key === key) || null;
  const nt = normalizeTitle(title);
  const similarTitle = (!exact && nt.length >= 18)
    ? history.find(h => normalizeTitle(h.title) === nt) || null : null;
  return { exact, similarTitle, key };
}
async function recordDownload({ url, pageUrl, title, platform, kind, filename }) {
  const history = await getHistory();
  const { key, platform: p } = mediaKey(pageUrl || url);
  history.unshift({
    key, url: pageUrl || url, mediaUrl: url, title: title || "Untitled",
    platform: platform || p, kind: kind || "video", filename: filename || "",
    savedAt: new Date().toISOString()
  });
  await saveHistory(history);
  return history;
}
function safeFilename(name, fallbackExt) {
  const clean = String(name || "saveonce-media").replace(/[\\/:*?"<>|]+/g, " ")
    .replace(/\s+/g, " ").trim().slice(0, 90) || "saveonce-media";
  return /\.[a-z0-9]{2,5}$/i.test(clean) ? clean : `${clean}.${fallbackExt}`;
}
function extOf(url, kind) {
  try {
    const m = new URL(url).pathname.match(/\.([a-z0-9]{2,5})$/i);
    if (m) return m[1].toLowerCase();
  } catch {}
  return kind === "image" ? "jpg" : "mp4";
}
