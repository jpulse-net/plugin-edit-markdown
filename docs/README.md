# jPulse Docs / Installed Plugins / Edit Markdown Plugin v1.0.3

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

Sites decide where the editor appears; the plugin itself only provides the component. Where a site uses it, users get either the visual editor or a plain Markdown textarea, and can switch with the `</>` button without losing text. Editing works with the toolbar, the usual keyboard shortcuts (Ctrl/Cmd+B bold, Ctrl/Cmd+I italic, Ctrl/Cmd+K link), or Markdown typing shortcuts (`## ` for a heading, `- ` for a list, three backticks for a code block, `~~text~~` for strikethrough). Selecting text and pasting a URL turns the text into a link instead of replacing it. Typing `/` at the start of an empty line opens a command menu of block types - math block, code block, table with a grid-size picker, quote, divider, headings, and lists - filtered as you type and applied with Enter or a click. Math is edited in its LaTeX source with a typeset preview. Hovering or clicking a link or token chip opens a small popup above it: copy the target, follow it (the target text is the link - anchors stay in the tab, everything else opens a new tab), edit the raw text, or remove the link while keeping its label. Ctrl/Cmd+click follows a link or chip directly without the popup.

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

`mode: 'auto'` asks the plugin to decide: the user's setting when the admin allows user choice and the user picked one, otherwise the site default from the plugin config. A call site can force `'visual'` or `'markdown'`. The `</>` toggle at the end of the toolbar switches the instance without touching the setting.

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

Tokens are masked in the source before parsing and restored after it, so no markdown rule - including autolinking and reference-link resolution - ever sees or corrupts their internals; inside code and HTML the mask restores verbatim, so code spans, code blocks, math, and raw HTML never produce chips. A token written inside math is part of the formula. Tokens round-trip byte for byte; typing the closing bracket completes a token in the visual editor. Pasted Markdown is masked before parsing the same way, and programmatically inserted token text forms chips after insertion. A chip shows the rendered text without pill styling; hover or click opens the popup (copy, follow, edit raw text, remove keeping the label).

### Math

With `math: true`, inline math shows typeset and switches to its LaTeX source while the cursor is inside; a math block shows a source box with a live preview. Typing `$x^2$` creates inline math as soon as the closing `$` arrives; typing `$$` on an empty line creates a math block. While you type, faint hints teach both shortcuts at the point where you need them: a lone `$` at the start of a line hints that a second `$` starts block math, and an unclosed `$expression` hints that closing with `$` makes inline math. The hints are presentation-only and never become part of the text. Bad LaTeX shows the same error style as the View renderer. The editor derives its math rule at runtime from `jPulse.markdown.math`, so editing and rendering always agree.

### Keys and links

- Mod+B bold, Mod+I italic, Mod+K link, plus Markdown typing shortcuts
- Mod+S / Mod+Enter call `onSave`, Escape calls `onCancel`
- Mod+click (Cmd on Mac, Ctrl elsewhere) follows a link or token; a plain click places the cursor

## Known limitations

- **Reference-style links** (`[text][id]` with `[id]: url` definitions) do not survive: the parser resolves them to inline links and drops the definition lines. Inline links are unaffected.
- Literal square brackets that are not valid tokens may be serialized with backslash escapes. This is intentional: the escapes keep plain bracket text from being reinterpreted as Markdown links or token syntax on the next load.
- Link creation asks for the URL in a small prompt; existing links are edited in place.
- Out of scope: image upload and editing, real-time co-editing, equation numbering and mhchem, syntax highlighting in code blocks.

## Plugin releases

- **1.0.3, W-284, 2026-12-13 - Feature release**: custom inline tokens become discoverable and insertable through the slash command menu: a token opts in with a caller-localized `label` plus optional `keywords`, `menuHint`, `section`, `insertText`, and `insertSelection` metadata, so e.g. `/wiki` inserts a valid placeholder token and opens the token editor pinned with the editable target preselected - Enter commits, Escape removes the placeholder, clicking away commits a modified input or drops an untouched one. Strikethrough support: typing `~~text~~` converts at the closing delimiter and a strike toolbar button joins bold and italic. Selecting text and pasting a URL wraps the text in a link instead of replacing it. The token popup actions (copy, edit, remove) are now localized through the plugin's translation files instead of hard-coded English. Requires jPulse >= 2.0.27.
- **1.0.2, W-283, 2026-12-13 - Feature release**: Notion-style slash command menu - typing `/` on an empty line opens a filterable menu of block types (math block, code block, table with a keyboard-driven grid-size picker, quote, divider, headings, lists) that shares its command implementations with the toolbar and reuses the empty query block instead of leaving a blank paragraph behind. Contextual math typing hints teach the `$` shortcuts at the point of need: a lone `$` hints at block math, an unclosed `$expr` hints that closing with `$` makes inline math, fading out after the first two typed characters. Editor tables now mirror the markdown renderer with zebra rows and vertical separators, and the divider is clearly visible. Keyboard containment fix: keys handled inside embedded editors (inline math input, token popup, link dialog, table picker) no longer bubble to the outer editor, so Escape in the inline math input closes the input instead of triggering the host cancel flow and a spurious unsaved-changes dialog. Requires jPulse >= 2.0.27.
- **1.0.1, W-282, 2026-12-12 - Bugfix release**: custom token typing completion works for multi-alternative patterns, pasted and programmatically inserted token text forms chips in normal text, the visual editor honors `placeholder`, inline math typing completion works, and editor save/cancel keys no longer bubble to host-page handlers. Requires jPulse >= 2.0.27 for contenteditable-safe dialog keyboard handling. The generated bundle no longer embeds source-header or license-comment blocks; package license texts remain in `licenses/`.
- **1.0.0, W-280, 2026-12-11 - Initial release**: WYSIWYG editor for Markdown with Markdown storage. Milkdown bundle served locally (no CDN), Vue and KaTeX shared from the framework, custom inline tokens, block-by-block minimal-diff save, visual or Markdown mode per plugin default and per user choice. Requires jPulse >= 2.0.26.

<!-- EOF plugins/edit-markdown/docs/README.md -->
