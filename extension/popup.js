const $ = id => document.getElementById(id);
let currentTab = null, history = [];

function esc(s) { const d = document.createElement("div"); d.textContent = s ?? ""; return d.innerHTML; }
function when(iso) { try { return new Date(iso).toLocaleString(); } catch { return iso; } }

function renderHistory() {
  $("count").textContent = history.length;
  const q = $("searchInput").value.trim().toLowerCase();
  const rows = history.filter(h => !q || `${h.title} ${h.platform} ${h.url}`.toLowerCase().includes(q)).slice(0, 8);
  $("historyList").innerHTML = rows.length ? rows.map(h =>
    `<div class="hist"><b>${esc(h.title)}</b><span class="meta">${esc(h.platform)} · ${esc(h.kind)} · ${esc(when(h.savedAt))}</span></div>`).join("")
    : `<div class="empty">Abhi kuch save nahi hua.</div>`;
}

function showDuplicate(url, title, box) {
  const { exact, similarTitle } = findDuplicate(history, url, title);
  if (exact) {
    box.className = "dup warn";
    box.innerHTML = `⚠️ <b>Ye pehle download ho chuka hai</b> — ${esc(when(exact.savedAt))}<br>${esc(exact.title)}`;
    return exact;
  }
  if (similarTitle) {
    box.className = "dup warn";
    box.innerHTML = `⚠️ <b>Isi title ki video history mein hai</b> (${esc(when(similarTitle.savedAt))}) — duplicate ho sakti hai, pehle check kar lo.`;
    return similarTitle;
  }
  box.className = "dup ok";
  box.textContent = "✅ History mein nahi hai — duplicate nahi lagta.";
  return null;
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
    renderHistory();
    showDuplicate(pageUrl, currentTab?.title, $("dupBox"));
  } catch (e) {
    btn.disabled = false; btn.textContent = "Retry";
    alert("Download start nahi hua: " + e.message + "\nVideo play karke dobara Scan karo — kuch links thodi dair mein expire ho jate hain.");
  }
}

// Runs inside the page: collect direct video/image files the page itself loaded.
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
  if (ogVideo) add(ogVideo.content, "video", "Video (page link)", "", 0, 0);
  document.querySelectorAll("img").forEach(img => {
    const src = img.currentSrc || img.src;
    if (img.naturalWidth >= 400 && src && !src.startsWith("data:")) add(src, "image", "Photo", src, img.naturalWidth, img.naturalHeight);
  });
  const ogImage = document.querySelector('meta[property="og:image"]');
  if (ogImage) add(ogImage.content, "image", "Cover photo", ogImage.content, 0, 0);
  const blobOnly = [...document.querySelectorAll("video")].some(v => (v.currentSrc || "").startsWith("blob:"));
  return { items: out.slice(0, 12), blobOnly, title: document.title };
}

async function scan() {
  const btn = $("scanBtn");
  btn.disabled = true; btn.textContent = "Scanning…";
  try {
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: currentTab.id }, func: scanPage });
    const card = $("mediaCard"), list = $("mediaList");
    card.classList.remove("hidden");
    if (!result.items.length) {
      list.innerHTML = `<div class="empty">${result.blobOnly
        ? "Is page ki video stream (blob/DASH) mein chal rahi hai — direct file page mein nahi mili. Ye khaas taur par YouTube/Facebook HD par hota hai, jahan audio+video alag streams hoti hain. Is ke liye SaveOnce ka desktop companion (Phase 2) lagega; duplicate-check aur history yahin se kaam karegi."
        : "Is page par direct media nahi mila. Video play karke, ya video wale page par ja kar dobara Scan karo."}</div>`;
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
    alert("Is page ko scan nahi kar saka. Chrome ki apni pages (chrome://) aur kuch protected pages scan nahi hotay.\n" + e.message);
  } finally { btn.disabled = false; btn.textContent = "Scan this page for media"; }
}

async function checkLink() {
  const url = $("urlInput").value.trim(), box = $("checkResult");
  if (!url) { box.textContent = "Pehle link paste karo."; return; }
  let parsed; try { parsed = new URL(url); } catch { box.textContent = "Ye sahi link nahi lagta."; return; }
  const { platform, key } = mediaKey(url);
  const dup = history.find(h => h.key === key);
  const isDirectFile = /\.(mp4|webm|mov|m4v|jpg|jpeg|png|webp)(\?|$)/i.test(parsed.pathname + parsed.search);
  box.innerHTML = dup
    ? `⚠️ <b>Duplicate hai</b> — ${esc(platform)} ki ye item ${esc(when(dup.savedAt))} ko save ho chuki hai: ${esc(dup.title)}`
    : `✅ ${esc(platform)} — history mein nahi hai.${isDirectFile ? " Direct file hai, download kar sakte ho." : " Page link hai: woh page khol kar Scan karo."}`;
  if (isDirectFile && !dup) {
    const b = document.createElement("button"); b.textContent = "Download file"; b.className = "primary";
    b.onclick = () => { currentTab = { url, title: decodeURIComponent(parsed.pathname.split("/").pop() || "media") };
      downloadMedia({ url, kind: /\.(jpg|jpeg|png|webp)/i.test(parsed.pathname) ? "image" : "video" }, b); };
    box.appendChild(document.createElement("br")); box.appendChild(b);
  }
}

$("scanBtn").onclick = scan;
$("checkBtn").onclick = checkLink;
$("searchInput").oninput = renderHistory;
$("historyBtn").onclick = () => chrome.tabs.create({ url: chrome.runtime.getURL("history.html") });
$("exportBtn").onclick = async () => {
  const blob = new Blob([JSON.stringify(history, null, 2)], { type: "application/json" });
  await chrome.downloads.download({ url: URL.createObjectURL(blob), filename: "SaveOnce/saveonce-history.json", saveAs: true });
};
$("importInput").onchange = async e => {
  const file = e.target.files[0]; if (!file) return;
  try {
    const incoming = JSON.parse(await file.text());
    if (!Array.isArray(incoming)) throw new Error("format");
    const keys = new Set(history.map(h => h.key));
    const added = incoming.filter(h => h && h.key && !keys.has(h.key));
    history = [...added, ...history];
    await saveHistory(history); renderHistory();
    alert(`${added.length} items history mein add ho gaye. Team ki history is tarah merge ho sakti hai.`);
  } catch { alert("Ye SaveOnce history file nahi lagti."); }
};


// Update banner: GitHub par naya version aaye to yahan dikhega.
async function showUpdateBanner() {
  const { updateInfo } = await chrome.storage.local.get("updateInfo");
  if (!updateInfo) return;
  const cur = chrome.runtime.getManifest().version;
  const a = updateInfo.version.replace(/^v/, "").split(".").map(Number);
  const curParts = cur.split(".").map(Number);
  let newer = false;
  for (let i = 0; i < 3; i++) { if ((a[i]||0) !== (curParts[i]||0)) { newer = (a[i]||0) > (curParts[i]||0); break; } }
  if (!newer) return;
  const box = $("updateBanner");
  box.classList.remove("hidden");
  box.innerHTML = `🆕 <b>Naya version ${esc(updateInfo.version)} aa gaya hai</b> (tumhara: v${esc(cur)})<br>
    ZIP download karke <b>usi purane SaveOnce folder mein</b> extract karo (files replace), phir
    <b>chrome://extensions</b> mein Reload dabao. <b>History bilkul mehfooz rahegi.</b>`;
  const b = document.createElement("button");
  b.textContent = "Update ZIP download karo";
  b.onclick = () => chrome.downloads.download({ url: updateInfo.zipUrl, saveAs: true });
  box.appendChild(b);
}

(async () => {
  showUpdateBanner();
  history = await getHistory();
  [currentTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  $("pageTitle").textContent = currentTab?.title || "No page";
  if (currentTab?.url && /^https?:/.test(currentTab.url)) {
    const { platform, id } = mediaKey(currentTab.url);
    $("pageMeta").textContent = `${platform}${id ? " · ID " + id : ""} · ${currentTab.url}`;
    showDuplicate(currentTab.url, currentTab.title, $("dupBox"));
    $("urlInput").value = currentTab.url;
  } else {
    $("pageMeta").textContent = "Kisi video/photo page par ja kar extension kholo.";
    $("scanBtn").disabled = true;
  }
  renderHistory();
})();
