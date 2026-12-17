const $ = id => document.getElementById(id);
let currentTab = null, history = [];

function esc(s) { const d = document.createElement("div"); d.textContent = s ?? ""; return d.innerHTML; }
function when(iso) { try { return new Date(iso).toLocaleString(); } catch { return iso; } }

function renderHistory() {
  $("count").textContent = history.length;
  const rows = history.slice(0, 5);
  $("historyList").innerHTML = rows.length ? rows.map(h =>
    `<div class="hist"><b>${esc(h.title)}</b><span class="meta">${esc(h.platform)} · ${esc(when(h.savedAt))}</span></div>`).join("")
    : `<div class="empty">Abhi kuch save nahi hua.</div>`;
}

function showDuplicate(url, title) {
  const box = $("dupBox");
  const { exact, similarTitle } = findDuplicate(history, url, title);
  box.classList.remove("hidden");
  if (exact) {
    box.className = "dup warn";
    box.innerHTML = `⚠️ <b>Ye pehle download ho chuka hai</b> — ${esc(when(exact.savedAt))}`;
  } else if (similarTitle) {
    box.className = "dup warn";
    box.innerHTML = `⚠️ <b>Isi title ki video history mein hai</b> — duplicate ho sakti hai.`;
  } else {
    box.className = "dup ok";
    box.textContent = "✅ History mein nahi hai — duplicate nahi lagta.";
  }
}

async function downloadMedia(media, btn) {
  const pageUrl = currentTab?.url || media.url;
  const dup = findDuplicate(history, pageUrl, currentTab?.title).exact;
  if (dup && !confirm(`Ye pehle ${when(dup.savedAt)} ko download ho chuka hai.\nPhir bhi download karna hai?`)) return;
  const filename = `SaveOnce/${safeFilename(currentTab?.title || media.label, extOf(media.url, media.kind))}`;
  btn.disabled = true; btn.textContent = "Downloading…";
  try {
    await chrome.downloads.download({ url: media.url, filename, saveAs: false, conflictAction: "uniquify" });
    history = await recordDownload({ url: media.url, pageUrl, title: currentTab?.title, kind: media.kind, filename });
    btn.textContent = "Saved ✓";
    renderHistory(); showDuplicate(pageUrl, currentTab?.title);
  } catch (e) {
    btn.disabled = false; btn.textContent = "Retry";
    alert("Download start nahi hua: " + e.message + "\nVideo play karke dobara try karo.");
  }
}

// Page ke andar chalta hai: direct video/photo files dhoondta hai.
function scanPage() {
  const out = [], seen = new Set();
  const add = (url, kind, label, thumb, w, h) => {
    if (!url || url.startsWith("blob:") || url.startsWith("data:") || seen.has(url)) return;
    seen.add(url); out.push({ url, kind, label, thumb: thumb || "", w: w || 0, h: h || 0 });
  };
  document.querySelectorAll("video").forEach(v => {
    add(v.currentSrc || v.src, "video", "Video", v.poster, v.videoWidth, v.videoHeight);
    v.querySelectorAll("source").forEach(s => add(s.src, "video", "Video", v.poster, v.videoWidth, v.videoHeight));
  });
  const ogVideo = document.querySelector('meta[property="og:video"],meta[property="og:video:url"],meta[property="og:video:secure_url"]');
  if (ogVideo) add(ogVideo.content, "video", "Video", "", 0, 0);
  if (!out.length) { // video na mile to hi photos dikhao, warna sirf video
    document.querySelectorAll("img").forEach(img => {
      const src = img.currentSrc || img.src;
      if (img.naturalWidth >= 400 && src && !src.startsWith("data:")) add(src, "image", "Photo", src, img.naturalWidth, img.naturalHeight);
    });
  }
  const blobOnly = [...document.querySelectorAll("video")].some(v => (v.currentSrc || "").startsWith("blob:"));
  return { items: out.slice(0, 8), blobOnly };
}

async function scan() {
  const btn = $("scanBtn");
  btn.disabled = true; btn.textContent = "Dhoond raha hoon…";
  try {
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: currentTab.id }, func: scanPage });
    const card = $("mediaCard"), list = $("mediaList");
    card.classList.remove("hidden");
    if (!result.items.length && currentTab.url.includes("tiktok.com")) {
      list.innerHTML = `<div class="empty">TikTok se asal video link nikal raha hai…</div>`;
      const resolved = await resolveTikTok(currentTab.url);
      const dup = findDuplicate(history, currentTab.url, resolved.title).exact;
      if (dup && !confirm(`Ye pehle ${when(dup.savedAt)} ko download ho chuka hai.\nPhir bhi download karna hai?`)) {
        list.innerHTML = `<div class="empty">Duplicate download rok diya gaya ✓</div>`;
        return;
      }
      const res = await fetch(resolved.url, { credentials: "include" });
      if (!res.ok) throw new Error("TikTok ne file nahi di (" + res.status + ")");
      const blob = await res.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = safeFilename(resolved.title, "mp4");
      a.click();
      history = await recordDownload({ url: resolved.url, pageUrl: currentTab.url, title: resolved.title, kind: "video", filename: a.download });
      list.innerHTML = `<div class="empty">✅ Download ho gaya (${resolved.height || ""}p) — history mein save.</div>`;
      renderHistory(); showDuplicate(currentTab.url, resolved.title);
      return;
    }
    if (!result.items.length) {
      list.innerHTML = `<div class="empty">${result.blobOnly
        ? "Is page ki video stream mein chal rahi hai, direct file nahi mili. Video ko us ke apne page par khol kar, play karke try karo."
        : "Is page par video nahi mili. Kisi video ko khol kar play karo, phir try karo."}</div>`;
      return;
    }
    // Ek hi video mili to seedha download shuru kar do.
    if (result.items.length === 1 && result.items[0].kind === "video") {
      list.innerHTML = "";
      const b = document.createElement("button"); b.className = "primary"; b.textContent = "Download";
      list.appendChild(b);
      downloadMedia(result.items[0], b);
      return;
    }
    list.innerHTML = "";
    result.items.forEach(m => {
      const row = document.createElement("div"); row.className = "media";
      const quality = m.h ? `${m.w}×${m.h}${m.h >= 720 ? " HD" : ""}` : "";
      row.innerHTML = `${m.thumb ? `<img src="${esc(m.thumb)}" alt="">` : `<img alt="">`}
        <div class="grow"><div class="name">${esc(m.label)}</div>
        <span class="badge">${esc(m.kind)}</span> ${quality ? `<span class="badge">${esc(quality)}</span>` : ""}</div>`;
      const b = document.createElement("button"); b.textContent = "Download";
      b.onclick = () => downloadMedia(m, b);
      row.appendChild(b); list.appendChild(row);
    });
  } catch (e) {
    alert("Is page ko scan nahi kar saka.\n" + e.message);
  } finally { btn.disabled = false; btn.textContent = "⬇ Is page ki video download karo"; }
}



// --- Auto-update button ---
let latestRelease = null;
async function initUpdater() {
  const cur = chrome.runtime.getManifest().version;
  $("versionLabel").textContent = "v" + cur;
  const btn = $("updateBtn"), status = $("updateStatus");
  btn.onclick = async () => {
    btn.disabled = true;
    try {
      if (!latestRelease) {
        status.textContent = "GitHub check ho raha hai…";
        latestRelease = await fetchLatestRelease();
        if (isNewerVer(latestRelease.version, cur)) {
          status.innerHTML = `🆕 <b>${esc(latestRelease.version)} aa gaya hai!</b> Update dabao — pehli dafa apna SaveOnce folder select karna hoga, phir sab khud hoga.`;
          btn.textContent = `⬇ ${latestRelease.version} par update karo`;
        } else {
          status.textContent = `✅ Tum latest version (v${cur}) par ho.`;
          latestRelease = null;
        }
      } else {
        await performAutoUpdate(latestRelease, msg => { status.textContent = msg; });
      }
    } catch (e) {
      status.textContent = "⚠️ " + e.message;
      latestRelease = null;
      btn.textContent = "🔄 Update check karo";
    } finally { btn.disabled = false; }
  };
  // Popup khulte hi khamoshi se check — naya version ho to button tayyar mile.
  try {
    const rel = await fetchLatestRelease();
    if (isNewerVer(rel.version, cur)) {
      latestRelease = rel;
      status.innerHTML = `🆕 <b>${esc(rel.version)} aa gaya hai!</b> Update dabao, baqi sab khud hoga.`;
      btn.textContent = `⬇ ${rel.version} par update karo`;
    }
  } catch { /* offline: button se dobara check ho jayega */ }
}

$("scanBtn").onclick = scan;
$("historyBtn").onclick = () => chrome.tabs.create({ url: chrome.runtime.getURL("history.html") });

(async () => {
  initUpdater();
  history = await getHistory();
  [currentTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  $("pageTitle").textContent = currentTab?.title || "No page";
  if (currentTab?.url && /^https?:/.test(currentTab.url)) {
    const { platform, id } = mediaKey(currentTab.url);
    $("pageMeta").textContent = `${platform}${id ? " · ID " + id : ""}`;
    showDuplicate(currentTab.url, currentTab.title);
  } else {
    $("pageMeta").textContent = "Kisi video page par ja kar extension kholo.";
    $("scanBtn").disabled = true;
  }
  renderHistory();
})();
