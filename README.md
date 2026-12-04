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
2. Update `RELEASE_CONFIG` (including `macBeta`) at the top of `main.js` (`version`, `releaseDate`, download URLs, SHA-256 checksums, and changelog items).
3. Commit and push to `main` — GitHub Pages updates automatically.
