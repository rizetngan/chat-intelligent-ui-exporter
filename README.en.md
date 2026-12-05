<div align="center">

# PageCraft Editor

**Edit the local HTML page you already have open. Curate and export ChatGPT conversations.**

[简体中文](README.md) · English · [Download](https://github.com/rizetngan/pagecraft-editor/releases/latest)

[繁體中文](docs/readme/README.zh-TW.md) · [日本語](docs/readme/README.ja.md) · [한국어](docs/readme/README.ko.md) · [Deutsch](docs/readme/README.de.md) · [Español](docs/readme/README.es.md) · [Français](docs/readme/README.fr.md) · [Português](docs/readme/README.pt-BR.md) · [Русский](docs/readme/README.ru.md)

</div>

![The table-size picker anchored to the current insertion point](docs/media/local-table-grid.png)

*Actual editor UI, using the public sample in this repository.*

## What it does

- **Local HTML:** Edit source-backed content in the original tab. Format text and links, move blocks, insert rows or tables, paste spreadsheet data, replace or resize images, find and replace, and undo or redo. Save an edited copy without overwriting the original.
- **ChatGPT:** Choose messages and export directly, or edit the preview first. Export HTML, Markdown, asset ZIPs, PDF via print, or to Obsidian. Supported interactive cards can remain interactive in HTML; other native demos may use screenshots or links.

## Installation

Download the release ZIP, extract it, turn on Developer mode in `chrome://extensions` or `edge://extensions`, then load the folder that contains `manifest.json`. Enable **Allow access to file URLs** only if you want local HTML editing. Open the HTML file in the browser and select **Edit current HTML** from the toolbar popup. Start with the [public sample](examples/market-notes.html) if useful.

Desktop Chrome/Edge only. Script-generated content without a writable source mapping, protected page controls, and complex table structures are not rewritten. See the [privacy policy](PRIVACY.md) and [export formats](docs/export-formats.md).

Maintained by [Rizet Ngan](https://github.com/rizetngan). Built on [letheli710’s MIT-licensed Chat & Intelligent UI Exporter](https://github.com/letheli710/chat-intelligent-ui-exporter). Not affiliated with OpenAI. [License](LICENSE) · [Third-party notices](extension/THIRD_PARTY_NOTICES.md)
