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

Typing hides the suggestion. Clear your draft to **bring back the same suggestion without another model request**.

<p align="center"><sub>DSH screenshots with a local demo model. Click to view the full-size image.</sub></p>

## Installation

1. Download the `.tgz` package using the link above.
2. In DSH, open **Plugins → Add plugin** and enter the full path to the package. If you're upgrading, uninstall the older version first.
3. Enable **Composer Predict** and restart DSH. After a new reply, the suggestion appears in the empty composer.

## Choose a separate prediction model

Open **Settings → General → Model for input predictions**. Filter by provider or search for a lower-cost model. Your conversation model stays unchanged. Choose **Use current model** to restore the default. No other plugin is required.

Each prediction sends recent user and assistant text to the selected model in one extra call. If the selected model fails, the plugin skips that prediction without retrying on the conversation model. Predictions prefer low reasoning effort where supported and preserve lighter adapter defaults. On hosts that distinguish visitor identities, predictions are available to the host owner.

Both editions share the enable switch and prediction model in local browser storage. When both are enabled, the Silicon-based edition handles predictions. Configure it under **DSH Silicon-based settings → General → Composer Predict**. Disabling that plugin restores the standalone edition. Other Silicon-based plugins can run alongside it.

## Development

Use Node.js 22 or later and run `npm ci`. After editing `src/`, run `npm run build` to regenerate `client.js`, then `npm run check`. Run `npm run pack:plugin` to build the install package in `dist/`. The picker is adapted from the [Silicon-based collection](./NOTICE.txt).

<p align="center"><a href="./LICENSE">MIT License</a></p>
