# jPulse Framework / Plugins / Edit Markdown Plugin v1.0.6

WYSIWYG editor for Markdown text, stored as Markdown. Users who know Markdown and users who do not edit the same text, as do AI agents. Unchanged blocks keep their original source text byte for byte, so change history shows only the lines that were touched.

The editor agrees with the framework renderer `jPulse.markdown.createRenderer`: same GFM, same `breaks` option, same math rule. Sites can register custom inline tokens (wiki-links, mentions) the editor keeps byte for byte.

`package.json` has no runtime dependencies. The editor bundle is committed under `webapp/static/assets/edit-markdown`, built once by `bin/build-assets` (run only to upgrade the library). Installing the plugin never builds anything, and an air-gapped install works with no internet access.

Requires jPulse `>=2.0.27` (extendDisplaySchema for the user setting, wikiTarget and the renderer tokens option for wiki-links; contenteditable-safe dialog keyboard handling for visual editors in modal dialogs).

Site admin and site developer documentation is in [docs/README.md](docs/README.md).

## File structure

```
plugins/edit-markdown/
├── plugin.json                  # Metadata and config schema (defaultMode, allowUserChoice)
├── package.json                 # @jpulse-net/plugin-edit-markdown, no dependencies
├── jest.config.cjs              # Delegates to the framework checkout
├── bin/
│   ├── build-assets             # Library upgrade script (run by a developer, bash)
│   ├── build-assets.js          # Bundle, checks, license collection
│   ├── build-versions.json      # Pinned versions of every build dependency
│   └── src/                     # Bundle source: shims, dialect, nodes, editor assembly
│       ├── markdown-dialect.js  #   math masking, token transform, output style, minimalSave
│       ├── nodes.js             #   math and token node schemas and views
│       ├── editor.js            #   Crepe assembly, adapter, toolbar commands
│       ├── shim-vue.js          #   vue imports resolve to the framework window.Vue
│       └── shim-katex.js        #   katex imports resolve to the framework window.katex
├── docs/README.md               # Site admin and site developer documentation
└── webapp/
    ├── controller/editMarkdown.js   # Settings API, card visibility
    ├── model/editMarkdown.js        # User schema extension, resolveMode
    ├── static/assets/edit-markdown/ # Committed bundle: js, css, licenses/, VERSION
    ├── tests/                       # Round-trip gate, client, controller, model tests
    ├── translations/                # en.conf, de.conf
    └── view/
        ├── jpulse-common.js         # jPulse.UI.editMarkdown (append mode)
        ├── jpulse-common.css        # plg-emd-* layout and theme mapping (append mode)
        └── jpulse-plugins/edit-markdown.shtml   # Plugin info page with live demo
```

## Building the libraries (plugin developers)

The committed bundle is the source of truth at runtime; `bin/src/` is the source of truth for changes. **Never edit the built files in `webapp/static/assets/edit-markdown/` directly** — they are regenerated.

Run the build only when upgrading a library or changing `bin/src/`:

```
plugins/edit-markdown/bin/build-assets
```

What it does:

1. Temp-installs the pinned versions from `bin/build-versions.json` into `tmp/build` (a throwaway folder, gitignored, removed afterwards). Nothing lands in any `package.json`, so installs never build and air-gapped sites need no registry
2. Bundles `bin/src/index.js` with esbuild into one script and one CSS file
3. Redirects `vue` and `katex` imports to the framework globals (`window.Vue`, `window.katex`) through the shims, then **fails the build** if Vue, KaTeX, or CodeMirror code ended up in the bundle anyway (checked against the esbuild metafile)
4. **Fails the build** on any remote URL, remote `@import`, or external font in the output
5. Collects the licenses of every bundled package into `licenses/` and writes `VERSION` with the version matrix

Rules when upgrading:

- Pin versions published at least 7 days before they are added (supply-chain hygiene)
- The Milkdown `vue` range must include the framework Vue (`webapp/static/common/vue/`, currently 3.5.20) and the `katex` range the framework KaTeX (currently 0.19.1); the build fails when it does not
- After any bundle change run the full suite from the framework root: `npx jest plugins/edit-markdown --runInBand`. The round-trip gate (`webapp/tests/unit/roundtrip.test.js`) must stay green; it is the contract that the editor does not change text it was not asked to change
- For real-world coverage, copy production-like markdown into a folder outside the repo and run with `EDIT_MARKDOWN_CORPUS=/path/to/dir` (never committed)

Milkdown pitfalls already encoded in `bin/src/` — read the comments there before touching the dialect:

- Custom node views must be registered with the inner `$node` plugin (`mySchema.node`), not the composed `$nodeSchema` result: its `.id` is copied before it is set, so views silently register under the key `undefined` and never render
- `minimalSave` compares syntax trees with positions removed; with `breaks: true` the comparison must apply the same soft-break transform or a hard break written as a plain newline never matches its serialized form
- Reference-style link definitions are dropped by the parser (documented limitation)

Other things to be aware of:

- `webapp/view/jpulse-common.js` is expanded by Handlebars when served: it must not contain `{{` anywhere except `{{i18n.` (a test enforces this). Write template-tag examples only in docs
- File headers carry `@version` / `@release`; do not bump them by hand, the maintainer runs bump-version
- The plugin has its own repo (`github.com/jpulse-net/plugin-edit-markdown`); inside the framework checkout it is developed as a plain folder

## Plugin releases

- **1.0.6, W-296, 2026-12-14 - License release**: the plugin ships its own LICENSE file with the verbatim MariaDB Business Source License 1.1 text, a per-plugin Licensed Work parameter, Change Date 2030-01-01 converting to AGPL v3.0 (per version, with the canonical 4-year backstop), and the usage-reporting addendum as additional terms. `package.json` carries SPDX `BUSL-1.1`; `@license` source headers updated. No product change.
- **1.0.5, W-287, 2026-12-13 - Bugfix release**: slash-menu hint column is left-aligned again - the 1.0.4 fix for wrapping multi-character hints removed the fixed column width that had been silently providing the alignment, so hints read as a ragged right-justified column. The column width is now computed per render from the widest visible hint in exact `ch` units (hints are monospace) and applied as a CSS custom property: table-column alignment, sized exactly to the widest hint (`[[·][·]]` fits, `#` does not waste space), re-sized when filtering narrows the visible set. Requires jPulse >= 2.0.28.
- **1.0.4, W-286, 2026-12-13 - Feature release**: toolbar tooltips and heading-menu shortcut labels render through the framework's `jPulse.device.kbdLabel()` API - same appearance as before (macOS glyphs, localized modifier names in the user's UI language), but the plugin no longer carries its own OS detection, glyph maps, or translation embeds, and shortcut rendering has a single home in the framework. Multiple slash-menu insertion entries for one token family: register flat sibling tokens with disjoint patterns and per-entry insertion metadata, sharing `render`/`onFollow` by reference, so e.g. `/wiki` inserts `[[#target]]` and `/wiki label` inserts `[[#target][Label]]` (recipe in `docs/README.md`). Three robustness fixes ride along: pinned creation locates the inserted chip by value, so insertion text claimed by a sibling pattern still opens the pinned editor; editing a chip validates against all token patterns, so morphing one form into another (`[[#a]]` into `[[#a][b]]`) keeps the chip and re-forms it as the matching entry instead of unwrapping; and a menu item whose `insertText` matches zero or several patterns warns in the console at editor creation instead of failing silently in the browser. UX polish: the pinned creation editor now overlays the chip itself - the insertion point is where the user is looking, same as the math textarea - while the edit-time popup with copy/follow/edit/remove controls stays above the chip; and the slash-menu hint column sizes to its widest hint instead of wrapping multi-character hints like `[[·][·]]`. Requires jPulse >= 2.0.28.
- **1.0.3, W-284, 2026-12-13 - Feature release**: custom inline tokens become discoverable and insertable through the slash command menu: a token opts in with a caller-localized `label` plus optional `keywords`, `menuHint`, `section`, `insertText`, and `insertSelection` metadata, so e.g. `/wiki` inserts a valid placeholder token and opens the token editor pinned with the editable target preselected - Enter commits, Escape removes the placeholder, clicking away commits a modified input or drops an untouched one. Strikethrough support: typing `~~text~~` converts at the closing delimiter and a strike toolbar button joins bold and italic. Selecting text and pasting a URL wraps the text in a link instead of replacing it. The token popup actions (copy, edit, remove) are now localized through the plugin's translation files instead of hard-coded English. Requires jPulse >= 2.0.27.
- **1.0.2, W-283, 2026-12-13 - Feature release**: Notion-style slash command menu - typing `/` on an empty line opens a filterable menu of block types (math block, code block, table with a keyboard-driven grid-size picker, quote, divider, headings, lists) that shares its command implementations with the toolbar and reuses the empty query block instead of leaving a blank paragraph behind. Contextual math typing hints teach the `$` shortcuts at the point of need: a lone `$` hints at block math, an unclosed `$expr` hints that closing with `$` makes inline math, fading out after the first two typed characters. Editor tables now mirror the markdown renderer with zebra rows and vertical separators, and the divider is clearly visible. Keyboard containment fix: keys handled inside embedded editors (inline math input, token popup, link dialog, table picker) no longer bubble to the outer editor, so Escape in the inline math input closes the input instead of triggering the host cancel flow and a spurious unsaved-changes dialog. Requires jPulse >= 2.0.27.
- **1.0.1, W-282, 2026-12-12 - Bugfix release**: custom token typing completion works for multi-alternative patterns, pasted and programmatically inserted token text forms chips in normal text, the visual editor honors `placeholder`, inline math typing completion works, and editor save/cancel keys no longer bubble to host-page handlers. Requires jPulse >= 2.0.27 for contenteditable-safe dialog keyboard handling. The generated bundle no longer embeds source-header or license-comment blocks; package license texts remain in `licenses/`.
- **1.0.0, W-280, 2026-12-11 - Initial release**: WYSIWYG editor for Markdown with Markdown storage. Milkdown bundle served locally (no CDN), Vue and KaTeX shared from the framework, custom inline tokens, block-by-block minimal-diff save, visual or Markdown mode per plugin default and per user choice. Requires jPulse >= 2.0.26.

<!-- EOF plugins/edit-markdown/README.md -->
