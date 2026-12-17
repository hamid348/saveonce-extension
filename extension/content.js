// SaveOnce in-page button: har video ke upar download arrow.
// Click = duplicate check + download. History extension storage mein rehti hai.
(() => {
  if (window.__saveonceInjected) return;
  window.__saveonceInjected = true;

  const buttons = new Map(); // video -> button

  function toast(msg, ok = true) {
    const t = document.createElement("div");
    t.textContent = msg;
    t.style.cssText = `position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:2147483647;
      background:${ok ? "#0f766e" : "#b91c1c"};color:#fff;font:600 14px system-ui,sans-serif;
      padding:11px 18px;border-radius:999px;box-shadow:0 8px 28px rgba(0,0,0,.35);max-width:88vw;text-align:center`;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 4200);
  }

  function place(video, btn) {
    const r = video.getBoundingClientRect();
    const visible = r.width >= 180 && r.height >= 120 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
    btn.style.display = visible ? "flex" : "none";
    if (!visible) return;
    btn.style.left = `${Math.min(r.right - 52, innerWidth - 56)}px`;
    btn.style.top = `${Math.max(r.top + 10, 8)}px`;
  }

  function videoPageUrl(video) {
    const a = video.closest("a[href*='/video/'],a[href*='/reel/'],a[href*='/reels/']");
    if (a) return a.href;
    // Grid/profile par video ke qareeb wala link dhoondo
    let el = video;
    for (let i = 0; i < 6 && el; i++, el = el.parentElement) {
      const link = el.querySelector?.("a[href*='/video/']");
      if (link) return link.href;
    }
    return location.href;
  }


  // Download ki hui file ki duration page wali video se mila kar verify karo —
  // galat video kabhi save nahi hogi.
  function blobDuration(blob) {
    return new Promise(resolve => {
      const v = document.createElement("video");
      v.preload = "metadata";
      v.onloadedmetadata = () => { const d = v.duration; URL.revokeObjectURL(v.src); resolve(d); };
      v.onerror = () => resolve(0);
      v.src = URL.createObjectURL(blob);
      setTimeout(() => resolve(0), 6000);
    });
  }

  async function downloadTikTokHere(pageUrl, sourceVideo) {
    const videoId = (pageUrl.match(/\/video\/(\d+)/) || [])[1] || "";
    const expectedDuration = sourceVideo?.duration || document.querySelector("video")?.duration || 0;
    const candidates = [];
    const seenUrls = new Set();
    const addCandidate = c => { if (c?.url && !seenUrls.has(c.url)) { seenUrls.add(c.url); candidates.push(c); } };

    for (let attempt = 0; attempt < 12 && !candidates.length; attempt++) {
      // 1) Sirf wohi item jis ki ID is video se match kare (sakht check)
      addCandidate(resolveTikTokFromAnyScript(videoId));
      // 2) Player ki mangi hui files (performance + background capture)
      performance.getEntriesByType("resource").map(r => r.name)
        .filter(u => /mime_type=video_mp4|\.mp4(\?|$)/.test(u) && /tiktok/.test(u))
        .forEach(url => addCandidate({ url, height: 0, title: "" }));
      const cap = await chrome.runtime.sendMessage({ type: "saveonce-captured-url" }).catch(() => null);
      (cap?.urls || []).forEach(url => addCandidate({ url, height: 0, title: "" }));
      if (!candidates.length) await new Promise(r => setTimeout(r, 1000));
    }
    if (!candidates.length) throw new Error("Video ka link nahi mila — video play karke phir button dabao");

    let lastError = null;
    for (const candidate of candidates) {
      try {
        toast("Download ho raha hai…");
        const res = await fetch(candidate.url, { credentials: "include" });
        if (!res.ok) throw new Error("TikTok ne file nahi di (" + res.status + ")");
        const blob = await res.blob();
        if (blob.size < 50000) throw new Error("File adhoori aayi");
        // Duration verify: galat video hai to reject, agli try karo
        if (expectedDuration > 0) {
          const got = await blobDuration(blob);
          if (got > 0 && Math.abs(got - expectedDuration) > 2) {
            lastError = new Error("Galat video mili thi, rok di — sahi wali dhoond raha hoon");
            continue;
          }
        }
        const title = (candidate.title && candidate.title !== "TikTok video")
          ? candidate.title
          : (document.querySelector('meta[property="og:title"]')?.content || document.title);
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = safeFilename(title, "mp4");
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 30000);
        await chrome.runtime.sendMessage({ type: "saveonce-record", entry: {
          url: candidate.url, pageUrl, title, kind: "video", filename: a.download } });
        toast("✅ Sahi video download ho gayi — history mein save, dobara nahi hogi");
        return;
      } catch (e) { lastError = e; }
    }
    throw lastError || new Error("Download nahi hua — video play karke dobara try karo");
  }

  async function download(video, btn) {
    const pageUrl = videoPageUrl(video);
    const src = video.currentSrc || video.src || "";
    btn.disabled = true;
    try {
      // 1) Duplicate check pehle
      const check = await chrome.runtime.sendMessage({ type: "saveonce-check", pageUrl, title: document.title });
      if (check?.duplicate && !confirm(`⚠️ Ye video pehle download ho chuki hai (${new Date(check.savedAt).toLocaleString()}).
Phir bhi download karna hai?`)) {
        toast("Duplicate download rok diya gaya ✓");
        return;
      }
      // 2) TikTok: fetch par 403 aata hai, is liye video ko background tab mein
      // khol kar wahi se download karte hain (normal navigation, block nahi hota).
      if (location.hostname.includes("tiktok.com")) {
        if (/\/video\//.test(location.pathname)) {
          await downloadTikTokHere(pageUrl, video);
        } else {
          toast("Video background mein khul kar download ho rahi hai…");
          await chrome.runtime.sendMessage({ type: "saveonce-open-download", pageUrl });
        }
        return;
      }
      // 3) Baqi sites: direct file ho to background se download
      if (!src || src.startsWith("blob:")) {
        const og = document.querySelector('meta[property="og:video"],meta[property="og:video:secure_url"]')?.content;
        if (!og) { toast("Is video ki direct file nahi mili — video ko us ke apne page par khol kar try karo.", false); return; }
        const res = await chrome.runtime.sendMessage({ type: "saveonce-download", url: og, pageUrl, title: document.title, kind: "video", force: true });
        toast(res?.ok ? "✅ Download shuru — history mein save ho gaya" : "Download nahi hua, dobara try karo", !!res?.ok);
        return;
      }
      const res = await chrome.runtime.sendMessage({ type: "saveonce-download", url: src, pageUrl, title: document.title, kind: "video", force: true });
      toast(res?.ok ? "✅ Download shuru — history mein save ho gaya" : "Download nahi hua, dobara try karo", !!res?.ok);
    } catch (e) {
      toast("⚠️ " + e.message, false);
    } finally { btn.disabled = false; }
  }

  function attach(video) {
    if (buttons.has(video)) return;
    const btn = document.createElement("button");
    btn.title = "SaveOnce — download (duplicate check ke sath)";
    btn.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="m6 11 6 6 6-6"/><path d="M4 21h16"/></svg>`;
    btn.style.cssText = `position:fixed;z-index:2147483646;width:42px;height:42px;border-radius:50%;
      border:2px solid rgba(255,255,255,.9);background:linear-gradient(135deg,#0f766e,#0284c7);
      display:none;align-items:center;justify-content:center;cursor:pointer;
      box-shadow:0 6px 20px rgba(0,0,0,.4);padding:0`;
    btn.addEventListener("click", e => { e.preventDefault(); e.stopPropagation(); download(video, btn); });
    document.body.appendChild(btn);
    buttons.set(video, btn);
    place(video, btn);
  }

  function scan() {
    document.querySelectorAll("video").forEach(attach);
    for (const [video, btn] of buttons) {
      if (!video.isConnected) { btn.remove(); buttons.delete(video); }
      else place(video, btn);
    }
  }

  // Background tab mode: profile se click hua to video yahan khud download hogi.
  if (location.hostname.includes("tiktok.com") && location.hash.includes("saveonce-download")) {
    (async () => {
      try {
        await new Promise(r => setTimeout(r, 1800));
        await downloadTikTokHere(location.href.split("#")[0]);
      } catch (e) {
        toast("⚠️ " + e.message, false);
        await new Promise(r => setTimeout(r, 2500));
      }
      chrome.runtime.sendMessage({ type: "saveonce-close-tab" });
    })();
  }
  new MutationObserver(() => scan()).observe(document.documentElement, { childList: true, subtree: true });
  addEventListener("scroll", scan, { passive: true, capture: true });
  addEventListener("resize", scan);
  setInterval(scan, 1500);
  scan();
})();
