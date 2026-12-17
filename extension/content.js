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

  async function download(video, btn) {
    const src = video.currentSrc || video.src || "";
    if (!src || src.startsWith("blob:")) {
      toast("Ye video stream mein chal rahi hai — direct file nahi mili. Video ko us ke apne page par khol kar try karo.", false);
      return;
    }
    btn.disabled = true;
    const send = force => chrome.runtime.sendMessage({
      type: "saveonce-download", url: src, pageUrl: location.href,
      title: document.title, kind: "video", force: !!force
    });
    try {
      let res = await send(false);
      if (res?.duplicate) {
        if (!confirm(`⚠️ Ye video pehle download ho chuki hai (${new Date(res.savedAt).toLocaleString()}).\nPhir bhi download karna hai?`)) {
          toast("Duplicate download rok diya gaya ✓");
          return;
        }
        res = await send(true);
      }
      if (res?.ok) toast("✅ Download shuru — history mein save ho gaya, dobara nahi hoga");
      else toast("Download nahi hua: " + (res?.error || "video play karke dobara try karo"), false);
    } catch {
      toast("Extension reload karo (chrome://extensions) phir try karo", false);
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
  new MutationObserver(() => scan()).observe(document.documentElement, { childList: true, subtree: true });
  addEventListener("scroll", scan, { passive: true, capture: true });
  addEventListener("resize", scan);
  setInterval(scan, 1500);
  scan();
})();
