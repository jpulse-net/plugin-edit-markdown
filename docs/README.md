# jPulse Docs / Installed Plugins / Edit Markdown Plugin v1.0.6

A visual (WYSIWYG) editor for Markdown text, stored as Markdown. A user does not need to know Markdown to write formatted text; the text on disk stays plain Markdown, so users of the visual editor, users of the plain Markdown textarea, and AI agents all read and write the same text.

A small edit makes a small change: unchanged blocks keep their original source text byte for byte, so change history and diffs show only the lines that were touched.

## For site admins

The plugin is off by default. Enable it in Admin → Plugins, then review the configuration:

| Setting | Default | Meaning |
|---|---|---|
| Default editor | Visual | The editor users get when they have not picked one themselves |
| Allow user choice | on | Show an "Editor" select in user settings under Preferences, so each user can pick Visual or Markdown |

When user choice is off, the field disappears from user settings and everyone gets the default editor. Whether the card shows follows the setting live; in a multi-instance deployment an instance that did not handle the config save may show a stale field until the next settings read or a restart, which never changes which editor a user gets.

The plugin info page at `/jpulse-plugins/edit-markdown.shtml` has a live demo with math, a sample wiki-link token, and the source toggle.

Nothing in the plugin calls out to the internet: the editor bundle, Vue, KaTeX, and fonts are all served locally, so air-gapped installs work. There is nothing to build on install and no runtime dependency in `package.json`.

### What users see

Sites decide where the editor appears; the plugin itself only provides the component. Where a site uses it, users get either the visual editor or a plain Markdown textarea, and can switch with the `Visual | Markdown` toggle without losing text. Editing works with the toolbar, the usual keyboard shortcuts (%DYNAMIC{kbd keys="ctrl+b"}% bold, %DYNAMIC{kbd keys="ctrl+i"}% italic, %DYNAMIC{kbd keys="ctrl+k"}% link), or Markdown typing shortcuts (`## ` for a heading, `- ` for a list, three backticks for a code block, `~~text~~` for strikethrough). Selecting text and pasting a URL turns the text into a link instead of replacing it. Typing `/` at the start of an empty line opens a command menu of block types - math block, code block, table with a grid-size picker, quote, divider, headings, and lists - filtered as you type and applied with Enter or a click. Math is edited in its LaTeX source with a typeset preview. Hovering or clicking a link or token chip opens a small popup above it: copy the target, follow it (the target text is the link - anchors stay in the tab, everything else opens a new tab), edit the raw text, or remove the link while keeping its label. %DYNAMIC{kbd keys="ctrl"}%-click follows a link or chip directly without the popup.

## For site developers

One call gives a visual editor for Markdown text:

```javascript
const ok = await jPulse.UI.editMarkdown.load();
if (!ok) {
    // fall back to a plain textarea
}
const editor = await jPulse.UI.editMarkdown.create(element, {
    value: markdownText,
    mode: 'auto',           // 'auto' (default), 'visual', 'markdown'
    breaks: true,           // single newline is a hard break, same as the renderer
    math: true,             // dollar-rule math editing
    tokens: [wikiToken],    // custom inline syntax, see below
    readOnly: false,
    placeholder: '',
    onChange: (editor) => {},
    onSave: (editor) => {},     // Mod+S or Mod+Enter
    onCancel: (editor) => {},   // Escape
    onLinkFollow: (href, event) => {}   // Mod+click on a link; default: open in new tab
});
```

`load()` runs once (later calls return the same promise) and resolves `true` when ready, `false` when anything fails — it never throws, so the caller can fall back to a plain textarea. Pages that never call `load()` pay nothing: no Vue, no KaTeX, no bundle.

### Adapter

The returned object is the single code path for both modes, so dirty checks, conflict handling, and save code do not depend on which editor the user sees:

| Method | Behavior |
|---|---|
| `getText()` | Markdown text. In visual mode, block-by-block output (unchanged blocks byte for byte). In Markdown mode, the textarea value as is |
| `setText(md)` | Replace the document; the new text becomes the baseline (not dirty) |
| `isDirty()` | `getText()` differs from the baseline |
| `getMode()` | `'visual'` or `'markdown'` |
| `setMode(mode)` | Async. Switch this instance; unsaved edits carry over in both directions. The user setting is not changed |
| `focus()` | Focus the editor |
| `runCommand(name, args)` | Run a toolbar command programmatically (`heading`, `bold`, `italic`, `strike`, `code`, `link`, `bulletList`, `orderedList`, `taskList`, `quote`, `codeBlock`, `table`, `math`, `mathBlock`, `divider`) |
| `destroy()` | Tear down |

### Mode resolution

`mode: 'auto'` asks the plugin to decide: the user's setting when the admin allows user choice and the user picked one, otherwise the site default from the plugin config. A call site can force `'visual'` or `'markdown'`. The `Visual | Markdown` toggle at the end of the toolbar switches the instance without touching the setting.

`GET /api/1/edit-markdown/settings` (open to anonymous users) returns `{ success, data: { defaultMode, allowUserChoice, userMode, mode } }` with `mode` resolved for the signed-in user. The plugin's own `load()` calls it; sites normally do not need it.

### Custom tokens

Register inline syntax the editor must keep as is:

```javascript
const wikiToken = {
    name: 'wiki',
    pattern: '\\[\\[[^\\]\\n]+(?:\\]\\[[^\\]\\n]+)?\\]\\]',   // regex source, no flags: [[Target]] or [[Target][label]]
    render: (raw) => ({
        text: 'the home page',        // chip text (default: raw)
        href: '#wiki-Home',           // optional: render as link
        title: raw,                   // optional tooltip
        className: 'my-token-class'   // optional extra class
    }),
    onFollow: (raw, event) => {},     // Mod+click on the chip
    // optional slash-menu metadata: 'label' opts the token into the / menu
    label: 'Wiki link',               // menu item text (localize at the call site)
    keywords: ['wiki', 'link'],       // extra filter terms
    menuHint: '[[',                   // shown in the menu's syntax hint column
    section: 'text',                  // menu group: 'blocks', 'text' (default), or 'lists'
    insertText: '[[#target]]',        // placeholder inserted when the item is applied
    insertSelection: { start: 2, end: 9 }   // range of insertText preselected in the editor
};
```

A token carrying `label` appears in the `/` command menu, filtered by its label and keywords. Applying the item inserts `insertText`, forms the chip, and opens the token editor pinned with the `insertSelection` range preselected, so the user types the target right away: Enter commits, Escape removes the placeholder, clicking away commits a modified input or drops an untouched one. `insertSelection` uses standard substring indexing. Tokens without `label` never appear in the menu.

#### Multiple insertion entries for one token family

When one token family has several useful insertion shapes - a bare wiki link `[[Target]]` and a labeled one `[[Target][Label]]` - register one entry per shape as flat siblings in the `tokens` array. Each entry carries its own disjoint `pattern` plus its own menu metadata, and shares `render`/`onFollow` with its siblings by function reference:

```javascript
const wikiRender = (raw) => ({ /* shared chip rendering, parses raw */ });

const tokens = [
    {
        name: 'wiki',
        // bare form only: excluding ']' and '|' from the inner class keeps
        // labeled forms out of this entry, making the two patterns disjoint
        pattern: '\\[\\[[^\\]\\|\n]+\\]\\]',
        label: 'Wiki link',
        menuHint: '[[·]]',
        insertText: '[[#target]]',
        insertSelection: { start: 2, end: 9 },
        render: wikiRender,
        onFollow: (raw, event) => { /* shared follow behavior */ }
    },
    {
        name: 'wikiLabel',
        // both labeled forms: [[Target][Label]] and [[Target|Label]]
        pattern: '\\[\\[[^\\]\\|\n]+(\\]\\[|\\|)[^\\]\\n]+\\]\\]',
        label: 'Wiki link with label',
        menuHint: '[[·][·]]',
        insertText: '[[#target][Label]]',
        insertSelection: { start: 2, end: 9 },
        render: wikiRender,
        onFollow: (raw, event) => { /* shared follow behavior */ }
    }
];
```

Disjointness is what makes this predictable: every token text matches exactly one pattern, so chip identity is unambiguous no matter how the text got there. Behavior always derives from the text - chips round-trip through Markdown and remember nothing about how they were inserted - so entries of one family normally share `render`/`onFollow`, whose `raw` argument already tells the forms apart. Editing a chip validates against all token patterns, so morphing one form into another (`[[#a]]` → `[[#a][b]]`) keeps the chip and re-forms it as the matching entry; text matching no pattern unwraps to plain text. At editor creation the plugin warns in the console when a menu item's `insertText` matches zero patterns (the insertion would never form a chip) or several (ambiguous identity), so misconfiguration surfaces at authoring time instead of in the browser.

Tokens are masked in the source before parsing and restored after it, so no markdown rule - including autolinking and reference-link resolution - ever sees or corrupts their internals; inside code and HTML the mask restores verbatim, so code spans, code blocks, math, and raw HTML never produce chips. A token written inside math is part of the formula. Tokens round-trip byte for byte; typing the closing bracket completes a token in the visual editor. Pasted Markdown is masked before parsing the same way, and programmatically inserted token text forms chips after insertion. A chip shows the rendered text without pill styling; hover or click opens the popup (copy, follow, edit raw text, remove keeping the label).

### Math

With `math: true`, inline math shows typeset and switches to its LaTeX source while the cursor is inside; a math block shows a source box with a live preview. Typing `$x^2$` creates inline math as soon as the closing `$` arrives; typing `$$` on an empty line creates a math block. While you type, faint hints teach both shortcuts at the point where you need them: a lone `$` at the start of a line hints that a second `$` starts block math, and an unclosed `$expression` hints that closing with `$` makes inline math. The hints are presentation-only and never become part of the text. Bad LaTeX shows the same error style as the View renderer. The editor derives its math rule at runtime from `jPulse.markdown.math`, so editing and rendering always agree.

### Keys and links

- %DYNAMIC{kbd keys="ctrl+b"}% bold, %DYNAMIC{kbd keys="ctrl+i"}% italic, %DYNAMIC{kbd keys="ctrl+k"}% link, plus Markdown typing shortcuts
- %DYNAMIC{kbd keys="ctrl+s"}% / %DYNAMIC{kbd keys="ctrl+enter"}% call `onSave`, %DYNAMIC{kbd keys="esc"}% calls `onCancel`
- %DYNAMIC{kbd keys="ctrl"}%-click follows a link or token; a plain click places the cursor

## Known limitations

- **Reference-style links** (`[text][id]` with `[id]: url` definitions) do not survive: the parser resolves them to inline links and drops the definition lines. Inline links are unaffected.
- Literal square brackets that are not valid tokens may be serialized with backslash escapes. This is intentional: the escapes keep plain bracket text from being reinterpreted as Markdown links or token syntax on the next load.
- Link creation asks for the URL in a small prompt; existing links are edited in place.
- Out of scope: image upload and editing, real-time co-editing, equation numbering and mhchem, syntax highlighting in code blocks.

## Plugin releases

- **1.0.6, W-296, 2026-12-14 - License release**: the plugin ships its own LICENSE file with the verbatim MariaDB Business Source License 1.1 text, a per-plugin Licensed Work parameter, Change Date 2030-01-01 converting to AGPL v3.0 (per version, with the canonical 4-year backstop), and the usage-reporting addendum as additional terms. `package.json` carries SPDX `BUSL-1.1`; `@license` source headers updated. No product change.
- **1.0.5, W-287, 2026-12-13 - Bugfix release**: slash-menu hint column is left-aligned again - the 1.0.4 fix for wrapping multi-character hints removed the fixed column width that had been silently providing the alignment, so hints read as a ragged right-justified column. The column width is now computed per render from the widest visible hint in exact `ch` units (hints are monospace) and applied as a CSS custom property: table-column alignment, sized exactly to the widest hint (`[[·][·]]` fits, `#` does not waste space), re-sized when filtering narrows the visible set. Requires jPulse >= 2.0.28.
- **1.0.4, W-286, 2026-12-13 - Feature release**: toolbar tooltips and heading-menu shortcut labels render through the framework's `jPulse.device.kbdLabel()` API - same appearance as before (macOS glyphs, localized modifier names in the user's UI language), but the plugin no longer carries its own OS detection, glyph maps, or translation embeds, and shortcut rendering has a single home in the framework. Multiple slash-menu insertion entries for one token family: register flat sibling tokens with disjoint patterns and per-entry insertion metadata, sharing `render`/`onFollow` by reference, so e.g. `/wiki` inserts `[[#target]]` and `/wiki label` inserts `[[#target][Label]]` (recipe in `docs/README.md`). Three robustness fixes ride along: pinned creation locates the inserted chip by value, so insertion text claimed by a sibling pattern still opens the pinned editor; editing a chip validates against all token patterns, so morphing one form into another (`[[#a]]` into `[[#a][b]]`) keeps the chip and re-forms it as the matching entry instead of unwrapping; and a menu item whose `insertText` matches zero or several patterns warns in the console at editor creation instead of failing silently in the browser. UX polish: the pinned creation editor now overlays the chip itself - the insertion point is where the user is looking, same as the math textarea - while the edit-time popup with copy/follow/edit/remove controls stays above the chip; and the slash-menu hint column sizes to its widest hint instead of wrapping multi-character hints like `[[·][·]]`. Requires jPulse >= 2.0.28.
- **1.0.3, W-284, 2026-12-13 - Feature release**: custom inline tokens become discoverable and insertable through the slash command menu: a token opts in with a caller-localized `label` plus optional `keywords`, `menuHint`, `section`, `insertText`, and `insertSelection` metadata, so e.g. `/wiki` inserts a valid placeholder token and opens the token editor pinned with the editable target preselected - Enter commits, Escape removes the placeholder, clicking away commits a modified input or drops an untouched one. Strikethrough support: typing `~~text~~` converts at the closing delimiter and a strike toolbar button joins bold and italic. Selecting text and pasting a URL wraps the text in a link instead of replacing it. The token popup actions (copy, edit, remove) are now localized through the plugin's translation files instead of hard-coded English. Requires jPulse >= 2.0.27.
- **1.0.2, W-283, 2026-12-13 - Feature release**: Notion-style slash command menu - typing `/` on an empty line opens a filterable menu of block types (math block, code block, table with a keyboard-driven grid-size picker, quote, divider, headings, lists) that shares its command implementations with the toolbar and reuses the empty query block instead of leaving a blank paragraph behind. Contextual math typing hints teach the `$` shortcuts at the point of need: a lone `$` hints at block math, an unclosed `$expr` hints that closing with `$` makes inline math, fading out after the first two typed characters. Editor tables now mirror the markdown renderer with zebra rows and vertical separators, and the divider is clearly visible. Keyboard containment fix: keys handled inside embedded editors (inline math input, token popup, link dialog, table picker) no longer bubble to the outer editor, so Escape in the inline math input closes the input instead of triggering the host cancel flow and a spurious unsaved-changes dialog. Requires jPulse >= 2.0.27.
- **1.0.1, W-282, 2026-12-12 - Bugfix release**: custom token typing completion works for multi-alternative patterns, pasted and programmatically inserted token text forms chips in normal text, the visual editor honors `placeholder`, inline math typing completion works, and editor save/cancel keys no longer bubble to host-page handlers. Requires jPulse >= 2.0.27 for contenteditable-safe dialog keyboard handling. The generated bundle no longer embeds source-header or license-comment blocks; package license texts remain in `licenses/`.
- **1.0.0, W-280, 2026-12-11 - Initial release**: WYSIWYG editor for Markdown with Markdown storage. Milkdown bundle served locally (no CDN), Vue and KaTeX shared from the framework, custom inline tokens, block-by-block minimal-diff save, visual or Markdown mode per plugin default and per user choice. Requires jPulse >= 2.0.26.

<!-- EOF plugins/edit-markdown/docs/README.md -->
