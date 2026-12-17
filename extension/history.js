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
