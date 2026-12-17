const list = document.getElementById("list"), q = document.getElementById("q");
let history = [];
function esc(s) { const d = document.createElement("div"); d.textContent = s ?? ""; return d.innerHTML; }
function render() {
  const term = q.value.trim().toLowerCase();
  const rows = history.filter(h => !term || `${h.title} ${h.platform} ${h.url}`.toLowerCase().includes(term));
  list.innerHTML = rows.length ? "" : "<p>History khaali hai.</p>";
  rows.forEach(h => {
    const div = document.createElement("div"); div.className = "item";
    div.innerHTML = `<button>Delete</button><b>${esc(h.title)}</b>
      <div class="meta">${esc(h.platform)} · ${esc(h.kind)} · ${esc(new Date(h.savedAt).toLocaleString())}<br>
      <a href="${esc(h.url)}" target="_blank" rel="noreferrer">${esc(h.url)}</a></div>`;
    div.querySelector("button").onclick = async () => {
      if (!confirm("History se delete kar dein? Phir ye dobara download ho sakega.")) return;
      history = history.filter(x => x !== h);
      await saveHistory(history); render();
    };
    list.appendChild(div);
  });
}
q.oninput = render;
getHistory().then(h => { history = h; render(); });

document.getElementById("exportBtn").onclick = async () => {
  const blob = new Blob([JSON.stringify(history, null, 2)], { type: "application/json" });
  await chrome.downloads.download({ url: URL.createObjectURL(blob), filename: "SaveOnce/saveonce-history.json", saveAs: true });
};
document.getElementById("importInput").onchange = async e => {
  const file = e.target.files[0]; if (!file) return;
  try {
    const incoming = JSON.parse(await file.text());
    if (!Array.isArray(incoming)) throw new Error("format");
    const keys = new Set(history.map(h => h.key));
    const added = incoming.filter(h => h && h.key && !keys.has(h.key));
    history = [...added, ...history];
    await saveHistory(history); render();
    alert(added.length + " items history mein add ho gaye.");
  } catch { alert("Ye SaveOnce history file nahi lagti."); }
};
