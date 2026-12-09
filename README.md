# SnickSound Amp Workbench — Website & Distribution

**SnickSound — The amp sim for DIY amp builds and mods.** Official website and public release distribution hub for **SnickSound Amp Workbench** (VST3 & AU tube amplifier circuit workbench for guitar).

- **Website:** https://www.snicksound.com
- **Downloads:** [GitHub Releases](https://github.com/SnickSound/SnickSound-Website/releases) (Windows x64 VST3 + macOS AU & VST3 Beta)
- **Community & Q&A:** [GitHub Discussions](https://github.com/SnickSound/SnickSound-Website/discussions)
- **Bug Reports & Circuit Requests:** [GitHub Issues](https://github.com/SnickSound/SnickSound-Website/issues)
- **Optional Support / Tips:** [Ko-fi](https://ko-fi.com/snicksound)

> Note: This repository hosts the static website, documentation, releases, and public issue tracker. Plugin source code is maintained privately in a separate repository.

## Updating a Release on the Website
1. Publish a new release with the `.zip` archive(s) and `SHA256SUMS.txt` under **Releases**.
2. Update `RELEASE_CONFIG` (including `macBeta`) at the top of `main.js` (`version`, `releaseDate`, download URLs, SHA-256 checksums, and changelog items/sections).
3. Update the version placeholder in `.github/ISSUE_TEMPLATE/bug_report.yml`.
4. Update `version.json` (`version` without the `v`, e.g. `"1.2.0"`; optional `notes`, 90 characters max, shown in the plugin's About card; optional `links` (`website`, `support`), `https://` only, opened by the plugin's About buttons). Plugins from v1.1.0 on read it (at most once a day) to show the UPDATE badge; pre-release versions (`-beta...`) are never offered. **Changes must only add:** never rename or remove `version`, `downloadUrl` or `notes`, because older plugins still read them.
5. Commit and push to `main`. Plugins from v1.2.0 on read `version.json` straight from this repo (`https://raw.githubusercontent.com/SnickSound/SnickSound-Website/main/version.json`, about 5 minutes of cache); v1.1.x plugins read it through www.snicksound.com (GitHub Pages, about 10 minutes of cache).

## Plugin feed: operating rules
The plugin's update check and its in-app links depend on `version.json` in this repo, not on the domain.
- Never rename, delete or make private this repo, the `SnickSound` account, or the `main` branch: the feed address built into the plugin names all three.
- Keep `version.json` at the repo root.
- Keep 2FA on the account.
- When support ends, archive the repo; never delete it or the account (a freed name can be registered by someone else). To wind down, point `links` and `downloadUrl` at GitHub pages and leave `version` as it is.
- Never use the `snicksound.github.io` address: it forwards to the domain.
