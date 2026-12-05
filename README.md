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
4. Update `version.json` (`version` without the `v`, e.g. `"1.1.0"`; optional `notes`, 90 characters max, shown in the plugin's About card). Plugins from v1.1.0 on read it (at most once a day) to show the UPDATE badge; pre-release versions (`-beta...`) are never offered.
5. Commit and push to `main` — GitHub Pages updates automatically (allow ~10 minutes for the cache before `version.json` reaches plugins).
