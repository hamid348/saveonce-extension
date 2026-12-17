# SaveOnce — Duplicate Guard Media Saver

Chrome extension by **Hamid Raza** for creators/automation teams: save media you own or have permission to use, and **never download the same video twice** — history is checked before every download.

## What v1.0.0 does
- Detects platform + video ID from the page/link: YouTube, TikTok, Instagram, Facebook, or any web page.
- **Duplicate guard:** same video via a different share link (tracking parameters removed) is recognised; a warning shows when it was first saved. Same-title items are also flagged.
- **Scan this page:** finds direct video/photo files the page itself loaded (with resolution/HD badge) and downloads them into `Downloads/SaveOnce/`.
- Paste any link to check it against history; direct MP4/photo links download in one click.
- Searchable history (full-history page), export/import JSON — merge the whole team's history so nobody re-downloads what a teammate already saved.
- No server, no account, no tracking. History lives only in your Chrome (`chrome.storage.local`).

## Honest limit (important)
YouTube/Facebook HD usually plays as separate audio+video streams (blob/DASH), so no direct file exists in the page for an extension to save. SaveOnce detects this and says so instead of failing silently. Phase 2 is a small **desktop companion** on your own PC that the extension hands the link to for HD merging of your own/licensed content; the duplicate guard and history stay in the extension.
Only save media you own or have permission to use. The Chrome Web Store prohibits extensions that facilitate downloading YouTube videos, so the store listing must never market YouTube downloading.

## Install — 3 routes
### 1) Team / clients now (GitHub, free)
Download the release ZIP → extract → `chrome://extensions` → turn on **Developer mode** → **Load unpacked** → select the extracted folder (the one containing `manifest.json`). Updates are manual: download the new ZIP and reload.
Note: a `.crx` file or website link cannot one-click install on Windows/Mac Chrome — Google blocks off-store installs. Load-unpacked or the Web Store are the real routes.

### 2) Public / sell later (Chrome Web Store — recommended)
One-time **$5** developer registration, upload the store ZIP (`manifest.json` at ZIP root), fill listing + privacy, submit for review (usually a few days). Users get one-click install and automatic updates. Unlisted visibility = only people with the link can install (good for paid clients/beta). Sell via your own payment/license check inside the extension; the store itself no longer handles payments for you.

### 3) Managed/company PCs
Enterprise policy force-install — only for organisations with managed Chrome. Not needed for normal users.

## Release process (GitHub)
Tag a version (`git tag v1.0.0 && git push --tags`) — the included GitHub Action zips `extension/` and attaches it to a GitHub Release automatically.

## Roadmap
- Phase 2: desktop companion for HD stream merging (own/licensed content), queue for 10–100 links with duplicate pre-check.
- Phase 3: shared team history sync, license keys for selling, Edge Add-ons listing (same code).

Developed by Hamid Raza — https://wa.me/923213420224

## Updates & history safety (v1.1.0+)
- The team build carries a fixed manifest `key`, so the extension ID is the
  same on every PC (`ohdklgfahggpggioofjjpmdnnkmhiajg`). History lives in
  `chrome.storage.local` under that ID and is never cleared by an update.
  (Strip `key` from the manifest for the Chrome Web Store build.)
- The extension checks GitHub Releases every 6 hours. A new version shows a
  red **NEW** badge and a banner in the popup with a one-click ZIP download.
- To update: extract the new ZIP **over the same SaveOnce folder** (replace
  files), then click **Reload** on `chrome://extensions`. History stays.
  Never delete the folder or use a different folder name/location.
- On every update (and weekly) a history backup JSON is saved to
  `Downloads/SaveOnce/`. Export/Import in the popup merges team history.
- True silent auto-update is only possible via the Chrome Web Store
  (unlisted listing). Off-store installs on Windows cannot auto-update;
  the banner flow above is the closest reliable equivalent.
