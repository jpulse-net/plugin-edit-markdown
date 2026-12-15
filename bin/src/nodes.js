/**
 * @name            jPulse Framework / Plugins / Edit-Markdown / Bin / Src / Nodes
 * @tagline         Prosemirror schemas and node views for math and custom tokens
 * @description     math_inline, math_block, and jp_token atom nodes. Each keeps its
 *                  original source text and saves it back byte for byte
 * @file            plugins/edit-markdown/bin/src/nodes.js
 * @version         1.0.6
 * @release         2026-12-14
 * @repository      https://github.com/jpulse-net/plugin-edit-markdown
 * @author          jPulse Team, https://jpulse.net
 * @copyright       2026 Peter Thoeny, https://twiki.org & https://github.com/peterthoeny/
 * @license         BUSL-1.1
 * @genai           90%, Devin, SWE-2.1
 */

import { $nodeSchema, $view } from '@milkdown/kit/utils';
import { TextSelection } from '@milkdown/kit/prose/state';

function katexApi() {
    return typeof window !== 'undefined' ? window.katex : null;
}

function katexOptions() {
    const jp = typeof window !== 'undefined' && window.jPulse && window.jPulse.markdown && window.jPulse.markdown.math;
    return (jp && jp.katexOptions) || { throwOnError: false, trust: false };
}

function renderTex(tex, displayMode) {
    const katex = katexApi();
    if (!katex) {
        const span = document.createElement('span');
        span.textContent = tex;
        return span;
    }
    const host = document.createElement(displayMode ? 'div' : 'span');
    try {
        katex.render(tex, host, { ...katexOptions(), displayMode });
    } catch (e) {
        host.textContent = tex;
    }
    return host;
}

/**
 * Rebuild the markdown source of a math node from its tex and flags
 */
export function mathSource(tex, display, block) {
    if (block) {
        return '$$\n' + tex + '\n$$';
    }
    return display ? '$$' + tex + '$$' : '$' + tex + '$';
}

// ========================================================================
// math_inline
// ========================================================================

export const mathInlineSchema = $nodeSchema('math_inline', () => ({
    group: 'inline',
    inline: true,
    atom: true,
    attrs: {
        value: { default: '' },
        tex: { default: '' },
        display: { default: false }
    },
    parseDOM: [{
        tag: 'span[data-type="math_inline"]',
        getAttrs: (dom) => ({
            value: dom.dataset.value || '',
            tex: dom.dataset.tex || '',
            display: dom.dataset.display === 'true'
        })
    }],
    toDOM: (node) => ['span', {
        'data-type': 'math_inline',
        'data-value': node.attrs.value,
        'data-tex': node.attrs.tex,
        'data-display': String(node.attrs.display),
        class: 'plg-emd-math-inline'
    }],
    parseMarkdown: {
        match: (node) => node.type === 'inlineMath',
        runner: (state, node, type) => {
            const data = node.data || {};
            state.addNode(type, {
                value: node.value,
                tex: data.tex || '',
                display: !!data.display
            });
        }
    },
    toMarkdown: {
        match: (node) => node.type.name === 'math_inline',
        runner: (state, node) => {
            state.addNode('inlineMath', void 0, node.attrs.value);
        }
    }
}));

// Live inline math node views, keyed indirectly through getPos. The toolbar
// math command uses this to reach the exact view of a freshly inserted node
export const mathInlineViews = new Set();

function mathInlineView(node, view, getPos) {
    const dom = document.createElement('span');
    dom.className = 'plg-emd-math-inline';
    dom.setAttribute('data-type', 'math_inline');
    const record = { dom, getPos };
    mathInlineViews.add(record);
    let editing = false;
    let input = null;

    const commit = () => {
        if (!input) {
            return;
        }
        const tex = input.value;
        const pos = typeof getPos === 'function' ? getPos() : null;
        if (pos === null || pos === undefined) {
            return;
        }
        if (tex === node.attrs.tex) {
            return;
        }
        const value = mathSource(tex, node.attrs.display, false);
        view.dispatch(view.state.tr.setNodeAttribute(pos, 'tex', tex).setNodeAttribute(pos, 'value', value));
    };

    const showTypeset = () => {
        editing = false;
        input = null;
        dom.textContent = '';
        if (!node.attrs.tex) {
            // An empty math node is invisible otherwise; the placeholder shows
            // that a formula lives here and invites a click
            const ph = document.createElement('span');
            ph.className = 'plg-emd-math-empty';
            ph.textContent = '\u03a3x';
            dom.appendChild(ph);
            return;
        }
        dom.appendChild(renderTex(node.attrs.tex, node.attrs.display));
    };

    const exitTo = (direction) => {
        // Leave edit mode and put the text cursor before or after the node,
        // so arrow keys pass through the math like any inline atom
        commit();
        showTypeset();
        const pos = typeof getPos === 'function' ? getPos() : null;
        if (pos === null || pos === undefined) {
            return;
        }
        const target = direction === 'before' ? pos : pos + node.nodeSize;
        const tr = view.state.tr;
        try {
            const sel = TextSelection.near(tr.doc.resolve(target), direction === 'before' ? -1 : 1);
            view.dispatch(tr.setSelection(sel).scrollIntoView());
        } catch (e) {
            // no valid text position nearby, keep the node selected
        }
        view.focus();
    };

    const showSource = (caretAt) => {
        if (editing) {
            return;
        }
        editing = true;
        dom.textContent = '';
        input = document.createElement('input');
        input.className = 'plg-emd-math-input';
        input.value = node.attrs.tex;
        // Grow as you type: size tracks the content length, with a usefully
        // wide minimum - a fresh input at 4 chars wide felt cramped
        const fitInput = () => {
            input.size = Math.max(12, input.value.length + 2);
        };
        fitInput();
        input.addEventListener('input', fitInput);
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                commit();
                showTypeset();
                view.focus();
            } else if (e.key === 'ArrowRight'
                && input.selectionStart === input.value.length
                && input.selectionEnd === input.value.length) {
                e.preventDefault();
                e.stopPropagation();
                exitTo('after');
            } else if (e.key === 'ArrowLeft'
                && input.selectionStart === 0
                && input.selectionEnd === 0) {
                e.preventDefault();
                e.stopPropagation();
                exitTo('before');
            } else if (e.key === 'ArrowUp') {
                // Meaningless in a single-line input: leave edit mode towards the
                // document, the next arrow press continues the vertical walk
                e.preventDefault();
                e.stopPropagation();
                exitTo('before');
            } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                e.stopPropagation();
                exitTo('after');
            }
        });
        input.addEventListener('blur', () => {
            if (editing) {
                commit();
                showTypeset();
            }
        });
        dom.appendChild(input);
        input.focus();
        if (typeof caretAt === 'number') {
            const index = Math.max(0, Math.min(input.value.length, caretAt));
            input.setSelectionRange(index, index);
        } else if (caretAt === 'end') {
            input.setSelectionRange(input.value.length, input.value.length);
        } else {
            input.setSelectionRange(0, 0);
        }
    };

    dom.addEventListener('plg-emd-math-edit', () => showSource('end'));

    // Mouse entry opens edit mode on click, not on the node selection: the
    // click fires after the whole mouse gesture has settled, so nothing can
    // blur-fight the input the way prosemirror's selection sync does mid-press.
    // The caret lands at the horizontal click position inside the tex.
    // Keyboard entry (arrowing onto the atom) still comes through selectNode.
    let viaMouse = false;
    dom.addEventListener('mousedown', () => {
        viaMouse = true;
        setTimeout(() => {
            viaMouse = false;
        }, 400);
    });
    dom.addEventListener('click', (event) => {
        if (editing || (input && input.contains(event.target))) {
            return;
        }
        const rect = dom.getBoundingClientRect();
        const fraction = rect.width > 0 ? Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)) : 0;
        showSource('end');
        if (input) {
            const index = Math.round(fraction * input.value.length);
            input.setSelectionRange(index, index);
        }
    });

    showTypeset();

    return {
        dom,
        destroy: () => mathInlineViews.delete(record),
        selectNode: () => {
            // Mouse entry is owned by the click handler; opening here as well
            // would race prosemirror's mid-gesture focus sync and lose
            if (!viaMouse) {
                showSource('start');
            }
        },
        deselectNode: () => {
            if (editing) {
                commit();
                showTypeset();
            }
        },
        stopEvent: (event) => editing && input && input.contains(event.target),
        update: (updated) => {
            if (updated.type.name !== 'math_inline') {
                return false;
            }
            node = updated;
            if (!editing) {
                showTypeset();
            }
            return true;
        }
    };
}

// ========================================================================
// math_block
// ========================================================================

export const mathBlockSchema = $nodeSchema('math_block', () => ({
    group: 'block',
    atom: true,
    attrs: {
        value: { default: '' },
        tex: { default: '' }
    },
    parseDOM: [{
        tag: 'div[data-type="math_block"]',
        getAttrs: (dom) => ({
            value: dom.dataset.value || '',
            tex: dom.dataset.tex || ''
        })
    }],
    toDOM: (node) => ['div', {
        'data-type': 'math_block',
        'data-value': node.attrs.value,
        'data-tex': node.attrs.tex,
        class: 'plg-emd-math-block'
    }],
    parseMarkdown: {
        match: (node) => node.type === 'math',
        runner: (state, node, type) => {
            const data = node.data || {};
            state.addNode(type, {
                value: node.value,
                tex: data.tex || ''
            });
        }
    },
    toMarkdown: {
        match: (node) => node.type.name === 'math_block',
        runner: (state, node) => {
            state.addNode('math', void 0, node.attrs.value);
        }
    }
}));

// Live math block node views; the $$ input rule uses this to focus the source
// textarea of a freshly created block deterministically
export const mathBlockViews = new Set();

function mathBlockView(node, view, getPos) {
    const dom = document.createElement('div');
    dom.className = 'plg-emd-math-block';
    dom.setAttribute('data-type', 'math_block');
    const record = { dom, getPos };
    mathBlockViews.add(record);

    const source = document.createElement('textarea');
    source.className = 'plg-emd-math-source';
    source.rows = Math.max(2, node.attrs.tex.split('\n').length);
    source.value = node.attrs.tex;
    source.spellcheck = false;

    const preview = document.createElement('div');
    preview.className = 'plg-emd-math-preview';

    const renderPreview = (tex) => {
        preview.textContent = '';
        preview.appendChild(renderTex(tex, true));
    };

    const commit = () => {
        const pos = typeof getPos === 'function' ? getPos() : null;
        if (pos === null || pos === undefined) {
            return;
        }
        const tex = source.value;
        if (tex === node.attrs.tex) {
            return;
        }
        const value = mathSource(tex, true, true);
        view.dispatch(view.state.tr.setNodeAttribute(pos, 'tex', tex).setNodeAttribute(pos, 'value', value));
    };

    source.addEventListener('input', () => {
        renderPreview(source.value);
        commit();
    });

    dom.addEventListener('plg-emd-math-edit', () => {
        source.focus();
        source.setSelectionRange(source.value.length, source.value.length);
    });

    renderPreview(node.attrs.tex);
    dom.appendChild(source);
    dom.appendChild(preview);

    return {
        dom,
        destroy: () => mathBlockViews.delete(record),
        stopEvent: (event) => event.target === source,
        update: (updated) => {
            if (updated.type.name !== 'math_block') {
                return false;
            }
            node = updated;
            if (source.value !== node.attrs.tex) {
                source.value = node.attrs.tex;
            }
            renderPreview(node.attrs.tex);
            return true;
        }
    };
}

// ========================================================================
// jp_token (custom inline tokens)
// ========================================================================

export const jpTokenSchema = $nodeSchema('jp_token', () => ({
    group: 'inline',
    inline: true,
    atom: true,
    attrs: {
        value: { default: '' },
        tokenName: { default: '' }
    },
    parseDOM: [{
        tag: 'span[data-type="jp_token"]',
        getAttrs: (dom) => ({
            value: dom.dataset.value || '',
            tokenName: dom.dataset.token || ''
        })
    }],
    toDOM: (node) => ['span', {
        'data-type': 'jp_token',
        'data-value': node.attrs.value,
        'data-token': node.attrs.tokenName,
        class: 'plg-emd-token'
    }],
    parseMarkdown: {
        match: (node) => node.type === 'jpToken',
        runner: (state, node, type) => {
            const data = node.data || {};
            state.addNode(type, {
                value: node.value,
                tokenName: data.name || ''
            });
        }
    },
    toMarkdown: {
        match: (node) => node.type.name === 'jp_token',
        runner: (state, node) => {
            state.addNode('jpToken', void 0, node.attrs.value);
        }
    }
}));

function jpTokenViewFactory(tokens) {
    return (node, view, getPos) => {
        const dom = document.createElement('span');
        dom.className = 'plg-emd-token';
        dom.setAttribute('data-type', 'jp_token');

        const render = () => {
            dom.textContent = '';
            const def = (tokens || []).find((t) => t.name === node.attrs.tokenName);
            let rendered = null;
            if (def && typeof def.render === 'function') {
                rendered = def.render(node.attrs.value) || {};
            }
            const text = (rendered && rendered.text) || node.attrs.value;
            if (rendered && rendered.href) {
                const a = document.createElement('a');
                a.textContent = text;
                a.href = rendered.href;
                if (rendered.title) {
                    a.title = rendered.title;
                }
                a.className = rendered.className || '';
                a.addEventListener('click', (e) => e.preventDefault());
                dom.appendChild(a);
            } else {
                const span = document.createElement('span');
                span.textContent = text;
                if (rendered && rendered.title) {
                    span.title = rendered.title;
                }
                if (rendered && rendered.className) {
                    span.className = rendered.className;
                }
                dom.appendChild(span);
            }
        };

        render();

        return {
            dom,
            update: (updated) => {
                if (updated.type.name !== 'jp_token') {
                    return false;
                }
                node = updated;
                render();
                return true;
            }
        };
    };
}

export function tokenNodeViewPlugin(schema, tokens) {
    return $view(schema, () => jpTokenViewFactory(tokens));
}

export { mathInlineView, mathBlockView };

// EOF plugins/edit-markdown/bin/src/nodes.js
