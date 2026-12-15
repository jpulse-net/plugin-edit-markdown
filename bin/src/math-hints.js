/**
 * @name            jPulse Framework / Plugins / Edit-Markdown / Bin / Src / Math Hints
 * @tagline         Ghost-text hints teaching the block and inline math shortcuts
 * @description     Presentation-only widget decorations: '$' alone at the start of
 *                  a textblock hints at block math, '$expr' unclosed hints at inline
 *                  math. Never document text, so no serialization or dirty impact
 * @file            plugins/edit-markdown/bin/src/math-hints.js
 * @version         1.0.6
 * @release         2026-12-14
 * @repository      https://github.com/jpulse-net/plugin-edit-markdown
 * @author          jPulse Team, https://jpulse.net
 * @copyright       2026 Peter Thoeny, https://twiki.org & https://github.com/peterthoeny/
 * @license         BUSL-1.1
 * @genai           90%, Devin, SWE-2.1
 */

import { Plugin, PluginKey } from '@milkdown/kit/prose/state';
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view';

export const mathHintsKey = new PluginKey('jpMathHints');

// Inline content validity mirrors the input rule in editor.js: first and last
// character non-space, no nested '$'. The hint must only appear when closing
// with '$' right now would actually convert. The inline hint also only shows
// for the first two characters after the '$': long enough to read the shortcut,
// then it gets out of the way instead of nagging through the whole expression
const INLINE_OPEN_RE = /^\$[^\s$](?:[^$]*[^\s$])?$/;
const INLINE_HINT_MAX_CHARS = 2;

/**
 * Analyze the editor state for a math hint position.
 * @param {Object} state - ProseMirror editor state
 * @returns {null|{pos: number, kind: 'block'|'inline'}} Hint at the cursor, or null
 */
export function mathHintAt(state) {
    const sel = state.selection;
    if (!sel.empty) {
        return null;
    }
    const { $from } = sel;
    const parent = $from.parent;
    if (!parent.isTextblock || parent.type.spec.code) {
        return null;
    }
    // The whole textblock is the unclosed expression, so the '$' is necessarily
    // at the start of the line; the cursor must sit right at its end
    if ($from.parentOffset !== parent.content.size) {
        return null;
    }
    // No hints inside inline code
    if ($from.marks().some((mark) => mark.type.spec.code)) {
        return null;
    }
    const text = parent.textContent;
    if (text === '$') {
        return { pos: sel.from, kind: 'block' };
    }
    if (text.length > 1 && text.length - 1 <= INLINE_HINT_MAX_CHARS && INLINE_OPEN_RE.test(text)) {
        return { pos: sel.from, kind: 'inline' };
    }
    return null;
}

/**
 * ProseMirror plugin rendering the ghost hints as widget decorations.
 * @param {Object} options - enabled, readOnly, strings: { blockHint, inlineHint }
 */
export function createMathHintsPlugin(options) {
    const enabled = options.enabled === true && options.readOnly !== true;
    const blockText = (options.strings && options.strings.blockHint) || 'type $ again for block math';
    const inlineText = (options.strings && options.strings.inlineHint) || 'close with $ for inline math';
    return new Plugin({
        key: mathHintsKey,
        props: {
            decorations(state) {
                if (!enabled) {
                    return null;
                }
                const hint = mathHintAt(state);
                if (!hint) {
                    return null;
                }
                const span = document.createElement('span');
                span.className = 'plg-emd-mathhint';
                span.setAttribute('aria-hidden', 'true');
                span.textContent = hint.kind === 'block' ? blockText : inlineText;
                return DecorationSet.create(state.doc, [
                    Decoration.widget(hint.pos, span, { side: 1, key: 'jp-math-hint' })
                ]);
            }
        }
    });
}

// EOF plugins/edit-markdown/bin/src/math-hints.js
