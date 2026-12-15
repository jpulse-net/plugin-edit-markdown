/**
 * @name            jPulse Framework / Plugins / Edit-Markdown / Bin / Src / Editor
 * @tagline         Editor assembly on Milkdown CrepeBuilder
 * @description     createVisualEditor: Crepe with trimmed features, jPulse markdown
 *                  dialect plugins, node views, and the getText/setText/isDirty adapter
 * @file            plugins/edit-markdown/bin/src/editor.js
 * @version         1.0.6
 * @release         2026-12-14
 * @repository      https://github.com/jpulse-net/plugin-edit-markdown
 * @author          jPulse Team, https://jpulse.net
 * @copyright       2026 Peter Thoeny, https://twiki.org & https://github.com/peterthoeny/
 * @license         BUSL-1.1
 * @genai           90%, Devin, SWE-2.1
 */

import { CrepeBuilder } from '@milkdown/crepe/builder';
import { table } from '@milkdown/crepe/feature/table';
import { listItem } from '@milkdown/crepe/feature/list-item';
import { linkTooltip } from '@milkdown/crepe/feature/link-tooltip';
import { placeholder } from '@milkdown/crepe/feature/placeholder';
import { remarkStringifyOptionsCtx, editorViewCtx, parserCtx, schemaCtx, editorViewOptionsCtx } from '@milkdown/kit/core';
import { $remark, $inputRule, $view, $prose, replaceAll, getMarkdown } from '@milkdown/kit/utils';
import { isTextOnlySlice } from '@milkdown/kit/prose';
import { InputRule } from '@milkdown/kit/prose/inputrules';
import { Fragment, DOMParser, DOMSerializer } from '@milkdown/kit/prose/model';
import { Plugin, PluginKey, TextSelection } from '@milkdown/kit/prose/state';
import { toggleMark, setBlockType, wrapIn, lift } from '@milkdown/kit/prose/commands';
import { wrapInList, sinkListItem, liftListItem } from '@milkdown/kit/prose/schema-list';

import {
    maskMath,
    mathRestorePluginFactory,
    maskTokens,
    tokenRestorePluginFactory,
    breaksPlugin,
    mathGuardHandlers,
    minimalSave
} from './markdown-dialect.js';
import {
    mathInlineSchema,
    mathBlockSchema,
    jpTokenSchema,
    mathInlineView,
    mathBlockView,
    mathInlineViews,
    mathBlockViews,
    mathSource
} from './nodes.js';
import { createSlashMenuPlugin } from './slash-menu.js';
import { createMathHintsPlugin } from './math-hints.js';

const OUTPUT_STYLE = {
    bullet: '-',
    emphasis: '*',
    strong: '*',
    fence: '`',
    fences: true,
    rule: '-',
    listItemIndent: 'one',
    tightDefinitions: true,
    tableCellPadding: false
};

function tokenSource(pattern) {
    return pattern instanceof RegExp ? pattern.source : String(pattern);
}

function compileTokenDefs(tokens) {
    const compiled = [];
    for (const token of tokens || []) {
        if (!token || !token.name || !token.pattern) {
            continue;
        }
        const source = tokenSource(token.pattern);
        try {
            compiled.push({
                name: token.name,
                source,
                inputRe: new RegExp('(?:' + source + ')$'),
                scanRe: new RegExp(source, 'g')
            });
        } catch (e) {
            // Invalid host-supplied patterns are ignored, same as invalid input rules before
        }
    }
    return compiled;
}

function dispatchPasteSlice(view, slice) {
    const node = isTextOnlySlice(slice);
    if (node) {
        view.dispatch(view.state.tr.replaceSelectionWith(node, true));
        return true;
    }
    try {
        view.dispatch(view.state.tr.replaceSelection(slice));
        return true;
    } catch (e) {
        return false;
    }
}

function tokenMatchesInText(text, tokenDefs) {
    const chosen = [];
    for (const token of tokenDefs) {
        token.scanRe.lastIndex = 0;
        let match;
        while ((match = token.scanRe.exec(text)) !== null) {
            if (!match[0]) {
                token.scanRe.lastIndex++;
                continue;
            }
            const start = match.index;
            const end = start + match[0].length;
            const overlaps = chosen.some((item) => start < item.end && end > item.start);
            if (!overlaps) {
                chosen.push({ start, end, raw: match[0], name: token.name });
            }
        }
    }
    return chosen.sort((a, b) => b.start - a.start);
}

function insertedRanges(transactions, docSize) {
    const ranges = [];
    transactions.forEach((tr, trIndex) => {
        if (!tr.docChanged) {
            return;
        }
        tr.steps.forEach((step, stepIndex) => {
            const stepMap = tr.mapping.maps[stepIndex];
            if (!stepMap) {
                return;
            }
            stepMap.forEach((oldStart, oldEnd, newStart, newEnd) => {
                if (newEnd <= newStart) {
                    return;
                }
                let start = newStart;
                let end = newEnd;
                for (let i = stepIndex + 1; i < tr.steps.length; i++) {
                    start = tr.mapping.maps[i].map(start, 1);
                    end = tr.mapping.maps[i].map(end, -1);
                }
                for (let i = trIndex + 1; i < transactions.length; i++) {
                    start = transactions[i].mapping.map(start, 1);
                    end = transactions[i].mapping.map(end, -1);
                }
                start = Math.max(0, Math.min(docSize, start));
                end = Math.max(0, Math.min(docSize, end));
                if (end > start) {
                    ranges.push({ start, end });
                }
            });
        });
    });
    ranges.sort((a, b) => a.start - b.start);
    const merged = [];
    for (const range of ranges) {
        const last = merged[merged.length - 1];
        if (last && range.start <= last.end) {
            last.end = Math.max(last.end, range.end);
        } else {
            merged.push({ ...range });
        }
    }
    return merged;
}

const tokenScanKey = new PluginKey('jpTokenAutoForm');

/**
 * Create a visual markdown editor in the given element.
 * @param {HTMLElement} root - Host element
 * @param {Object} options - value, breaks, math, tokens, readOnly, placeholder, toolbarButtons, onChange
 * @returns {Promise<Object>} Handle with getText, setText, isDirty, destroy, crepe, dialect
 */
export async function createVisualEditor(root, options = {}) {
    const value = typeof options.value === 'string' ? options.value : '';
    const useBreaks = options.breaks === true;
    const useMath = options.math === true;
    const tokens = Array.isArray(options.tokens) ? options.tokens : [];

    // Mutable per-editor dialect state. The unified plugins read originals and tokens
    // from here at parse time, so setText can re-mask before re-parsing.
    const dialect = {
        originals: [],
        tokenOriginals: [],
        tokens,
        breaks: useBreaks,
        math: useMath
    };

    const tokenDefs = compileTokenDefs(tokens);

    // Dev-time validation of slash-menu insertion templates: an insertText that
    // matches no token pattern never forms a chip (the pinned popup silently
    // never opens), and one matching several patterns has ambiguous identity.
    // Both are authoring mistakes that otherwise surface only in the browser
    for (const token of tokens) {
        if (!token || !token.label || typeof token.insertText !== 'string' || !token.insertText) {
            continue;
        }
        let matchCount = 0;
        for (const def of tokenDefs) {
            if (new RegExp('^(?:' + def.source + ')$').test(token.insertText)) {
                matchCount++;
            }
        }
        if (matchCount === 0 && typeof console !== 'undefined' && typeof console.warn === 'function') {
            console.warn('edit-markdown: token "' + token.name + '" insertText ' + JSON.stringify(token.insertText)
                + ' matches no token pattern; the slash-menu insertion will not form a chip');
        } else if (matchCount > 1 && typeof console !== 'undefined' && typeof console.warn === 'function') {
            console.warn('edit-markdown: token "' + token.name + '" insertText ' + JSON.stringify(token.insertText)
                + ' matches ' + matchCount + ' token patterns; the chip identity is ambiguous (first match wins)');
        }
    }

    const maskMarkdown = (text) => {
        const mathMasked = maskMath(text, useMath);
        const tokenMasked = maskTokens(mathMasked.text, tokens);
        return {
            text: tokenMasked.text,
            mathOriginals: mathMasked.originals,
            tokenOriginals: tokenMasked.originals
        };
    };
    const setDialectOriginals = (mathOriginals, tokenOriginals) => {
        dialect.originals.length = 0;
        dialect.originals.push(...mathOriginals);
        dialect.tokenOriginals.length = 0;
        dialect.tokenOriginals.push(...tokenOriginals);
    };

    const initialMasked = maskMarkdown(value);
    setDialectOriginals(initialMasked.mathOriginals, initialMasked.tokenOriginals);

    const builder = new CrepeBuilder({ root, defaultValue: initialMasked.text });

    builder.addFeature(listItem, {});
    builder.addFeature(linkTooltip, {});
    builder.addFeature(table, {});
    if (typeof options.placeholder === 'string' && options.placeholder) {
        builder.addFeature(placeholder, { text: options.placeholder, mode: 'doc' });
    }
    // No crepe toolbar feature: the plugin jpulse-common.js renders the one
    // small toolbar row per the W-280 spec

    const mathRestore = $remark('jpMathRestore', () => mathRestorePluginFactory(dialect.originals));
    // The factory reads the array identity at plugin creation; keep the SAME array
    // object and mutate its contents on setText (see setText below)
    const tokenize = $remark('jpTokenize', () => tokenRestorePluginFactory(dialect.tokenOriginals));
    const breaksRemark = $remark('jpBreaks', () => (dialect.breaks ? breaksPlugin : () => {}));

    builder.editor
        .config((ctx) => {
            ctx.update(remarkStringifyOptionsCtx, (prev) => {
                const handlers = {
                    ...(prev.handlers || {}),
                    inlineMath: (node) => node.value,
                    math: (node) => node.value,
                    jpToken: (node) => node.value,
                    ...mathGuardHandlers(prev.handlers || {})
                };
                if (dialect.breaks) {
                    handlers.break = () => '\n';
                }
                return {
                    ...prev,
                    ...OUTPUT_STYLE,
                    handlers
                };
            });
        })
        .config((ctx) => {
            if (options.readOnly) {
                // readOnly is applied after creation via setReadonly
            }
        })
        .use(mathRestore)
        .use(tokenize)
        .use(breaksRemark)
        .use(mathInlineSchema)
        .use(mathBlockSchema)
        .use(jpTokenSchema)
        .use($view(mathInlineSchema.node, () => mathInlineView))
        .use($view(mathBlockSchema.node, () => mathBlockView))
        .use($view(jpTokenSchema.node, () => (node, view, getPos) => {
            // Resolved per editor so token render functions are the ones passed to create
            return jpTokenViewWithTokens(dialect.tokens, (options.strings || {}).tokenPopup)(node, view, getPos);
        }));

    // Plain-text paste goes through the markdown parser in crepe's clipboard plugin.
    // Mask math and custom tokens before that parse, exactly as on load; otherwise
    // pasted markdown tokenizes brackets and emphasis inside token labels instead of
    // reconstructing the atom nodes. A direct editor-view prop is needed because
    // prosemirror gives direct props precedence over the clipboard plugin's prop;
    // returning false falls through to the plugin for HTML, files, and code blocks.
    const parseMaskedMarkdown = (text, parser) => {
        const previousMath = dialect.originals.slice();
        const previousTokens = dialect.tokenOriginals.slice();
        const maskedNow = maskMarkdown(text);
        setDialectOriginals(maskedNow.mathOriginals, maskedNow.tokenOriginals);
        try {
            return parser(maskedNow.text);
        } finally {
            setDialectOriginals(previousMath, previousTokens);
        }
    };

    builder.editor.config((ctx) => {
        ctx.update(editorViewOptionsCtx, (prev) => ({
            ...prev,
            handlePaste: (view, event) => {
                const clipboardData = event.clipboardData;
                const editable = view.props.editable ? view.props.editable(view.state) : true;
                if (!editable || !clipboardData) {
                    return false;
                }
                if (view.state.selection.$from.node().type.spec.code) {
                    return false;
                }
                const text = clipboardData.getData('text/plain');
                const html = clipboardData.getData('text/html');
                if (!text || html || clipboardData.getData('vscode-editor-data')) {
                    return false;
                }
                // URL pasted over a non-empty selection wraps the selected text in a
                // link instead of replacing it, the standard modern-editor behavior.
                // Strict scheme matching only: no www. guessing. Inside inline code
                // the mark cannot apply, so the paste falls through as plain text
                const trimmed = text.trim();
                if (!view.state.selection.empty && /^https?:\/\/\S+$/.test(trimmed)) {
                    const mark = view.state.schema.marks.link;
                    const inCode = view.state.selection.$from.marks().some((m) => m.type.spec.code);
                    if (mark && !inCode) {
                        const { from, to } = view.state.selection;
                        view.dispatch(view.state.tr.addMark(from, to, mark.create({ href: trimmed })).scrollIntoView());
                        return true;
                    }
                }
                const parser = ctx.get(parserCtx);
                const schema = ctx.get(schemaCtx);
                const doc = parseMaskedMarkdown(text, parser);
                if (!doc || typeof doc === 'string') {
                    return false;
                }
                const dom = DOMSerializer.fromSchema(schema).serializeFragment(doc.content);
                const slice = DOMParser.fromSchema(schema).parseSlice(dom);
                return dispatchPasteSlice(view, slice);
            }
        }));
    });

    // Typing completion for inline math: $x$ then space. Uses the W-278 opening context
    // loosely; the authoritative check happens on the next load through findSpans.
    // nodeRule cannot be used here: its first capture group is the node-content
    // convention, while this regex uses group 1 for the opening-context prefix.
    const mathInlineInputRule = $inputRule((ctx) => new InputRule(
        /(^|[^\p{L}\p{N}\\$])\$([^\s$](?:[^$]*[^\s$])?)\$$/u,
        (state, match, start, end) => {
            const type = mathInlineSchema.type(ctx);
            if (!type) {
                return null;
            }
            const tex = match[2] || '';
            const node = type.createAndFill({ tex, value: mathSource(tex, false, false), display: false });
            if (!node) {
                return null;
            }
            const prefixLength = (match[1] || '').length;
            return state.tr.replaceRangeWith(start + prefixLength, end, node);
        }
    ));

    const mathBlockInputRule = $inputRule((ctx) => new InputRule(/^\$\$$/, (state, match, start, end) => {
        const type = mathBlockSchema.type(ctx);
        if (!type) {
            return null;
        }
        const $start = state.doc.resolve(start);
        const parent = $start.parent;
        // Only a textblock consisting of exactly '$$' converts; a $$ inside a
        // longer line is literal text. Validate by position, not content: the
        // triggering keystrokes may arrive in one batched input event (fast
        // typing, some input methods), so the document-side portion of the
        // match can be empty or partial. The match must span the whole textblock
        if (!parent.isTextblock || start !== $start.start() || end !== $start.end()) {
            return null;
        }
        const before = $start.before($start.depth);
        const after = $start.after($start.depth);
        const node = type.create({ tex: '', value: mathSource('', true, true) });
        const content = [node];
        // Always append an empty paragraph so there is a way to type below the block
        if (state.schema.nodes.paragraph) {
            content.push(state.schema.nodes.paragraph.create());
        }
        let tr;
        try {
            tr = state.tr.replaceWith(before, after, Fragment.from(content));
        } catch (e) {
            // Position does not allow a block atom (deeply nested context)
            return null;
        }
        try {
            const caret = Math.min(before + node.nodeSize + 1, tr.doc.content.size);
            tr = tr.setSelection(TextSelection.near(tr.doc.resolve(caret), 1)).scrollIntoView();
        } catch (e) {
            // no valid text position; the block alone still stands
        }
        // Focus the source textarea once the node view exists. The dispatch happens
        // after this handler returns; node views are created synchronously with it
        setTimeout(() => {
            for (const rec of mathBlockViews) {
                let pos = null;
                try {
                    pos = typeof rec.getPos === 'function' ? rec.getPos() : null;
                } catch (e) {
                    pos = null;
                }
                if (pos === before) {
                    rec.dom.dispatchEvent(new CustomEvent('plg-emd-math-edit'));
                    break;
                }
            }
        }, 0);
        return tr;
    }));

    // Typing completion for strikethrough: ~~x~~ converts at the closing ~~.
    // Same shape as the inline math rule: group 1 is the opening-context prefix,
    // group 2 the content, so a plain InputRule is required rather than nodeRule
    const strikeInputRule = $inputRule((ctx) => new InputRule(
        /(^|[^\p{L}\p{N}\\~])~~([^\s~](?:[^~]*[^\s~])?)~~$/u,
        (state, match, start, end) => {
            const mark = state.schema.marks.strike_through;
            if (!mark) {
                return null;
            }
            const content = match[2] || '';
            if (!content) {
                return null;
            }
            const prefixLength = (match[1] || '').length;
            const textNode = state.schema.text(content, [mark.create()]);
            return state.tr.replaceRangeWith(start + prefixLength, end, textNode);
        }
    ));

    builder.editor.use(mathInlineInputRule).use(mathBlockInputRule).use(strikeInputRule);

    // ArrowUp/ArrowDown onto a math atom: prosemirror vertical movement resolves a
    // text position and skips inline atoms entirely, so math was unreachable by
    // vertical arrows. Scan the live node views for a math whose rendered box is
    // on the adjacent line under the caret column and enter edit mode there, with
    // the input caret at the horizontally matching character
    const mathVerticalNav = $prose(() => new Plugin({
        key: new PluginKey('jpMathVerticalNav'),
        props: {
            handleKeyDown(view, event) {
                if ((event.key !== 'ArrowUp' && event.key !== 'ArrowDown')
                    || event.ctrlKey || event.metaKey || event.altKey) {
                    return false;
                }
                const sel = view.state.selection;
                if (!sel.empty) {
                    return false;
                }
                let coords;
                try {
                    coords = view.coordsAtPos(sel.from);
                } catch (e) {
                    return false;
                }
                if (!coords) {
                    return false;
                }
                const caretHeight = Math.max(1, coords.bottom - coords.top);
                const x = coords.left;
                const up = event.key === 'ArrowUp';
                let best = null;
                let bestRect = null;
                for (const rec of mathInlineViews) {
                    if (!view.dom.contains(rec.dom)) {
                        continue;
                    }
                    const rect = rec.dom.getBoundingClientRect();
                    if (!rect || (rect.width === 0 && rect.height === 0)) {
                        continue;
                    }
                    // The caret column must overlap the math box horizontally
                    if (x < rect.left - 4 || x > rect.right + 4) {
                        continue;
                    }
                    if (up) {
                        // Strictly above, and not farther than roughly one line:
                        // a math several lines up must not capture the arrow
                        const gap = coords.top - rect.bottom;
                        if (gap < -2 || gap > caretHeight) {
                            continue;
                        }
                        if (!bestRect || rect.bottom > bestRect.bottom) {
                            best = rec;
                            bestRect = rect;
                        }
                    } else {
                        const gap = rect.top - coords.bottom;
                        if (gap < -2 || gap > caretHeight) {
                            continue;
                        }
                        if (!bestRect || rect.top < bestRect.top) {
                            best = rec;
                            bestRect = rect;
                        }
                    }
                }
                if (!best) {
                    return false;
                }
                event.preventDefault();
                const fraction = bestRect.width > 0
                    ? Math.min(1, Math.max(0, (x - bestRect.left) / bestRect.width))
                    : 0;
                best.dom.dispatchEvent(new CustomEvent('plg-emd-math-edit'));
                const input = best.dom.querySelector('input');
                if (input) {
                    const index = Math.round(fraction * input.value.length);
                    input.setSelectionRange(index, index);
                }
                return true;
            }
        }
    }));
    builder.editor.use(mathVerticalNav);

    // Slash command menu and math typing hints. The menu command reference is
    // mutable: runCommand only exists after the editor is created, but the menu
    // can only open through typing, which always happens after creation
    const slashCommands = {};
    const slashMenu = $prose(() => createSlashMenuPlugin({
        math: useMath,
        readOnly: options.readOnly === true,
        strings: (options.strings || {}).slashMenu,
        tokens,
        commands: slashCommands
    }));
    builder.editor.use(slashMenu);

    const mathHints = $prose(() => createMathHintsPlugin({
        enabled: useMath,
        readOnly: options.readOnly === true,
        strings: (options.strings || {}).mathHints
    }));
    builder.editor.use(mathHints);

    // Token completion input rule: finishing a pattern turns it into a token.
    // The end anchor must apply to the whole pattern, not only to the last
    // alternative: plain concatenation compiles formA|formB as formA|formB$.
    // nodeRule cannot be used either: it treats capture group 1 as the node
    // content and drops matches whose first alternation capture is empty.
    for (const token of tokenDefs) {
        const inputRule = $inputRule((ctx) => new InputRule(token.inputRe, (state, match, start, end) => {
            const type = jpTokenSchema.type(ctx);
            if (!type || !match[0]) {
                return null;
            }
            const node = type.createAndFill({ value: match[0], tokenName: token.name });
            if (!node) {
                return null;
            }
            return state.tr.replaceRangeWith(start, end, node);
        }));
        builder.editor.use(inputRule);
    }

    // Programmatic insertion is not an input-rule path. Scan only the inserted
    // ranges of each transaction and form tokens there; scanning the document at
    // large would re-tokenize escaped bracket text that was loaded intentionally.
    if (tokenDefs.length) {
        const tokenAutoForm = $prose((ctx) => new Plugin({
            key: tokenScanKey,
            appendTransaction: (transactions, oldState, newState) => {
                if (!transactions.some((tr) => tr.docChanged)
                    || transactions.every((tr) => tr.getMeta(tokenScanKey))) {
                    return null;
                }
                const type = jpTokenSchema.type(ctx);
                if (!type) {
                    return null;
                }
                const docSize = newState.doc.content.size;
                const ranges = insertedRanges(transactions, docSize);
                if (!ranges.length) {
                    return null;
                }
                const targets = new Map();
                for (const range of ranges) {
                    newState.doc.nodesBetween(range.start, range.end, (node, pos) => {
                        if (!node.isText) {
                            return true;
                        }
                        const nodeEnd = pos + node.nodeSize;
                        const from = Math.max(range.start, pos);
                        const to = Math.min(range.end, nodeEnd);
                        if (to <= from) {
                            return false;
                        }
                        if (!targets.has(pos)) {
                            targets.set(pos, { node, pos, ranges: [] });
                        }
                        targets.get(pos).ranges.push({ start: from - pos, end: to - pos });
                        return false;
                    });
                }
                if (!targets.size) {
                    return null;
                }
                let tr = null;
                const entries = Array.from(targets.values()).sort((a, b) => b.pos - a.pos);
                for (const target of entries) {
                    const $pos = newState.doc.resolve(target.pos);
                    let inCodeBlock = false;
                    for (let depth = $pos.depth; depth >= 0; depth--) {
                        if ($pos.node(depth).type.spec.code) {
                            inCodeBlock = true;
                            break;
                        }
                    }
                    if (inCodeBlock || target.node.marks.some((mark) => mark.type.spec.code)) {
                        continue;
                    }
                    const matches = tokenMatchesInText(target.node.text, tokenDefs)
                        .filter((match) => target.ranges.some((range) => match.start < range.end && match.end > range.start));
                    if (!matches.length) {
                        continue;
                    }
                    if (!tr) {
                        tr = newState.tr;
                    }
                    for (const match of matches) {
                        const node = type.create({ value: match.raw, tokenName: match.name });
                        tr.replaceWith(target.pos + match.start, target.pos + match.end, node);
                    }
                }
                if (tr && tr.docChanged) {
                    tr.setMeta(tokenScanKey, true);
                    return tr;
                }
                return null;
            }
        }));
        builder.editor.use(tokenAutoForm);
    }

    if (options.readOnly) {
        builder.setReadonly(true);
    }

    await builder.create();

    const state = {
        baseline: value,
        destroyed: false
    };

    const rawMarkdown = () => builder.getMarkdown();

    const handle = {
        crepe: builder,
        dialect,

        /**
         * Prosemirror view (for tests and advanced integrations)
         */
        get view() {
            return builder.editor.action((ctx) => ctx.get(editorViewCtx));
        },

        /**
         * Serialized markdown with block-by-block minimal diff against the baseline
         */
        getText: () => {
            const raw = rawMarkdown();
            return minimalSave(state.baseline, raw, { breaks: dialect.breaks });
        },

        /**
         * Raw serializer output, no minimal diff (for tests and debugging)
         */
        getRawText: () => rawMarkdown(),

        /**
         * Replace the document; the new text becomes the baseline (not dirty)
         */
        setText: (md) => {
            const text = typeof md === 'string' ? md : '';
            const maskedNow = maskMarkdown(text);
            setDialectOriginals(maskedNow.mathOriginals, maskedNow.tokenOriginals);
            builder.editor.action(replaceAll(maskedNow.text, true));
            state.baseline = text;
        },

        isDirty: () => rawMarkdown() !== initialRaw,

        destroy: () => {
            if (!state.destroyed) {
                state.destroyed = true;
                builder.destroy();
            }
        }
    };

    const initialRaw = rawMarkdown();

    /**
     * Range of the parent textblock when it is empty and the collapsed cursor
     * sits in it. The slash menu deletes its query before running a command,
     * leaving exactly this shape; inserting after the block would strand an
     * empty paragraph above the inserted table or math block
     */
    const emptyTextblockRange = (st) => {
        const { $from } = st.selection;
        if (!st.selection.empty || $from.depth < 1) {
            return null;
        }
        const parent = $from.parent;
        if (!parent.isTextblock || parent.type.spec.code || parent.content.size !== 0) {
            return null;
        }
        try {
            return { before: $from.before($from.depth), after: $from.after($from.depth) };
        } catch (e) {
            return null;
        }
    };

    /**
     * Toolbar and slash-menu command runner. Names: heading, bold, italic, code,
     * strike, link, bulletList, orderedList, taskList, quote, codeBlock, table,
     * math, mathBlock, divider.
     * Returns true when the command applied. All prosemirror machinery stays
     * inside the bundle; the caller works with plain names
     */
    const runCommand = (name, args = {}) => {
        if (state.destroyed) {
            return false;
        }
        const view = handle.view;
        if (!view) {
            return false;
        }
        const schema = view.state.schema;
        let cmd = null;
        let skipFocus = false;
        switch (name) {
        case 'bold':
            cmd = schema.marks.strong && toggleMark(schema.marks.strong);
            break;
        case 'italic':
            cmd = schema.marks.emphasis && toggleMark(schema.marks.emphasis);
            break;
        case 'code':
            cmd = schema.marks.inlineCode && toggleMark(schema.marks.inlineCode);
            break;
        case 'strike':
            cmd = schema.marks.strike_through && toggleMark(schema.marks.strike_through);
            break;
        case 'heading':
            cmd = (st, dispatch) => {
                const { $from } = st.selection;
                const parent = $from.node($from.depth);
                const isHeading = parent && parent.type === schema.nodes.heading;
                if (typeof args.level === 'number') {
                    if (args.level > 0) {
                        // Explicit level from the dropdown; re-selecting the current
                        // level is a nop, Normal text does the reset
                        return setBlockType(schema.nodes.heading, { level: args.level })(st, dispatch);
                    }
                    // Level 0 is Normal text in the dropdown
                    return setBlockType(schema.nodes.paragraph)(st, dispatch);
                }
                const type = isHeading ? schema.nodes.paragraph : schema.nodes.heading;
                const attrs = isHeading ? {} : { level: 2 };
                return setBlockType(type, attrs)(st, dispatch);
            };
            break;
        case 'indent':
            cmd = (st, dispatch) => {
                if (schema.nodes.list_item && sinkListItem(schema.nodes.list_item)(st)) {
                    return sinkListItem(schema.nodes.list_item)(st, dispatch);
                }
                // Outside lists indent means a deeper quote level
                return schema.nodes.blockquote && wrapIn(schema.nodes.blockquote)(st, dispatch);
            };
            break;
        case 'outdent':
            cmd = (st, dispatch) => {
                if (schema.nodes.list_item && liftListItem(schema.nodes.list_item)(st)) {
                    return liftListItem(schema.nodes.list_item)(st, dispatch);
                }
                // Inside a quote lift out of it; at the top level this reverts to plain text
                return lift(st, dispatch);
            };
            break;
        case 'link':
            cmd = (st, dispatch) => {
                const mark = schema.marks.link;
                if (!mark) {
                    return false;
                }
                const { from, to, empty } = st.selection;
                const href = typeof args.href === 'string' ? args.href : '';
                if (!href) {
                    return false;
                }
                if (empty) {
                    // Nothing selected: insert the URL itself as the link text
                    if (dispatch) {
                        const textNode = st.schema.text(href, [mark.create({ href })]);
                        dispatch(st.tr.insert(from, textNode));
                    }
                    return true;
                }
                if (dispatch) {
                    dispatch(st.tr.addMark(from, to, mark.create({ href })));
                }
                return true;
            };
            break;
        case 'bulletList':
            cmd = schema.nodes.bullet_list && wrapInList(schema.nodes.bullet_list);
            break;
        case 'orderedList':
            cmd = schema.nodes.ordered_list && wrapInList(schema.nodes.ordered_list);
            break;
        case 'taskList':
            cmd = (st, dispatch) => {
                if (!schema.nodes.bullet_list) {
                    return false;
                }
                const ok = wrapInList(schema.nodes.bullet_list)(st, dispatch);
                if (ok && dispatch) {
                    // Mark the wrapped items as tasks (checked=false) unless they are already
                    const tr = view.state.tr;
                    let touched = false;
                    view.state.doc.nodesBetween(view.state.selection.from, view.state.selection.to, (node, pos) => {
                        if (node.type === schema.nodes.list_item && node.attrs.checked == null) {
                            tr.setNodeMarkup(pos, null, { ...node.attrs, checked: false });
                            touched = true;
                        }
                    });
                    if (touched) {
                        dispatch(tr);
                    }
                }
                return ok;
            };
            break;
        case 'quote':
            cmd = (st, dispatch) => {
                if (!schema.nodes.blockquote) {
                    return false;
                }
                // Toggle: inside a quote lift it out, plain text wraps into one
                const { $from } = st.selection;
                for (let depth = $from.depth; depth > 0; depth--) {
                    if ($from.node(depth).type === schema.nodes.blockquote) {
                        return lift(st, dispatch);
                    }
                }
                return wrapIn(schema.nodes.blockquote)(st, dispatch);
            };
            break;
        case 'codeBlock':
            cmd = (st, dispatch) => {
                if (!schema.nodes.code_block) {
                    return false;
                }
                const { $from } = st.selection;
                const parent = $from.node($from.depth);
                const toCode = !(parent && parent.type === schema.nodes.code_block);
                const type = toCode ? schema.nodes.code_block : schema.nodes.paragraph;
                const ok = setBlockType(type)(st, dispatch);
                if (ok && dispatch && toCode) {
                    // Chrome never paints a caret at the very start of pre content
                    // (browser bug, even for plain mouse clicks there). Move to the
                    // end of the code content, which is also where typing continues
                    const vstate = view.state;
                    const sel = vstate.selection;
                    const $f = sel.$from;
                    if (sel.empty && $f.parent.type === schema.nodes.code_block && $f.parentOffset === 0) {
                        try {
                            dispatch(vstate.tr.setSelection(TextSelection.create(vstate.doc, $f.end())));
                        } catch (e) {
                            // no valid end position, keep the start
                        }
                    }
                }
                return ok;
            };
            break;
        case 'table':
            cmd = (st, dispatch) => {
                const cols = Math.max(1, Math.min(10, args.cols || 2));
                const rows = Math.max(2, Math.min(11, (args.rows || 2) + 0));
                // Spreadsheet-style letters for headers, data cells start empty
                const header = '| ' + Array.from({ length: cols }, (v, i) => String.fromCharCode(65 + i)).join(' | ') + ' |';
                const sep = '| ' + Array.from({ length: cols }, () => '---').join(' | ') + ' |';
                const lines = ['', header, sep];
                for (let r = 1; r < rows; r++) {
                    lines.push('| ' + Array.from({ length: cols }, () => ' ').join(' | ') + ' |');
                }
                const parser = builder.editor.action((ctx) => ctx.get(parserCtx));
                const slice = parser(lines.join('\n') + '\n');
                if (!slice || !slice.content.childCount) {
                    return false;
                }
                if (dispatch) {
                    const range = args.replaceEmptyBlock ? emptyTextblockRange(st) : null;
                    if (range) {
                        // Slash-menu flow: the empty query block becomes the table
                        try {
                            dispatch(st.tr.replaceWith(range.before, range.after, slice.content).scrollIntoView());
                        } catch (e) {
                            return false;
                        }
                    } else {
                        // Insert after the current top-level block: replacing the selection
                        // would destroy the text the user had selected
                        const $from = st.selection.$from;
                        let pos = st.doc.content.size;
                        try {
                            if ($from.depth >= 1) {
                                pos = $from.after(1);
                            }
                        } catch (e) {
                            pos = st.doc.content.size;
                        }
                        const tr = st.tr.insert(pos, slice.content);
                        dispatch(tr.scrollIntoView());
                    }
                }
                return true;
            };
            break;
        case 'math':
            cmd = (st, dispatch) => {
                const type = schema.nodes.math_inline;
                if (!type) {
                    return false;
                }
                // Toggle, mirroring bold/italic: when the selection is a math atom
                // (node selection or exact span) or the collapsed cursor hugs one,
                // unwrap it back to plain tex text instead of piling on more atoms
                const unwrap = (pos, node) => {
                    if (!dispatch) {
                        return true;
                    }
                    const tex = node.attrs.tex || '';
                    const tr = st.tr.delete(pos, pos + node.nodeSize);
                    if (tex) {
                        tr.insertText(tex, pos);
                    }
                    dispatch(tr.scrollIntoView());
                    return true;
                };
                const sel = st.selection;
                if (sel.node && sel.node.type === type) {
                    return unwrap(sel.from, sel.node);
                }
                if (!sel.empty) {
                    const spanned = st.doc.nodeAt(sel.from);
                    if (spanned && spanned.type === type && sel.from + spanned.nodeSize === sel.to) {
                        return unwrap(sel.from, spanned);
                    }
                } else {
                    const { $from } = sel;
                    const pos = sel.from;
                    if ($from.nodeAfter && $from.nodeAfter.type === type) {
                        return unwrap(pos, $from.nodeAfter);
                    }
                    if ($from.nodeBefore && $from.nodeBefore.type === type) {
                        return unwrap(pos - $from.nodeBefore.nodeSize, $from.nodeBefore);
                    }
                }
                // Selected text becomes the initial tex instead of being dropped
                const tex = st.selection.empty ? '' : st.doc.textBetween(st.selection.from, st.selection.to, ' ');
                if (dispatch) {
                    const node = type.create({ tex, value: mathSource(tex, false, false), display: false });
                    const tr = st.tr.replaceSelectionWith(node);
                    dispatch(tr.scrollIntoView());
                    // Open the tex input on the new node deterministically: node views
                    // are created synchronously during dispatch, so the dom is already
                    // there. The document selection stays out of this entirely
                    let nodePos = null;
                    view.state.doc.descendants((candidate, pos) => {
                        if (nodePos === null && candidate.type === type && candidate.attrs.value === node.attrs.value) {
                            nodePos = pos;
                        }
                        return nodePos === null;
                    });
                    if (nodePos !== null) {
                        for (const rec of mathInlineViews) {
                            let pos = null;
                            try {
                                pos = typeof rec.getPos === 'function' ? rec.getPos() : null;
                            } catch (e) {
                                pos = null;
                            }
                            if (pos === nodePos) {
                                rec.dom.dispatchEvent(new CustomEvent('plg-emd-math-edit'));
                                break;
                            }
                        }
                    }
                }
                // The edit input owns the focus now; stealing it back to the
                // document would blur and destroy it in the same tick
                skipFocus = true;
                return true;
            };
            break;
        case 'mathBlock':
            cmd = (st, dispatch) => {
            // Block atom after the current top-level block (like the table):
            // replacing inline would be impossible inside a paragraph, replacing
            // the selection would destroy the text the user had selected
            const type = schema.nodes.math_block;
            if (!type) {
                return false;
            }
            const tex = st.selection.empty ? '' : st.doc.textBetween(st.selection.from, st.selection.to, ' ');
            if (dispatch) {
                const node = type.create({ tex, value: mathSource(tex, true, true) });
                const content = [node];
                if (schema.nodes.paragraph) {
                    content.push(schema.nodes.paragraph.create());
                }
                const fragment = Fragment.from(content);
                const range = args.replaceEmptyBlock ? emptyTextblockRange(st) : null;
                if (range) {
                    // Slash-menu flow: the empty query block becomes the math block
                    try {
                        dispatch(st.tr.replaceWith(range.before, range.after, fragment).scrollIntoView());
                    } catch (e) {
                        return false;
                    }
                } else {
                    const $from = st.selection.$from;
                    let pos = st.doc.content.size;
                    try {
                        if ($from.depth >= 1) {
                            pos = $from.after(1);
                        }
                    } catch (e) {
                        pos = st.doc.content.size;
                    }
                    try {
                        dispatch(st.tr.insert(pos, fragment).scrollIntoView());
                    } catch (e) {
                        return false;
                    }
                }
                // Focus the source textarea of the new block deterministically:
                // node views are created synchronously during dispatch
                let nodePos = null;
                view.state.doc.descendants((candidate, candPos) => {
                    if (nodePos === null && candidate.type === type && candidate.attrs.value === node.attrs.value) {
                        nodePos = candPos;
                    }
                    return nodePos === null;
                });
                if (nodePos !== null) {
                    for (const rec of mathBlockViews) {
                        let recPos = null;
                        try {
                            recPos = typeof rec.getPos === 'function' ? rec.getPos() : null;
                        } catch (e) {
                            recPos = null;
                        }
                        if (recPos === nodePos) {
                            rec.dom.dispatchEvent(new CustomEvent('plg-emd-math-edit'));
                            break;
                        }
                    }
                }
            }
            // The textarea owns focus now
            skipFocus = true;
            return true;
            };
            break;
        case 'divider':
            cmd = (st, dispatch) => {
                const type = schema.nodes.hr;
                if (!type) {
                    return false;
                }
                if (!dispatch) {
                    return true;
                }
                const node = type.create();
                const content = [node];
                // A trailing paragraph at the end of the document gives a way
                // to type below the rule; mid-document the following content
                // already offers text positions
                const range = args.replaceEmptyBlock ? emptyTextblockRange(st) : null;
                const insertPos = range ? null : (() => {
                    const $from = st.selection.$from;
                    try {
                        if ($from.depth >= 1) {
                            return $from.after(1);
                        }
                    } catch (e) {
                        // fall through to the document end
                    }
                    return st.doc.content.size;
                })();
                const endPos = range ? range.after : insertPos;
                if (endPos >= st.doc.content.size && schema.nodes.paragraph) {
                    content.push(schema.nodes.paragraph.create());
                }
                const fragment = Fragment.from(content);
                try {
                    if (range) {
                        dispatch(st.tr.replaceWith(range.before, range.after, fragment).scrollIntoView());
                    } else {
                        dispatch(st.tr.insert(insertPos, fragment).scrollIntoView());
                    }
                } catch (e) {
                    return false;
                }
                return true;
            };
            break;
        }
        if (!cmd) {
            return false;
        }
        const applied = cmd(view.state, view.dispatch.bind(view));
        if (!skipFocus) {
            view.focus();
            // Chrome often does not paint the caret after a programmatic
            // block-level conversion until the first keystroke. Re-asserting
            // the DOM selection a tick later forces the paint
            setTimeout(() => {
                if (state.destroyed) {
                    return;
                }
                const doc = view.dom.ownerDocument;
                const sel = doc.getSelection();
                if (!sel || !sel.isCollapsed || !view.dom.contains(sel.anchorNode)) {
                    return;
                }
                const node = sel.anchorNode;
                const offset = sel.anchorOffset;
                const range = doc.createRange();
                range.setStart(node, offset);
                range.collapse(true);
                sel.removeAllRanges();
                sel.addRange(range);
            }, 0);
        }
        return applied !== false;
    };

    /**
     * Slash-menu token insertion: insert the token's insertText at the cursor,
     * then open the resulting chip's popup editor in pinned creation mode with
     * the insertSelection range preselected. The auto-form scan runs inside the
     * insertion dispatch, so the jp_token node and its node view already exist
     * when the lookup happens. The lookup matches by value, not by token name:
     * the scan claims the text with whichever pattern matches first, which is
     * not necessarily the menu entry's own token when insertion templates of
     * one family overlap
     */
    const insertTokenAndPin = (tokenDef) => {
        const view = handle.view;
        if (!view || !tokenDef || typeof tokenDef.insertText !== 'string' || !tokenDef.insertText) {
            return false;
        }
        const text = tokenDef.insertText;
        const insertFrom = view.state.selection.from;
        view.dispatch(view.state.tr.insertText(text));
        let found = null;
        const scanTo = Math.min(view.state.doc.content.size, insertFrom + text.length + 2);
        view.state.doc.nodesBetween(Math.max(0, insertFrom - 1), scanTo, (node, pos) => {
            if (found) {
                return false;
            }
            if (node.type.name === 'jp_token' && node.attrs.value === text) {
                found = { pos };
                return false;
            }
            return true;
        });
        if (!found) {
            return true;
        }
        const dom = view.nodeDOM(found.pos);
        if (dom && typeof dom.dispatchEvent === 'function') {
            const sel = tokenDef.insertSelection || {};
            dom.dispatchEvent(new window.CustomEvent('jp-emd-token-create', {
                detail: {
                    selectStart: typeof sel.start === 'number' ? sel.start : 0,
                    selectEnd: typeof sel.end === 'number' ? sel.end : (typeof sel.start === 'number' ? sel.start : 0)
                }
            }));
        }
        return true;
    };

    handle.runCommand = runCommand;
    slashCommands.runCommand = runCommand;
    slashCommands.insertToken = insertTokenAndPin;

    /**
     * Closest textblock at the cursor: { type: 'heading', level } | { type: 'paragraph' } | null.
     * Drives the heading dropdown label in the toolbar
     */
    handle.getActiveBlock = () => {
        const view = handle.view;
        if (!view) {
            return null;
        }
        const { $from } = view.state.selection;
        for (let depth = $from.depth; depth > 0; depth--) {
            const node = $from.node(depth);
            if (node.type === view.state.schema.nodes.heading) {
                return { type: 'heading', level: node.attrs.level };
            }
            if (node.type === view.state.schema.nodes.paragraph) {
                return { type: 'paragraph' };
            }
        }
        return null;
    };

    if (typeof options.onChange === 'function') {
        builder.on((listener) => {
            listener.markdownUpdated((ctx, markdown, prevMarkdown) => {
                if (markdown !== prevMarkdown) {
                    options.onChange(handle);
                }
            });
        });
    }

    return handle;
}

function jpTokenViewWithTokens(tokens, popupStrings) {
    const popupText = {
        copy: 'Copy',
        edit: 'Edit',
        remove: 'Remove',
        ...(popupStrings || {})
    };
    return (node, view, getPos) => {
        const dom = document.createElement('span');
        dom.className = 'plg-emd-token';
        dom.setAttribute('data-type', 'jp_token');
        dom.setAttribute('data-token-name', node.attrs.tokenName || '');
        dom.setAttribute('data-token-value', node.attrs.value || '');

        const def = () => (tokens || []).find((t) => t.name === node.attrs.tokenName);
        const rendered = () => {
            const d = def();
            if (d && typeof d.render === 'function') {
                return d.render(node.attrs.value) || {};
            }
            return {};
        };

        const render = () => {
            dom.textContent = '';
            const r = rendered();
            const text = r.text || node.attrs.value;
            const host = document.createElement(r.href ? 'a' : 'span');
            host.textContent = text;
            if (r.href) {
                host.href = r.href;
            }
            if (r.className) {
                host.className = r.className;
            }
            dom.appendChild(host);
        };

        // Popup with follow / edit / remove, mirroring the crepe link popup vocabulary.
        // Lives in document.body so prosemirror never re-renders or repositions it.
        let popup = null;
        // Pinned creation mode: the slash-menu insertion flow opens the editor
        // programmatically. While pinned the hover close logic is disarmed, Escape
        // removes the placeholder token, and click-outside commits a modified
        // input or removes an untouched placeholder
        let pinned = false;
        let createOriginal = null;
        const closePopup = () => {
            pinned = false;
            createOriginal = null;
            if (closeTimer) {
                clearTimeout(closeTimer);
                closeTimer = null;
            }
            if (popup) {
                popup.remove();
                popup = null;
                document.removeEventListener('mousedown', onDocDown, true);
            }
        };
        const onDocDown = (e) => {
            if (popup && !popup.contains(e.target) && !dom.contains(e.target)) {
                if (pinned) {
                    // Clicking away without typing means "did not mean it"; clicking
                    // away after typing means "done"
                    const input = popup.querySelector('input');
                    if (input && input.value !== createOriginal) {
                        saveEdit(input.value);
                    } else {
                        removeTokenCompletely();
                    }
                    return;
                }
                closePopup();
            }
        };
        // Hover model mirrors the crepe link popup: opens on hover or click, stays
        // open while the mouse is over the chip or the popup, closes shortly after
        // the mouse leaves both
        let closeTimer = null;
        const cancelClose = () => {
            if (closeTimer) {
                clearTimeout(closeTimer);
                closeTimer = null;
            }
        };
        const scheduleClose = () => {
            if (pinned) {
                return;
            }
            cancelClose();
            closeTimer = setTimeout(() => {
                closeTimer = null;
                closePopup();
            }, 200);
        };
        const posNow = () => {
            try {
                return getPos();
            } catch (e) {
                return null;
            }
        };
        const follow = () => {
            const d = def();
            const r = rendered();
            if (d && typeof d.onFollow === 'function') {
                d.onFollow(node.attrs.value);
            } else if (r.href) {
                // Same rule as the framework renderer: anchors stay in the tab
                if (r.href.charAt(0) === '#') {
                    window.open(r.href, '_self');
                } else {
                    window.open(r.href, '_blank', 'noopener');
                }
            }
            closePopup();
        };
        const copyTarget = () => {
            const r = rendered();
            const text = r.href || node.attrs.value || '';
            const done = () => closePopup();
            if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                navigator.clipboard.writeText(text).then(done, done);
            } else {
                const area = document.createElement('textarea');
                area.value = text;
                document.body.appendChild(area);
                area.select();
                try {
                    document.execCommand('copy');
                } catch (e) {
                    // best effort
                }
                area.remove();
                done();
            }
        };
        // Pinned creation cancel: the whole placeholder token goes away,
        // returning to the empty paragraph it was inserted into
        const removeTokenCompletely = () => {
            const pos = posNow();
            if (pos !== null) {
                view.dispatch(view.state.tr.delete(pos, pos + node.nodeSize));
                view.focus();
            }
            closePopup();
        };
        const removeNode = () => {
            // Unwrap: the link/token goes away, its label stays as plain text,
            // same outcome as removing a markdown link keeps its link text
            const pos = posNow();
            if (pos !== null) {
                const label = rendered().text || node.attrs.value || '';
                view.dispatch(view.state.tr.insertText(label, pos, pos + node.nodeSize));
                view.focus();
            }
            closePopup();
        };
        const saveEdit = (raw) => {
            const pos = posNow();
            if (pos === null) {
                closePopup();
                return;
            }
            // Validate against all token patterns, not only the chip's own: editing
            // can morph one form of a token family into another (e.g. adding a label
            // turns the bare form into the labeled form), and the re-formed chip
            // takes the name of the token whose pattern actually matches. Text
            // matching no pattern unwraps to plain text
            let matchName = null;
            for (const t of tokens || []) {
                if (!t || !t.name || !t.pattern) {
                    continue;
                }
                const source = t.pattern instanceof RegExp ? t.pattern.source : String(t.pattern);
                if (new RegExp('^(?:' + source + ')$').test(raw)) {
                    matchName = t.name;
                    break;
                }
            }
            if (matchName !== null) {
                const type = view.state.schema.nodes.jp_token;
                view.dispatch(view.state.tr.replaceWith(pos, pos + node.nodeSize, type.create({ value: raw, tokenName: matchName })));
            } else {
                view.dispatch(view.state.tr.insertText(raw, pos, pos + node.nodeSize));
            }
            view.focus();
            closePopup();
        };
        const btn = (label, title, onClick) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'plg-emd-token-popup-btn';
            b.textContent = label;
            b.title = title;
            // Keep the editor focused: a button that takes focus swallows the next
            // keystrokes, so undo right after delete or edit appears broken
            b.addEventListener('mousedown', (e) => e.preventDefault());
            b.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                onClick();
            });
            return b;
        };
        const openEditor = (opts) => {
            if (!popup) {
                return;
            }
            popup.textContent = '';
            const input = document.createElement('input');
            input.type = 'text';
            input.className = 'plg-emd-token-popup-input';
            input.value = node.attrs.value || '';
            popup.appendChild(input);
            input.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    e.stopPropagation();
                    saveEdit(input.value);
                } else if (e.key === 'Escape') {
                    e.preventDefault();
                    e.stopPropagation();
                    if (pinned) {
                        removeTokenCompletely();
                    } else {
                        closePopup();
                    }
                }
            });
            input.addEventListener('mousedown', (e) => e.stopPropagation());
            positionPopup();
            input.focus();
            if (opts && typeof opts.selectStart === 'number') {
                const end = typeof opts.selectEnd === 'number' ? opts.selectEnd : opts.selectStart;
                input.setSelectionRange(opts.selectStart, end);
            } else {
                input.select();
            }
        };
        const openPopup = () => {
            if (popup) {
                return;
            }
            popup = document.createElement('div');
            popup.className = 'plg-emd-token-popup';
            const d = def();
            const r = rendered();
            const canFollow = r.href || (d && typeof d.onFollow === 'function');
            if (canFollow) {
                // Same glyph as the crepe link popup, same meaning: copy the target
                popup.appendChild(btn('\u29C9', popupText.copy, copyTarget));
            }
            // Mirror the crepe link popup: the target text sits between the icons
            // and is itself the hot link
            const label = document.createElement(canFollow ? 'a' : 'span');
            label.className = 'plg-emd-token-popup-label';
            label.textContent = r.href || node.attrs.value || '';
            if (canFollow) {
                label.href = r.href || '#';
                label.addEventListener('mousedown', (e) => e.preventDefault());
                label.addEventListener('click', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    follow();
                });
            }
            popup.appendChild(label);
            popup.appendChild(btn('\u270E', popupText.edit, openEditor));
            popup.appendChild(btn('\u{1F5D1}', popupText.remove, removeNode));
            popup.addEventListener('mouseenter', cancelClose);
            popup.addEventListener('mouseleave', scheduleClose);
            document.body.appendChild(popup);
            positionPopup();
            document.addEventListener('mousedown', onDocDown, true);
        };
        const positionPopup = () => {
            if (!popup) {
                return;
            }
            const rect = dom.getBoundingClientRect();
            popup.style.position = 'absolute';
            // Clamp horizontally into the viewport: a chip near the right edge
            // otherwise pushes the edit and remove buttons off screen
            const margin = 8;
            const viewWidth = document.documentElement.clientWidth;
            let left = Math.round(rect.left + window.scrollX);
            const maxLeft = Math.round(window.scrollX + viewWidth - popup.offsetWidth - margin);
            if (left > maxLeft) {
                left = Math.max(Math.round(window.scrollX + margin), maxLeft);
            }
            popup.style.left = left + 'px';
            if (pinned) {
                // Pinned creation mode: overlay the chip itself. The input is the
                // whole UI in this mode - no copy/follow/remove controls - and the
                // insertion point is where the user is looking, same as the math
                // textarea appearing in place at the slash position
                popup.style.top = Math.round(rect.top + window.scrollY - 4) + 'px';
            } else {
                // Above the chip, same side the crepe link popup uses
                popup.style.top = Math.round(rect.top + window.scrollY - popup.offsetHeight - 6) + 'px';
            }
        };

        render();

        dom.addEventListener('click', (e) => {
            // Mod+click follows the link through the host-level delegated handler
            // in the plugin client layer, same as plain markdown links
            if (e.metaKey || e.ctrlKey) {
                return;
            }
            e.preventDefault();
            e.stopPropagation();
            cancelClose();
            openPopup();
        });
        dom.addEventListener('mouseenter', () => openPopup());
        dom.addEventListener('mouseleave', () => scheduleClose());
        dom.addEventListener('jp-emd-token-create', (e) => {
            pinned = true;
            createOriginal = node.attrs.value || '';
            cancelClose();
            openPopup();
            openEditor(e.detail || {});
        });

        return {
            dom,
            update: (updated) => {
                if (updated.type.name !== 'jp_token') {
                    return false;
                }
                node = updated;
                dom.setAttribute('data-token-name', node.attrs.tokenName || '');
                dom.setAttribute('data-token-value', node.attrs.value || '');
                render();
                return true;
            },
            destroy: () => closePopup()
        };
    };
}

// EOF plugins/edit-markdown/bin/src/editor.js
