<p align="center">
  <img src="./assets/readme/hero-en.svg" width="100%" alt="Composer Predict suggests your next message in DeepSeek Harness. Press Tab to turn the suggestion into a draft.">
</p>

<p align="center">
  <a href="./README.md">简体中文</a> · <strong>English</strong>
</p>

<p align="center">
  <a href="https://github.com/Silicon-Based-Latent-Space/dsh-composer-predict/releases/latest">Download latest</a> ·
  <a href="#preview">Preview</a> ·
  <a href="#installation">Installation</a>
</p>

**Composer Predict** suggests your next message in DeepSeek Harness (DSH). After the assistant replies, a suggestion appears as faint text in the empty composer. Press **Tab** to turn it into an editable draft, then send it when you're ready.

## Preview

<p align="center">
  <a href="./assets/readme/composer-preview-en.webp"><img src="./assets/readme/composer-preview-en.webp" width="100%" alt="Four steps in DSH: a suggestion appears, typing hides it, clearing the draft restores it, and pressing Tab inserts it as an editable draft."></a>
</p>

Typing hides the suggestion. Clear your draft to **bring back the same suggestion without another model request**. Press **Esc** to dismiss it.

<p align="center"><sub>DSH screenshots with a local demo model. Click to view the full-size image.</sub></p>

## Installation

1. Download the `.tgz` package using the link above.
2. In DSH, open **Plugins → Add plugin** and enter the full path to the package. If you're upgrading, uninstall the older version first.
3. Enable **Composer Predict** and restart DSH. After a new reply, the suggestion appears in the empty composer.

The switch is under **Settings → General → Show predictions**. Each suggestion makes one additional request to the conversation's current model and counts toward its usage. Predictions prefer low reasoning effort where supported and preserve lighter adapter defaults. On hosts that distinguish visitor identities, predictions are available to the host owner.

## Development

Use Node.js 22 or later and run `npm run check`. Run `npm run pack:plugin` to build the install package in `dist/`.

<p align="center"><a href="./LICENSE">MIT License</a></p>
