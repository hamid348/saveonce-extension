// SaveOnce background worker: keeps the badge showing saved-media count.
async function refreshBadge() {
  const { history = [] } = await chrome.storage.local.get("history");
  await chrome.action.setBadgeBackgroundColor({ color: "#0f766e" });
  await chrome.action.setBadgeText({ text: history.length ? String(Math.min(history.length, 999)) : "" });
}
chrome.runtime.onInstalled.addListener(refreshBadge);
chrome.runtime.onStartup.addListener(refreshBadge);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.history) refreshBadge();
});
