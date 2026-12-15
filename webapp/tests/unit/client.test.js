/**
 * @name            jPulse Framework / Plugins / Edit-Markdown / Tests / Unit / Client
 * @tagline         jPulse.UI.editMarkdown client wrapper tests
 * @description     load behavior, adapter, source toggle, custom tokens, read-only,
 *                  and static file checks per W-280
 * @file            plugins/edit-markdown/webapp/tests/unit/client.test.js
 * @version         1.0.6
 * @release         2026-12-14
 * @repository      https://github.com/jpulse-net/plugin-edit-markdown
 * @author          jPulse Team, https://jpulse.net
 * @copyright       2026 Peter Thoeny, https://twiki.org & https://github.com/peterthoeny/
 * @license         BUSL-1.1
 * @genai           90%, Devin, SWE-2.1
 */

import { describe, test, expect, beforeAll, afterAll } from '@jest/globals';
import { JSDOM } from 'jsdom';
import fs from 'fs';
import path from 'path';

const katex = require('katex');

const dom = new JSDOM('<!DOCTYPE html><html><head></head><body></body></html>', {
    url: 'http://localhost:8080',
    pretendToBeVisual: true,
    runScripts: 'outside-only'
});
global.window = dom.window;
global.document = dom.window.document;
global.HTMLElement = dom.window.HTMLElement;
global.Node = dom.window.Node;
global.getComputedStyle = dom.window.getComputedStyle;
global.MutationObserver = dom.window.MutationObserver;
global.requestAnimationFrame = (fn) => setTimeout(fn, 0);
dom.window.requestAnimationFrame = global.requestAnimationFrame;

// jsdom does not implement geometry on Range; prosemirror reads it when scrolling
// the selection into view after block commands
const zeroRect = { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON: () => ({}) };
dom.window.Range.prototype.getClientRects = function getClientRects() {
    return { length: 1, 0: zeroRect, item: () => zeroRect, [Symbol.iterator]: function* iter() { yield zeroRect; } };
};
dom.window.Range.prototype.getBoundingClientRect = function getBoundingClientRect() {
    return zeroRect;
};

const root = process.cwd();
const pluginRoot = path.join(root, 'plugins', 'edit-markdown');

dom.window.eval(fs.readFileSync(path.join(root, 'webapp/static/common/vue/vue.js'), 'utf8'));

let common = fs.readFileSync(path.join(root, 'webapp/view/jpulse-common.js'), 'utf8');
common = common.replace(/\{\{i18n\.controller\.handlebar\.date\.fromNow\}\}/g, '{}');
common = common.replace(/\{\{[^}]*\}\}/g, '""');
dom.window.eval(common);

dom.window.katex = katex;

dom.window.eval(fs.readFileSync(path.join(pluginRoot, 'webapp/static/assets/edit-markdown/edit-markdown.js'), 'utf8'));

// Plugin jpulse-common.js: expand i18n tags the way the server would
let pluginJs = fs.readFileSync(path.join(pluginRoot, 'webapp/view/jpulse-common.js'), 'utf8');
pluginJs = pluginJs.replace(/\{\{i18n\.plugin\.editMarkdown\.toolbar\.link\}\}/g, 'Link (%SHORTCUT%)');
pluginJs = pluginJs.replace(/\{\{i18n\.plugin\.editMarkdown\.toolbar\.bold\}\}/g, 'Bold (%SHORTCUT%)');
pluginJs = pluginJs.replace(/\{\{i18n\.plugin\.editMarkdown\.toolbar\.italic\}\}/g, 'Italic (%SHORTCUT%)');
pluginJs = pluginJs.replace(/\{\{i18n\.plugin\.editMarkdown\.toolbar\.heading3\}\}/g, 'Heading 3 (%SHORTCUT%)');
pluginJs = pluginJs.replace(/\{\{i18n\.plugin\.editMarkdown\.toolbar\.normalText\}\}/g, 'Normal text (%SHORTCUT%)');
// Slash menu labels and hint strings expand to their English translation so
// tests can assert the real user-facing text
const MENU_EN = {
    groupBlocks: 'Blocks', groupText: 'Text', groupLists: 'Lists',
    mathBlock: 'Math block', codeBlock: 'Code block', table: 'Table', quote: 'Quote', divider: 'Divider',
    heading1: 'Heading 1', heading2: 'Heading 2', heading3: 'Heading 3', heading4: 'Heading 4', heading5: 'Heading 5',
    bulletList: 'Bullet list', orderedList: 'Numbered list', taskList: 'Task list'
};
pluginJs = pluginJs.replace(/\{\{i18n\.plugin\.editMarkdown\.menu\.(\w+)\}\}/g, (match, key) => MENU_EN[key] || match);
pluginJs = pluginJs.replace(/\{\{i18n\.plugin\.editMarkdown\.hint\.blockMath\}\}/g, 'type $ again for block math');
pluginJs = pluginJs.replace(/\{\{i18n\.plugin\.editMarkdown\.hint\.inlineMath\}\}/g, 'close with $ for inline math');
pluginJs = pluginJs.replace(/\{\{i18n\.plugin\.editMarkdown\.popup\.copy\}\}/g, 'Copy');
pluginJs = pluginJs.replace(/\{\{i18n\.plugin\.editMarkdown\.popup\.edit\}\}/g, 'Edit');
pluginJs = pluginJs.replace(/\{\{i18n\.plugin\.editMarkdown\.popup\.remove\}\}/g, 'Remove');
pluginJs = pluginJs.replace(/\{\{i18n\.plugin\.editMarkdown\.toolbar\.strike\}\}/g, 'Strikethrough');
pluginJs = pluginJs.replace(/\{\{i18n\.[^}]*\}\}/g, 'tooltip');
dom.window.eval(pluginJs);

// Let pending rAF/setTimeout callbacks (prosemirror redraws) flush before jest tears
// down the environment: a timer that fires post-teardown dispatches through the
// soft-deleted window, which crashes jest-util instrumentation with a stack overflow
afterAll(async () => {
    document.body.textContent = '';
    await new Promise((resolve) => setTimeout(resolve, 120));
});

const jPulse = dom.window.jPulse;
const md = jPulse.UI.editMarkdown;
const WIKI_TOKEN = { name: 'wiki', pattern: '\\[\\[[^\\]\\n]+\\]\\]' };

function mockSettingsApi(data) {
    jPulse.api.call = async (url) => {
        if (url === '/api/1/edit-markdown/settings') {
            return { success: true, data };
        }
        return { success: false };
    };
}

describe('load', () => {
    test('resolves true when libraries, css, and settings are ready', async () => {
        md._loadPromise = null;
        mockSettingsApi({ defaultMode: 'visual', allowUserChoice: true, userMode: '', mode: 'visual' });
        const ok = await md.load();
        expect(ok).toBe(true);
        expect(md.settings().mode).toBe('visual');
    });

    test('runs once: concurrent calls return the same promise', async () => {
        md._loadPromise = null;
        const p1 = md.load();
        const p2 = md.load();
        expect(p1).toBe(p2);
        await p1;
    });

    test('resolves false when the settings API fails, never throws', async () => {
        md._loadPromise = null;
        jPulse.api.call = async () => { throw new Error('network down'); };
        const ok = await md.load();
        expect(ok).toBe(false);
    });

    test('does not load Vue when window.Vue exists', async () => {
        md._loadPromise = null;
        mockSettingsApi({ defaultMode: 'visual', allowUserChoice: true, userMode: '', mode: 'visual' });
        const before = document.querySelectorAll('script[src*="vue"]').length;
        await md.load();
        const after = document.querySelectorAll('script[src*="vue"]').length;
        expect(after).toBe(before);
    });

    test('does not load the bundle script when the lib is already present', async () => {
        md._loadPromise = null;
        mockSettingsApi({ defaultMode: 'visual', allowUserChoice: true, userMode: '', mode: 'visual' });
        const before = document.querySelectorAll('script[src*="edit-markdown.js"]').length;
        await md.load();
        const after = document.querySelectorAll('script[src*="edit-markdown.js"]').length;
        expect(after).toBe(before);
    });
});

async function createAdapter(options) {
    md._loadPromise = null;
    mockSettingsApi({ defaultMode: 'visual', allowUserChoice: true, userMode: '', mode: 'visual' });
    await md.load();
    const host = document.createElement('div');
    document.body.appendChild(host);
    const adapter = await md.create(host, { math: true, breaks: true, tokens: [WIKI_TOKEN], ...options });
    return { adapter, host };
}

function typeText(view, text) {
    for (const ch of text) {
        const { from, to } = view.state.selection;
        const handled = view.someProp('handleTextInput', (f) => f(view, from, to, ch));
        if (!handled) {
            view.dispatch(view.state.tr.insertText(ch));
        }
    }
}

function countInlineNodes(view, typeName) {
    let count = 0;
    view.state.doc.descendants((node) => {
        if (node.type.name === typeName) {
            count++;
        }
        return true;
    });
    return count;
}

describe('adapter', () => {
    test('no-op getText returns the input; setText makes a new baseline', async () => {
        const input = 'hello *world*\nsecond line\n';
        const { adapter, host } = await createAdapter({ value: input });
        expect(adapter.getText()).toBe(input);
        expect(adapter.isDirty()).toBe(false);
        adapter.setText('replaced\n');
        expect(adapter.getText()).toBe('replaced\n');
        expect(adapter.isDirty()).toBe(false);
        adapter.destroy();
        host.remove();
    }, 20000);

    test('markdown mode: plain textarea, getText returns the value as is', async () => {
        const input = 'some **markdown** text\n';
        const { adapter, host } = await createAdapter({ value: input, mode: 'markdown' });
        expect(adapter.getMode()).toBe('markdown');
        const ta = host.querySelector('textarea');
        expect(ta).toBeTruthy();
        expect(ta.value).toBe(input);
        ta.value = 'changed  \nwith trailing spaces  \n';
        expect(adapter.getText()).toBe('changed  \nwith trailing spaces  \n');
        expect(adapter.isDirty()).toBe(true);
        adapter.destroy();
        host.remove();
    }, 20000);

    test('mode auto resolves from the settings API', async () => {
        md._loadPromise = null;
        mockSettingsApi({ defaultMode: 'markdown', allowUserChoice: true, userMode: '', mode: 'markdown' });
        await md.load();
        const host = document.createElement('div');
        document.body.appendChild(host);
        const adapter = await md.create(host, { value: 'x\n' });
        expect(adapter.getMode()).toBe('markdown');
        adapter.destroy();
        host.remove();
    }, 20000);

    test('source toggle carries unsaved edits in both directions', async () => {
        const input = 'first line\n';
        const { adapter, host } = await createAdapter({ value: input });
        expect(adapter.getMode()).toBe('visual');
        // edit in visual mode
        const visual = adapter._visual();
        visual.view.dispatch(visual.view.state.tr.insertText('EDITED ', 1));
        const editedText = adapter.getText();
        expect(editedText).toContain('EDITED');
        // to markdown
        await adapter.setMode('markdown');
        expect(adapter.getMode()).toBe('markdown');
        const ta = host.querySelector('textarea');
        expect(ta.value).toBe(editedText);
        // edit in markdown mode
        ta.value = ta.value + 'more text\n';
        // back to visual
        await adapter.setMode('visual');
        expect(adapter.getMode()).toBe('visual');
        expect(adapter.getText()).toContain('more text');
        expect(adapter.getText()).toContain('EDITED');
        adapter.destroy();
        host.remove();
    }, 30000);

    test('markdown-visual-markdown round trip with no edit gives the same text', async () => {
        const input = 'some text with $x$ math and [[token]]\nsecond line\n';
        const { adapter, host } = await createAdapter({ value: input });
        await adapter.setMode('markdown');
        await adapter.setMode('visual');
        expect(adapter.getText()).toBe(input);
        adapter.destroy();
        host.remove();
    }, 30000);

    test('custom token round trips and Mod+click calls onFollow', async () => {
        let followed = null;
        const token = {
            ...WIKI_TOKEN,
            render: (raw) => ({ text: raw }),
            onFollow: (raw) => { followed = raw; }
        };
        const input = 'a [[target]] chip\n';
        const { adapter, host } = await createAdapter({ value: input, tokens: [token] });
        expect(adapter.getText()).toBe(input);
        const chip = host.querySelector('.plg-emd-token');
        expect(chip).toBeTruthy();
        expect(chip.getAttribute('data-token-value')).toBe('[[target]]');
        const event = new dom.window.MouseEvent('click', { bubbles: true, cancelable: true, metaKey: true });
        chip.dispatchEvent(event);
        expect(followed).toBe('[[target]]');
        adapter.destroy();
        host.remove();
    }, 20000);

    test('token popup Escape closes the popup without bubbling to the host page', async () => {
        let bubbled = 0;
        const onDocumentKeydown = () => { bubbled++; };
        document.addEventListener('keydown', onDocumentKeydown);
        const { adapter, host } = await createAdapter({ value: 'a [[target]] chip\n' });
        host.querySelector('.plg-emd-token').dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }));
        const popup = document.querySelector('.plg-emd-token-popup');
        expect(popup).toBeTruthy();
        Array.from(popup.querySelectorAll('button')).find((b) => b.title === 'Edit')
            .dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }));
        popup.querySelector('input').dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        document.removeEventListener('keydown', onDocumentKeydown);
        expect(document.querySelector('.plg-emd-token-popup')).toBeNull();
        expect(bubbled).toBe(0);
        adapter.destroy();
        host.remove();
    }, 20000);

    test('Mod+click on a link calls onLinkFollow', async () => {
        let followed = null;
        const input = 'a [link](https://example.com) here\n';
        const { adapter, host } = await createAdapter({ value: input, onLinkFollow: (href) => { followed = href; } });
        const linkEl = host.querySelector('a[href]');
        expect(linkEl).toBeTruthy();
        const event = new dom.window.MouseEvent('click', { bubbles: true, cancelable: true, metaKey: true });
        linkEl.dispatchEvent(event);
        expect(followed).toBe('https://example.com');
        adapter.destroy();
        host.remove();
    }, 20000);

    test('read-only: no toolbar, not editable', async () => {
        const { adapter, host } = await createAdapter({ value: 'read only text\n', readOnly: true });
        expect(host.querySelector('.plg-emd-toolbar').children.length).toBe(0);
        expect(host.querySelector('.plg-emd-btn')).toBeNull();
        adapter.destroy();
        host.remove();
    }, 20000);

    test('Mod+S calls onSave, Escape calls onCancel, handled keys do not bubble', async () => {
        let saved = false;
        let canceled = false;
        let bubbled = 0;
        const onDocumentKeydown = () => { bubbled++; };
        document.addEventListener('keydown', onDocumentKeydown);
        const { adapter, host } = await createAdapter({
            value: 'text\n',
            onSave: () => { saved = true; },
            onCancel: () => { canceled = true; }
        });
        const visual = adapter._visual();
        const target = visual.view.dom;
        target.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 's', metaKey: true, bubbles: true, cancelable: true }));
        expect(saved).toBe(true);
        target.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        expect(canceled).toBe(true);
        expect(bubbled).toBe(0);
        document.removeEventListener('keydown', onDocumentKeydown);
        adapter.destroy();
        host.remove();
    }, 20000);

    test('heading command with explicit level sets h1..h5, same level is a nop', async () => {
        const { adapter, host } = await createAdapter({ value: 'plain text\n' });
        const visual = adapter._visual();
        visual.runCommand('heading', { level: 1 });
        expect(adapter.getText()).toBe('# plain text\n');
        visual.runCommand('heading', { level: 5 });
        expect(adapter.getText()).toBe('##### plain text\n');
        visual.runCommand('heading', { level: 5 });
        expect(adapter.getText()).toBe('##### plain text\n');
        visual.runCommand('heading', { level: 0 });
        expect(adapter.getText()).toBe('plain text\n');
        adapter.destroy();
        host.remove();
    }, 20000);

    test('getActiveBlock reports heading level at the cursor', async () => {
        const { adapter, host } = await createAdapter({ value: 'plain text\n' });
        const visual = adapter._visual();
        expect(visual.getActiveBlock()).toEqual({ type: 'paragraph' });
        visual.runCommand('heading', { level: 3 });
        expect(visual.getActiveBlock()).toEqual({ type: 'heading', level: 3 });
        adapter.destroy();
        host.remove();
    }, 20000);

    test('indent nests the list item, outdent lifts it back', async () => {
        const input = '- first\n- second\n';
        const { adapter, host } = await createAdapter({ value: input });
        const visual = adapter._visual();
        // Place the cursor inside the second item: sinkListItem needs a preceding sibling
        const st = visual.view.state;
        let pos = null;
        st.doc.descendants((node, nodePos) => {
            if (node.isText && node.text === 'second') {
                pos = nodePos;
            }
        });
        expect(pos).not.toBeNull();
        const sel = st.selection.constructor.create(st.doc, pos);
        visual.view.dispatch(st.tr.setSelection(sel));
        expect(visual.runCommand('indent')).toBe(true);
        expect(adapter.getText()).not.toBe(input);
        expect(visual.runCommand('outdent')).toBe(true);
        expect(adapter.getText()).toBe(input);
        adapter.destroy();
        host.remove();
    }, 20000);

    test('toolbar has indent/outdent buttons wired to commands', async () => {
        const { adapter, host } = await createAdapter({ value: 'text\n' });
        expect(host.querySelector('.plg-emd-btn[data-cmd="indent"]')).toBeTruthy();
        expect(host.querySelector('.plg-emd-btn[data-cmd="outdent"]')).toBeTruthy();
        adapter.destroy();
        host.remove();
    }, 20000);

    test('shortcut token: %SHORTCUT% resolves OS-aware in the link tooltip', async () => {
        const { adapter, host } = await createAdapter({ value: 'text\n' });
        const btn = host.querySelector('.plg-emd-btn[data-cmd="link"]');
        expect(btn).toBeTruthy();
        const tooltip = btn.getAttribute('data-tooltip');
        // jsdom reports no Mac platform, so the Windows/Linux form is expected
        expect(tooltip).toBe('Link (Ctrl+K)');
        expect(host.querySelector('.plg-emd-btn[data-cmd="bold"]').getAttribute('data-tooltip')).toBe('Bold (Ctrl+B)');
        expect(host.querySelector('.plg-emd-btn[data-cmd="italic"]').getAttribute('data-tooltip')).toBe('Italic (Ctrl+I)');
        adapter.destroy();
        host.remove();
    }, 20000);

    test('shortcut token: buttons without shortcut metadata leave tooltips untouched', async () => {
        const { adapter, host } = await createAdapter({ value: 'text\n' });
        host.querySelectorAll('.plg-emd-btn[data-cmd]').forEach((btn) => {
            expect(btn.getAttribute('data-tooltip') || '').not.toContain('%SHORTCUT%');
        });
        adapter.destroy();
        host.remove();
    }, 20000);

    test('heading dropdown: six items, click applies the level, label follows the cursor', async () => {
        const { adapter, host } = await createAdapter({ value: 'plain\n' });
        const btn = host.querySelector('.plg-emd-heading-btn');
        expect(btn).toBeTruthy();
        const items = host.querySelectorAll('.plg-emd-dropdown-item');
        expect(items.length).toBe(6);
        expect(host.querySelector('.plg-emd-heading-label').textContent).toBe('H');
        host.querySelector('.plg-emd-dropdown-item[data-level="3"]').click();
        expect(adapter.getText()).toBe('### plain\n');
        expect(host.querySelector('.plg-emd-heading-label').textContent).toBe('H3');
        host.querySelector('.plg-emd-dropdown-item[data-level="0"]').click();
        expect(adapter.getText()).toBe('plain\n');
        expect(host.querySelector('.plg-emd-heading-label').textContent).toBe('H');
        adapter.destroy();
        host.remove();
    }, 20000);

    test('quote toggles: wraps plain text, unwraps quoted text', async () => {
        const { adapter, host } = await createAdapter({ value: 'plain text\n' });
        const visual = adapter._visual();
        visual.runCommand('quote');
        expect(adapter.getText()).toContain('> plain text');
        visual.runCommand('quote');
        expect(adapter.getText()).toBe('plain text\n');
        adapter.destroy();
        host.remove();
    }, 20000);

    test('codeBlock toggles: wraps plain text, reverts code block', async () => {
        const { adapter, host } = await createAdapter({ value: 'plain text\n' });
        const visual = adapter._visual();
        visual.runCommand('codeBlock');
        expect(adapter.getText()).toContain('`');
        expect(adapter.getText()).toContain('plain text');
        visual.runCommand('codeBlock');
        expect(adapter.getText()).toBe('plain text\n');
        adapter.destroy();
        host.remove();
    }, 20000);

    test('indent wraps plain text in a quote, outdent reverts to normal text', async () => {
        const { adapter, host } = await createAdapter({ value: 'plain text\n' });
        const visual = adapter._visual();
        visual.runCommand('indent');
        expect(adapter.getText()).toContain('> plain text');
        visual.runCommand('indent');
        expect(adapter.getText()).toContain('> > plain text');
        visual.runCommand('outdent');
        expect(adapter.getText()).toContain('> plain text');
        expect(adapter.getText()).not.toContain('> > plain text');
        visual.runCommand('outdent');
        expect(adapter.getText()).toBe('plain text\n');
        adapter.destroy();
        host.remove();
    }, 20000);

    test('table insertion does not destroy the selected text', async () => {
        const { adapter, host } = await createAdapter({ value: 'keep this text\n' });
        const visual = adapter._visual();
        // select all text
        const st = visual.view.state;
        const allSel = st.selection.constructor.create(st.doc, 1, 5);
        visual.view.dispatch(st.tr.setSelection(allSel));
        expect(visual.runCommand('table', { rows: 2, cols: 2 })).toBe(true);
        const text = adapter.getText();
        expect(text).toContain('keep this text');
        expect(text).toContain('| A | B |');
        adapter.destroy();
        host.remove();
    }, 20000);

    test('table picker renders a 10x10 grid and click inserts rows x cols', async () => {
        const { adapter, host } = await createAdapter({ value: 'text\n' });
        const btn = host.querySelector('.plg-emd-table-btn');
        expect(btn).toBeTruthy();
        btn.click();
        const cells = host.querySelectorAll('.plg-emd-cell');
        expect(cells.length).toBe(100);
        // default preselection is 3x3
        const active = host.querySelectorAll('.plg-emd-cell.plg-emd-active');
        expect(active.length).toBe(9);
        // click row 3 col 4 (r=3 c=4): zero-based index (3-1)*10 + (4-1) = 23
        cells[23].click();
        const text = adapter.getText();
        expect(text).toContain('| A | B | C | D |');
        adapter.destroy();
        host.remove();
    }, 20000);

    test('table picker Escape closes only the picker, not the editor', async () => {
        let canceled = false;
        const { adapter, host } = await createAdapter({
            value: 'text\n',
            onCancel: () => { canceled = true; }
        });
        host.querySelector('.plg-emd-table-btn').click();
        const panel = host.querySelector('.plg-emd-gridpanel');
        expect(panel.style.display).not.toBe('none');
        panel.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        expect(panel.style.display).toBe('none');
        expect(canceled).toBe(false);
        adapter.destroy();
        host.remove();
    }, 20000);

    test('math button uses the selected text as initial tex', async () => {
        const { adapter, host } = await createAdapter({ value: 'xy texthere\n' });
        const visual = adapter._visual();
        const st = visual.view.state;
        const sel = st.selection.constructor.create(st.doc, 4, 12);
        visual.view.dispatch(st.tr.setSelection(sel));
        visual.runCommand('math');
        const text = adapter.getText();
        expect(text).toContain('texthere');
        expect(text).not.toContain('xy texthere\n');
        adapter.destroy();
        host.remove();
    }, 20000);

    test('math button on empty row, type tex, Enter: serializes clean inline math', async () => {
        const { adapter, host } = await createAdapter({ value: '' });
        const visual = adapter._visual();
        visual.runCommand('math');
        // inserting selects the node; prosemirror syncs the selection to the node
        // view asynchronously through its dom observer, then selectNode opens the input
        await new Promise((resolve) => setTimeout(resolve, 80));
        const input = host.querySelector('.plg-emd-math-input');
        expect(input).toBeTruthy();
        input.value = 'x^2';
        input.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        const text = adapter.getText();
        expect(text).toContain('$x^2$');
        expect(text).not.toContain('&#');
        expect(text).not.toContain('$$$$');
        adapter.destroy();
        host.remove();
    }, 20000);

    test('inline math Escape closes only the math input, not the editor', async () => {
        let canceled = false;
        const { adapter, host } = await createAdapter({
            value: '',
            onCancel: () => { canceled = true; }
        });
        const visual = adapter._visual();
        visual.runCommand('math');
        await new Promise((resolve) => setTimeout(resolve, 80));
        const input = host.querySelector('.plg-emd-math-input');
        expect(input).toBeTruthy();
        input.value = 'x^2';
        input.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        expect(host.querySelector('.plg-emd-math-input')).toBeNull();
        expect(adapter.getText()).toContain('$x^2$');
        expect(canceled).toBe(false);
        adapter.destroy();
        host.remove();
    }, 20000);

    test('inline math Escape without edits keeps the editor clean', async () => {
        const { adapter, host } = await createAdapter({ value: 'a $x^2$ z\n' });
        expect(adapter.isDirty()).toBe(false);
        const mathEl = host.querySelector('.plg-emd-math-inline');
        expect(mathEl).toBeTruthy();
        mathEl.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }));
        const input = host.querySelector('.plg-emd-math-input');
        expect(input).toBeTruthy();
        input.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        expect(host.querySelector('.plg-emd-math-input')).toBeNull();
        expect(adapter.isDirty()).toBe(false);
        adapter.destroy();
        host.remove();
    }, 20000);

    test('math button toggles: repeated clicks do not pile up atoms', async () => {
        const { adapter, host } = await createAdapter({ value: 'before after\n' });
        const visual = adapter._visual();
        const view = visual.view;
        const st = view.state;
        // select 'after' (positions: 'before after' — 'after' starts at 8 in doc coords)
        const textSel = st.selection.constructor.create(st.doc, 8, 13);
        view.dispatch(st.tr.setSelection(textSel));
        // first click: convert selection to a math atom
        visual.runCommand('math');
        const countAtoms = () => {
            let count = 0;
            view.state.doc.descendants((node) => {
                if (node.type.name === 'math_inline') {
                    count += 1;
                }
                return true;
            });
            return count;
        };
        expect(countAtoms()).toBe(1);
        // second click: cursor is collapsed right after the new atom, so the
        // toggle unwraps it back to plain text instead of adding another atom
        visual.runCommand('math');
        expect(countAtoms()).toBe(0);
        expect(adapter.getText()).toContain('before after');
        adapter.destroy();
        host.remove();
    }, 20000);

    test('math button toggles an exactly-spanned atom back to plain text', async () => {
        const { adapter, host } = await createAdapter({ value: 'a $x^2$ z\n' });
        const visual = adapter._visual();
        const view = visual.view;
        // find the atom position
        let atomPos = null;
        let atom = null;
        view.state.doc.descendants((node, pos) => {
            if (atomPos === null && node.type.name === 'math_inline') {
                atomPos = pos;
                atom = node;
            }
            return atomPos === null;
        });
        expect(atomPos).not.toBeNull();
        const st = view.state;
        const spanSel = st.selection.constructor.create(st.doc, atomPos, atomPos + atom.nodeSize);
        view.dispatch(st.tr.setSelection(spanSel));
        visual.runCommand('math');
        let count = 0;
        view.state.doc.descendants((node) => {
            if (node.type.name === 'math_inline') {
                count += 1;
            }
            return true;
        });
        expect(count).toBe(0);
        expect(adapter.getText()).toContain('x^2');
        adapter.destroy();
        host.remove();
    }, 20000);

    test('typing both alternatives of a two-form token pattern converts them to chips', async () => {
        const altToken = {
            name: 'wiki',
            pattern: '\\[\\[(?:http|HTTP|\\/|[0-9a-f]{8}-|[a-z0-9_-]+#|#)[^\\]]*\\]\\]|\\[\\[(?:http|HTTP|\\/|[0-9a-f]{8}-|[a-z0-9_-]+#|#)[^\\]\\[]*\\]\\[[^\\]]*\\]\\]'
        };
        for (const raw of ['[[#probe]]', '[[#probe|Probe label]]', '[[#probe][Probe label]]']) {
            const { adapter, host } = await createAdapter({ value: '', tokens: [altToken] });
            const visual = adapter._visual();
            typeText(visual.view, raw);
            expect(countInlineNodes(visual.view, 'jp_token')).toBe(1);
            expect(adapter.getText()).toContain(raw);
            expect(adapter.getText()).not.toContain('\\[\\[');
            adapter.destroy();
            host.remove();
        }
    }, 30000);

    test('programmatically inserted token text becomes a chip', async () => {
        const { adapter, host } = await createAdapter({ value: '' });
        const visual = adapter._visual();
        visual.view.dispatch(visual.view.state.tr.insertText('see [[target]] end', 1));
        expect(countInlineNodes(visual.view, 'jp_token')).toBe(1);
        expect(adapter.getText()).toContain('[[target]]');
        expect(adapter.getText()).not.toContain('\\[\\[');
        adapter.destroy();
        host.remove();
    }, 20000);

    test('programmatic insertion into existing text still tokenizes only the inserted tokens', async () => {
        const { adapter, host } = await createAdapter({ value: 'start.\n' });
        const visual = adapter._visual();
        const insertPos = visual.view.state.doc.content.size - 1;
        visual.view.dispatch(visual.view.state.tr.insertText(' See [[one]] and [[two]]', insertPos));
        expect(countInlineNodes(visual.view, 'jp_token')).toBe(2);
        expect(adapter.getText()).toContain('[[one]]');
        expect(adapter.getText()).toContain('[[two]]');
        adapter.destroy();
        host.remove();
    }, 20000);

    test('plain-text paste is parsed with token masking before markdown parsing', async () => {
        const altToken = {
            name: 'wiki',
            pattern: '\\[\\[#[^\\]\\n]+\\]\\]|\\[\\[#[^\\]\\[\\n]+\\]\\[[^\\]\\n]+\\]\\]'
        };
        const raw = 'see [[#probe][*bold* label]] and $x^2$ end';
        const { adapter, host } = await createAdapter({ value: '', tokens: [altToken] });
        const visual = adapter._visual();
        const event = {
            clipboardData: {
                getData: (type) => (type === 'text/plain' ? raw : '')
            }
        };
        const handled = visual.view.someProp('handlePaste', (f) => f(visual.view, event));
        expect(handled).toBe(true);
        expect(countInlineNodes(visual.view, 'jp_token')).toBe(1);
        expect(countInlineNodes(visual.view, 'math_inline')).toBe(1);
        expect(adapter.getText()).toContain(raw);
        adapter.destroy();
        host.remove();
    }, 20000);

    test('token text inside pasted inline code stays code, not a chip', async () => {
        const raw = 'code `[[#probe]]` end';
        const altToken = {
            name: 'wiki',
            pattern: '\\[\\[#[^\\]\\n]+\\]\\]'
        };
        const { adapter, host } = await createAdapter({ value: '', tokens: [altToken] });
        const visual = adapter._visual();
        const event = {
            clipboardData: {
                getData: (type) => (type === 'text/plain' ? raw : '')
            }
        };
        visual.view.someProp('handlePaste', (f) => f(visual.view, event));
        expect(countInlineNodes(visual.view, 'jp_token')).toBe(0);
        expect(adapter.getText()).toContain(raw);
        adapter.destroy();
        host.remove();
    }, 20000);

    test('visual placeholder decorates an empty editor with the configured text', async () => {
        const { adapter, host } = await createAdapter({ value: '', placeholder: 'Write details' });
        const placeholderEl = host.querySelector('.crepe-placeholder');
        expect(placeholderEl).toBeTruthy();
        expect(placeholderEl.getAttribute('data-placeholder')).toBe('Write details');
        adapter.destroy();
        host.remove();
    }, 20000);

    test('typing inline math converts it to a math atom and preserves the prefix', async () => {
        const { adapter, host } = await createAdapter({ value: '' });
        const visual = adapter._visual();
        typeText(visual.view, 'see $x^2$ ');
        expect(countInlineNodes(visual.view, 'math_inline')).toBe(1);
        expect(adapter.getText()).toContain('see $x^2$');
        adapter.destroy();
        host.remove();
    }, 20000);

    test('typing $$ converts the line to a math block with a way out below', async () => {
        const { adapter, host } = await createAdapter({ value: '' });
        const visual = adapter._visual();
        const view = visual.view;
        // Simulate real typing: input rules live in the handleTextInput chain;
        // when no rule matches the browser inserts the character, mirrored here
        const typeText = (text) => {
            for (const ch of text) {
                const { from, to } = view.state.selection;
                const handled = view.someProp('handleTextInput', (f) => f(view, from, to, ch));
                if (!handled) {
                    view.dispatch(view.state.tr.insertText(ch));
                }
            }
        };
        typeText('$$');
        let blocks = 0;
        view.state.doc.descendants((node) => {
            if (node.type.name === 'math_block') {
                blocks++;
            }
        });
        expect(blocks).toBe(1);
        // No stray $ text survived anywhere in the document
        expect(view.state.doc.textContent).not.toContain('$');
        // A trailing paragraph gives a text position below the atom block
        const lastChild = view.state.doc.lastChild;
        expect(lastChild.type.name).toBe('paragraph');
        typeText('y=x^2');
        const text = adapter.getText();
        expect(text).toContain('$$');
        expect(text).toContain('y=x^2');
        // Regression for the corruption bug: no lone-$ line merged with the tex
        expect(text).not.toContain('$y=x^2');
        adapter.destroy();
        host.remove();
    }, 20000);

    test('typing $$ inside a longer line does not convert', async () => {
        const { adapter, host } = await createAdapter({ value: 'abc\n' });
        const visual = adapter._visual();
        const view = visual.view;
        const end = view.state.doc.content.size;
        const sel = view.state.selection.constructor.near(view.state.doc.resolve(end - 1), 1);
        view.dispatch(view.state.tr.setSelection(sel));
        const typeText = (text) => {
            for (const ch of text) {
                const { from, to } = view.state.selection;
                const handled = view.someProp('handleTextInput', (f) => f(view, from, to, ch));
                if (!handled) {
                    view.dispatch(view.state.tr.insertText(ch));
                }
            }
        };
        typeText('$$');
        let blocks = 0;
        view.state.doc.descendants((node) => {
            if (node.type.name === 'math_block') {
                blocks++;
            }
        });
        expect(blocks).toBe(0);
        adapter.destroy();
        host.remove();
    }, 20000);

    test('math input ArrowUp/ArrowDown exits edit mode and commits the tex', async () => {
        const { adapter, host } = await createAdapter({ value: '' });
        const visual = adapter._visual();
        visual.runCommand('math');
        await new Promise((resolve) => setTimeout(resolve, 80));
        const input = host.querySelector('.plg-emd-math-input');
        expect(input).toBeTruthy();
        input.value = 'x^2';
        input.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
        expect(host.querySelector('.plg-emd-math-input')).toBeNull();
        expect(adapter.getText()).toContain('$x^2$');
        adapter.destroy();
        host.remove();
    }, 20000);

    test('mathBlock button inserts a block math node after the current block', async () => {
        const { adapter, host } = await createAdapter({ value: 'keep this\n' });
        const visual = adapter._visual();
        const btn = host.querySelector('.plg-emd-btn[data-cmd="mathBlock"]');
        expect(btn).toBeTruthy();
        expect(visual.runCommand('mathBlock')).toBe(true);
        let blocks = 0;
        visual.view.state.doc.descendants((node) => {
            if (node.type.name === 'math_block') {
                blocks++;
            }
        });
        expect(blocks).toBe(1);
        const text = adapter.getText();
        expect(text).toContain('keep this');
        expect(text).toContain('$$');
        adapter.destroy();
        host.remove();
    }, 20000);

    test('inline math input grows as you type', async () => {
        const { adapter, host } = await createAdapter({ value: '' });
        const visual = adapter._visual();
        visual.runCommand('math');
        await new Promise((resolve) => setTimeout(resolve, 80));
        const input = host.querySelector('.plg-emd-math-input');
        expect(input).toBeTruthy();
        const initial = input.size;
        expect(initial).toBeGreaterThanOrEqual(12);
        input.value = '\\int_0^1 x^2\\,dx';
        input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
        expect(input.size).toBeGreaterThan(initial);
        adapter.destroy();
        host.remove();
    }, 20000);

    test('link button opens the mini dialog, Enter inserts the link', async () => {
        const { adapter, host } = await createAdapter({ value: 'text\n' });
        const btn = host.querySelector('.plg-emd-btn[data-cmd="link"]');
        btn.click();
        const dialog = document.querySelector('.plg-emd-linkdialog');
        expect(dialog).toBeTruthy();
        const input = dialog.querySelector('input');
        input.value = 'https://example.com';
        input.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        expect(document.querySelector('.plg-emd-linkdialog')).toBeNull();
        expect(adapter.getText()).toContain('https://example.com');
        adapter.destroy();
        host.remove();
    }, 20000);

    test('link dialog Escape closes the dialog without bubbling to the host page', async () => {
        let bubbled = 0;
        const onDocumentKeydown = () => { bubbled++; };
        document.addEventListener('keydown', onDocumentKeydown);
        const { adapter, host } = await createAdapter({ value: 'text\n' });
        host.querySelector('.plg-emd-btn[data-cmd="link"]').click();
        const dialog = document.querySelector('.plg-emd-linkdialog');
        expect(dialog).toBeTruthy();
        dialog.querySelector('input').dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        document.removeEventListener('keydown', onDocumentKeydown);
        expect(document.querySelector('.plg-emd-linkdialog')).toBeNull();
        expect(bubbled).toBe(0);
        adapter.destroy();
        host.remove();
    }, 20000);

    test('mode segment carries long and compact labels for responsive shrinking', async () => {
        const { adapter, host } = await createAdapter({ value: 'text\n' });
        const longs = host.querySelectorAll('.plg-emd-seg-long');
        const shorts = host.querySelectorAll('.plg-emd-seg-short');
        expect(longs.length).toBe(2);
        expect(shorts.length).toBe(2);
        expect(shorts[0].textContent).toBe('Aa');
        adapter.destroy();
        host.remove();
    }, 20000);

    test('heading button click opens and closes the dropdown menu', async () => {
        const { adapter, host } = await createAdapter({ value: 'plain\n' });
        const btn = host.querySelector('.plg-emd-heading-btn');
        const menu = host.querySelector('.plg-emd-dropdown');
        expect(menu.style.display).toBe('none');
        btn.click();
        expect(menu.style.display).toBe('');
        btn.click();
        expect(menu.style.display).toBe('none');
        adapter.destroy();
        host.remove();
    }, 20000);
});


describe('heading dropdown shortcuts', () => {
    test('items show OS-aware shortcut labels', async () => {
        const { adapter, host } = await createAdapter({ value: 'text\n' });
        const h3 = host.querySelector('.plg-emd-dropdown-item[data-level="3"]');
        const normal = host.querySelector('.plg-emd-dropdown-item[data-level="0"]');
        // jsdom reports no Mac platform, so the Windows/Linux form is expected
        expect(h3.textContent).toBe('Heading 3 (Ctrl+Alt+3)');
        expect(normal.textContent).toBe('Normal text (Ctrl+Alt+0)');
        adapter.destroy();
        host.remove();
    }, 20000);
});

describe('mode segment visibility', () => {
    async function createWithSettings(settings, options) {
        md._loadPromise = null;
        jPulse.api.call = async () => ({ success: true, data: { allowUserChoice: true, userMode: '', mode: 'visual', defaultMode: 'visual', ...settings } });
        await md.load();
        const host = document.createElement('div');
        document.body.appendChild(host);
        const adapter = await md.create(host, { value: 'text\n', math: true, ...options });
        return { adapter, host };
    }

    test('allowUserChoice false hides the segment by default', async () => {
        const { adapter, host } = await createWithSettings({ allowUserChoice: false });
        expect(host.querySelector('.plg-emd-source-toggle')).toBeFalsy();
        adapter.destroy();
        host.remove();
    }, 20000);

    test('allowUserChoice true shows the segment', async () => {
        const { adapter, host } = await createWithSettings({ allowUserChoice: true });
        expect(host.querySelector('.plg-emd-source-toggle')).toBeTruthy();
        adapter.destroy();
        host.remove();
    }, 20000);

    test('explicit sourceToggle option wins over the admin setting', async () => {
        const forced = await createWithSettings({ allowUserChoice: false }, { sourceToggle: true });
        expect(forced.host.querySelector('.plg-emd-source-toggle')).toBeTruthy();
        forced.adapter.destroy();
        forced.host.remove();
        const suppressed = await createWithSettings({ allowUserChoice: true }, { sourceToggle: false });
        expect(suppressed.host.querySelector('.plg-emd-source-toggle')).toBeFalsy();
        suppressed.adapter.destroy();
        suppressed.host.remove();
    }, 30000);
});

describe('toolbar resolution', () => {
    const DEFAULT_LEN = 16;

    test('caller option wins over the admin-configured list', () => {
        expect(md._resolveToolbar(['code'], ['bold'])).toEqual(['code']);
        expect(md._resolveToolbar(false, ['bold'])).toBe(false);
    });

    test('admin list applies exactly: order kept, no additions', () => {
        expect(md._resolveToolbar(undefined, ['table', 'bold'])).toEqual(['table', 'bold']);
    });

    test('empty, missing, or non-array admin list falls back to the default set', () => {
        expect(md._resolveToolbar(undefined, [])).toHaveLength(DEFAULT_LEN);
        expect(md._resolveToolbar(undefined, null)).toHaveLength(DEFAULT_LEN);
        expect(md._resolveToolbar(undefined, undefined)).toHaveLength(DEFAULT_LEN);
        expect(md._resolveToolbar(undefined, 'bold')).toHaveLength(DEFAULT_LEN);
    });

    test('unknown and duplicate ids are dropped', () => {
        expect(md._resolveToolbar(undefined, ['bold', 'bogus', 'bold', 'link'])).toEqual(['bold', 'link']);
    });

    test('a list holding nothing valid falls back to the default set', () => {
        expect(md._resolveToolbar(undefined, ['bogus'])).toHaveLength(DEFAULT_LEN);
    });

    test('hidden by default: a button absent from a saved list does not appear', async () => {
        md._loadPromise = null;
        jPulse.api.call = async () => ({ success: true, data: { defaultMode: 'visual', allowUserChoice: true, userMode: '', mode: 'visual', toolbar: ['bold', 'link'] } });
        await md.load();
        const host = document.createElement('div');
        document.body.appendChild(host);
        const adapter = await md.create(host, { value: 'text\n', math: true });
        const cmds = Array.from(host.querySelectorAll('.plg-emd-btn[data-cmd]')).map((btn) => btn.dataset.cmd);
        expect(cmds).toEqual(['bold', 'link']);
        adapter.destroy();
        host.remove();
    }, 20000);

    test('caller toolbar option overrides the admin list in create()', async () => {
        md._loadPromise = null;
        jPulse.api.call = async () => ({ success: true, data: { defaultMode: 'visual', allowUserChoice: true, userMode: '', mode: 'visual', toolbar: ['bold'] } });
        await md.load();
        const host = document.createElement('div');
        document.body.appendChild(host);
        const adapter = await md.create(host, { value: 'text\n', math: true, toolbar: ['code', 'quote'] });
        const cmds = Array.from(host.querySelectorAll('.plg-emd-btn[data-cmd]')).map((btn) => btn.dataset.cmd);
        expect(cmds).toEqual(['code', 'quote']);
        adapter.destroy();
        host.remove();
    }, 20000);
});

describe('toolbar config renderer', () => {
    function mount(value, disabled) {
        const container = document.createElement('div');
        document.body.appendChild(container);
        const emitted = [];
        jPulse.plugins.editMarkdown.renderToolbarEditor({
            container,
            value,
            disabled: !!disabled,
            onChange: (v) => emitted.push(v.slice())
        });
        return { container, emitted };
    }

    test('empty value renders every known button checked in canonical order', () => {
        const { container } = mount([]);
        const boxes = container.querySelectorAll('.plg-emd-tbed-check');
        expect(boxes.length).toBe(16);
        boxes.forEach((box) => expect(box.checked).toBe(true));
        container.remove();
    });

    test('unchecking a row emits the remaining ids in row order', () => {
        const { container, emitted } = mount([]);
        const first = container.querySelector('.plg-emd-tbed-check');
        first.checked = false;
        first.dispatchEvent(new dom.window.Event('change'));
        expect(emitted.length).toBe(1);
        expect(emitted[0]).toHaveLength(15);
        expect(emitted[0][0]).toBe('bold');
        expect(emitted[0]).not.toContain('heading');
        container.remove();
    });

    function dragDrop(container, fromRow, toRow, clientY) {
        const rows = container.querySelectorAll('.plg-emd-tbed-row');
        const handle = rows[fromRow].querySelector('.plg-emd-tbed-drag');
        rows[toRow].getBoundingClientRect = () => ({ top: 100, height: 20, left: 0, right: 0, bottom: 120, width: 0, x: 0, y: 100, toJSON: () => ({}) });
        handle.dispatchEvent(new dom.window.Event('dragstart', { bubbles: true, cancelable: true }));
        rows[toRow].dispatchEvent(new dom.window.MouseEvent('drop', { bubbles: true, cancelable: true, clientY }));
    }

    test('drag to upper half inserts before the target row', () => {
        const { container, emitted } = mount([]);
        dragDrop(container, 0, 2, 105);
        expect(emitted.length).toBe(1);
        // heading before italic: bold, heading, italic, ...
        expect(emitted[0].slice(0, 3)).toEqual(['bold', 'heading', 'italic']);
        container.remove();
    });

    test('drag to lower half inserts after the target row', () => {
        const { container, emitted } = mount([]);
        dragDrop(container, 0, 2, 115);
        expect(emitted.length).toBe(1);
        // heading after italic: bold, italic, heading, ...
        expect(emitted[0].slice(0, 3)).toEqual(['bold', 'italic', 'heading']);
        container.remove();
    });

    test('drag backwards to upper half inserts before the target row', () => {
        const { container, emitted } = mount([]);
        dragDrop(container, 4, 1, 105);
        expect(emitted.length).toBe(1);
        // code before bold: heading, code, bold, ...
        expect(emitted[0].slice(0, 3)).toEqual(['heading', 'code', 'bold']);
        container.remove();
    });

    test('drop on the dragged row itself is a nop', () => {
        const { container, emitted } = mount([]);
        dragDrop(container, 0, 0, 105);
        expect(emitted.length).toBe(1);
        expect(emitted[0][0]).toBe('heading');
        container.remove();
    });

    test('dragover marks the insertion line on the hovered row half', () => {
        const { container } = mount([]);
        const rows = container.querySelectorAll('.plg-emd-tbed-row');
        rows[1].getBoundingClientRect = () => ({ top: 100, height: 20, left: 0, right: 0, bottom: 120, width: 0, x: 0, y: 100, toJSON: () => ({}) });
        rows[1].dispatchEvent(new dom.window.MouseEvent('dragover', { bubbles: true, cancelable: true, clientY: 105 }));
        expect(rows[1].classList.contains('plg-emd-tbed-drop-before')).toBe(true);
        rows[1].dispatchEvent(new dom.window.MouseEvent('dragover', { bubbles: true, cancelable: true, clientY: 115 }));
        expect(rows[1].classList.contains('plg-emd-tbed-drop-after')).toBe(true);
        expect(rows[1].classList.contains('plg-emd-tbed-drop-before')).toBe(false);
        container.remove();
    });

    test('saved partial list renders the rest as unchecked rows', () => {
        const { container } = mount(['table', 'bold']);
        const boxes = container.querySelectorAll('.plg-emd-tbed-check');
        expect(boxes.length).toBe(16);
        const checked = Array.from(boxes).filter((box) => box.checked).length;
        expect(checked).toBe(2);
        container.remove();
    });

    test('disabled renders no interactive controls', () => {
        const { container } = mount([], true);
        expect(container.querySelectorAll('.plg-emd-tbed-drag').length).toBe(0);
        container.querySelectorAll('.plg-emd-tbed-check').forEach((box) => expect(box.disabled).toBe(true));
        container.remove();
    });
});

describe('static file checks', () => {
    test('plugin jpulse-common.js has no handlebars tags other than i18n', () => {
        const raw = fs.readFileSync(path.join(pluginRoot, 'webapp/view/jpulse-common.js'), 'utf8');
        const stripped = raw.replace(/\{\{i18n\.[^}]*\}\}/g, '');
        expect(stripped).not.toContain('{{');
    });

    test('plugin CSS has no hard-coded colors', () => {
        const css = fs.readFileSync(path.join(pluginRoot, 'webapp/view/jpulse-common.css'), 'utf8');
        expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
        expect(css).not.toMatch(/\b(?:rgb|hsl)a?\(/);
    });

    test('plugin CSS references only theme variables the framework defines', () => {
        // A var() pointing at an undefined --jp-theme-* is invalid at computed-value
        // time: the declaration drops silently and the style never renders
        const css = fs.readFileSync(path.join(pluginRoot, 'webapp/view/jpulse-common.css'), 'utf8');
        const used = [...new Set([...css.matchAll(/var\((--jp-theme-[a-z0-9-]+)/g)].map((m) => m[1]))];
        const frameworkCss = fs.readFileSync(path.join(root, 'webapp/view/jpulse-common.css'), 'utf8');
        const themesDir = path.join(root, 'webapp/view/themes');
        const themeCss = fs.readdirSync(themesDir).filter((f) => f.endsWith('.css'))
            .map((f) => fs.readFileSync(path.join(themesDir, f), 'utf8')).join('\n');
        const defined = new Set([...(frameworkCss + '\n' + themeCss).matchAll(/(--jp-theme-[a-z0-9-]+)\s*:/g)].map((m) => m[1]));
        const phantom = used.filter((v) => !defined.has(v));
        expect(phantom).toEqual([]);
    });

    test('plugin CSS uses only plg-emd classes for its own styling', () => {
        const css = fs.readFileSync(path.join(pluginRoot, 'webapp/view/jpulse-common.css'), 'utf8')
            .replace(/\/\*[\s\S]*?\*\//g, '');
        const classSelectors = css.match(/\.[a-zA-Z][a-zA-Z0-9-]*/g) || [];
        // .label-wrapper/.label are crepe library classes (list-item feature),
        // .link-edit/.link-preview/.link-display/.link-icon/.button crepe link-tooltip classes
        const bad = classSelectors.filter((c) => !c.startsWith('.plg-emd')
            && !c.startsWith('.milkdown') && !c.startsWith('.katex') && c !== '.ProseMirror'
            && c !== '.label-wrapper' && c !== '.label' && c !== '.children' && c !== '.bullet' && !c.startsWith('.jp-segment')
            && c !== '.link-edit' && c !== '.link-preview' && c !== '.link-display' && c !== '.link-icon' && c !== '.button');
        expect(bad).toEqual([]);
    });
});

describe('slash menu', () => {
    const menuEl = () => document.querySelector('.plg-emd-slashmenu');
    const menuVisible = () => {
        const el = menuEl();
        return !!(el && el.style.display !== 'none');
    };
    const keyDown = (view, key) => {
        view.dom.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    };

    test('typing / on an empty line opens the menu; / mid-text does not', async () => {
        const { adapter, host } = await createAdapter({ value: '' });
        const visual = adapter._visual();
        typeText(visual.view, '/');
        expect(menuVisible()).toBe(true);
        expect(menuEl().querySelectorAll('.plg-emd-slashmenu-item').length).toBeGreaterThan(5);
        adapter.destroy();
        host.remove();

        const second = await createAdapter({ value: '' });
        typeText(second.adapter._visual().view, 'a/b');
        expect(menuVisible()).toBe(false);
        second.adapter.destroy();
        second.host.remove();
    }, 20000);

    test('typing /ma filters to the math block and Enter applies it without a stray paragraph', async () => {
        const { adapter, host } = await createAdapter({ value: '' });
        const visual = adapter._visual();
        typeText(visual.view, '/ma');
        expect(menuVisible()).toBe(true);
        const labels = Array.from(menuEl().querySelectorAll('.plg-emd-slashmenu-label')).map((el) => el.textContent);
        expect(labels).toContain('Math block');
        keyDown(visual.view, 'Enter');
        expect(menuVisible()).toBe(false);
        expect(visual.view.state.doc.firstChild.type.name).toBe('math_block');
        // exactly one trailing paragraph as the way out, no empty query block stranded above
        let paragraphs = 0;
        visual.view.state.doc.descendants((node) => {
            if (node.type.name === 'paragraph') {
                paragraphs++;
            }
            return true;
        });
        expect(paragraphs).toBe(1);
        expect(visual.view.state.doc.textContent).not.toContain('/ma');
        expect(visual.view.state.doc.textContent).not.toContain('ma');
        adapter.destroy();
        host.remove();
    }, 20000);

    test('Escape closes only the menu and leaves the query as ordinary text', async () => {
        let canceled = false;
        let bubbled = 0;
        const onDocumentKeydown = () => { bubbled++; };
        document.addEventListener('keydown', onDocumentKeydown);
        const { adapter, host } = await createAdapter({
            value: '',
            onCancel: () => { canceled = true; }
        });
        const visual = adapter._visual();
        typeText(visual.view, '/ma');
        expect(menuVisible()).toBe(true);
        keyDown(visual.view, 'Escape');
        expect(menuVisible()).toBe(false);
        expect(visual.view.state.doc.textContent).toBe('/ma');
        expect(canceled).toBe(false);
        expect(bubbled).toBe(0);
        document.removeEventListener('keydown', onDocumentKeydown);
        adapter.destroy();
        host.remove();
    }, 20000);

    test('Enter and arrows handled by the menu never reach host-page key handlers', async () => {
        let bubbled = 0;
        const onDocumentKeydown = () => { bubbled++; };
        document.addEventListener('keydown', onDocumentKeydown);
        const { adapter, host } = await createAdapter({ value: '' });
        const visual = adapter._visual();
        typeText(visual.view, '/');
        keyDown(visual.view, 'ArrowDown');
        keyDown(visual.view, 'ArrowUp');
        keyDown(visual.view, 'Enter');
        document.removeEventListener('keydown', onDocumentKeydown);
        expect(bubbled).toBe(0);
        // Enter applied the first item: the query text is gone either way
        expect(visual.view.state.doc.textContent).not.toContain('/');
        adapter.destroy();
        host.remove();
    }, 20000);

    test('table flow: Enter opens the grid, arrows resize, Enter inserts the table', async () => {
        const { adapter, host } = await createAdapter({ value: '' });
        const visual = adapter._visual();
        typeText(visual.view, '/ta');
        expect(menuVisible()).toBe(true);
        const first = menuEl().querySelector('.plg-emd-slashmenu-item .plg-emd-slashmenu-label');
        expect(first.textContent).toBe('Table');
        keyDown(visual.view, 'Enter');
        // grid panel replaces the menu contents
        expect(menuVisible()).toBe(true);
        expect(menuEl().querySelector('.plg-emd-slashgrid')).toBeTruthy();
        expect(menuEl().querySelector('.plg-emd-slashgrid-size').textContent).toBe('3 × 3');
        keyDown(visual.view, 'ArrowRight');
        keyDown(visual.view, 'ArrowDown');
        expect(menuEl().querySelector('.plg-emd-slashgrid-size').textContent).toBe('4 × 4');
        keyDown(visual.view, 'Enter');
        expect(menuVisible()).toBe(false);
        const text = adapter.getText();
        expect(text).toContain('| A | B | C | D |');
        // header + separator + 3 data rows for a 4 x 4 grid choice
        expect((text.match(/\| A /g) || []).length).toBe(1);
        expect(visual.view.state.doc.firstChild.type.spec.tableRole === 'table' || visual.view.state.doc.firstChild.type.name === 'table').toBe(true);
        // no stray empty query block above the table
        expect(visual.view.state.doc.textContent).not.toContain('/ta');
        adapter.destroy();
        host.remove();
    }, 20000);

    test('grid Escape returns to the command list, second Escape closes the menu', async () => {
        const { adapter, host } = await createAdapter({ value: '' });
        const visual = adapter._visual();
        typeText(visual.view, '/ta');
        keyDown(visual.view, 'Enter');
        expect(menuEl().querySelector('.plg-emd-slashgrid')).toBeTruthy();
        keyDown(visual.view, 'Escape');
        expect(menuVisible()).toBe(true);
        expect(menuEl().querySelector('.plg-emd-slashgrid')).toBeNull();
        expect(menuEl().querySelectorAll('.plg-emd-slashmenu-item').length).toBeGreaterThan(0);
        expect(visual.view.state.doc.textContent).toBe('/ta');
        keyDown(visual.view, 'Escape');
        expect(menuVisible()).toBe(false);
        expect(visual.view.state.doc.textContent).toBe('/ta');
        adapter.destroy();
        host.remove();
    }, 20000);

    test('mouse click applies an item', async () => {
        const { adapter, host } = await createAdapter({ value: '' });
        const visual = adapter._visual();
        typeText(visual.view, '/qu');
        expect(menuVisible()).toBe(true);
        const item = Array.from(menuEl().querySelectorAll('.plg-emd-slashmenu-item'))
            .find((el) => el.textContent.indexOf('Quote') !== -1);
        expect(item).toBeTruthy();
        item.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }));
        expect(menuVisible()).toBe(false);
        expect(visual.view.state.doc.firstChild.type.name).toBe('blockquote');
        adapter.destroy();
        host.remove();
    }, 20000);

    test('grid cell click inserts the hovered table size', async () => {
        const { adapter, host } = await createAdapter({ value: '' });
        const visual = adapter._visual();
        typeText(visual.view, '/ta');
        keyDown(visual.view, 'Enter');
        const cell = menuEl().querySelector('.plg-emd-slashgrid-cell[data-r="2"][data-c="5"]');
        expect(cell).toBeTruthy();
        cell.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }));
        expect(menuVisible()).toBe(false);
        const text = adapter.getText();
        expect(text).toContain('| A | B | C | D | E |');
        adapter.destroy();
        host.remove();
    }, 20000);

    test('no menu in read-only mode, no math item when math is disabled', async () => {
        const readOnly = await createAdapter({ value: '', readOnly: true });
        const roView = readOnly.adapter._visual().view;
        roView.dispatch(roView.state.tr.insertText('/', 1));
        expect(menuVisible()).toBe(false);
        readOnly.adapter.destroy();
        readOnly.host.remove();

        const noMath = await createAdapter({ value: '', math: false });
        typeText(noMath.adapter._visual().view, '/');
        expect(menuVisible()).toBe(true);
        const labels = Array.from(menuEl().querySelectorAll('.plg-emd-slashmenu-label')).map((el) => el.textContent);
        expect(labels).not.toContain('Math block');
        expect(labels).toContain('Code block');
        noMath.adapter.destroy();
        noMath.host.remove();
    }, 20000);
});

describe('math typing hints', () => {
    const hintEl = (host) => host.querySelector('.plg-emd-mathhint');

    test('first $ shows the block hint without affecting markdown or dirty state', async () => {
        const { adapter, host } = await createAdapter({ value: '' });
        const visual = adapter._visual();
        typeText(visual.view, '$');
        const hint = hintEl(host);
        expect(hint).toBeTruthy();
        expect(hint.textContent).toContain('block math');
        expect(adapter.getText()).not.toContain('block math');
        expect(adapter.getText()).toContain('$');
        adapter.destroy();
        host.remove();
    }, 20000);

    test('second $ converts to a math block and the hint disappears', async () => {
        const { adapter, host } = await createAdapter({ value: '' });
        const visual = adapter._visual();
        typeText(visual.view, '$');
        expect(hintEl(host)).toBeTruthy();
        typeText(visual.view, '$');
        expect(hintEl(host)).toBeNull();
        expect(visual.view.state.doc.firstChild.type.name).toBe('math_block');
        adapter.destroy();
        host.remove();
    }, 20000);

    test('unclosed $expr shows the inline hint for the first two characters, then hides', async () => {
        const { adapter, host } = await createAdapter({ value: '' });
        const visual = adapter._visual();
        typeText(visual.view, '$x');
        const hint = hintEl(host);
        expect(hint).toBeTruthy();
        expect(hint.textContent).toContain('inline math');
        typeText(visual.view, '^');
        expect(hintEl(host)).toBeTruthy();
        // noise reduction: from the third character on the hint gets out of the way
        typeText(visual.view, '2');
        expect(hintEl(host)).toBeNull();
        typeText(visual.view, '$');
        expect(countInlineNodes(visual.view, 'math_inline')).toBe(1);
        expect(adapter.getText()).toContain('$x^2$');
        adapter.destroy();
        host.remove();
    }, 20000);

    test('closing $ converts immediately even though the inline hint has already hidden', async () => {
        const { adapter, host } = await createAdapter({ value: '' });
        const visual = adapter._visual();
        typeText(visual.view, '$xyz');
        expect(hintEl(host)).toBeNull();
        typeText(visual.view, '$');
        expect(countInlineNodes(visual.view, 'math_inline')).toBe(1);
        expect(adapter.getText()).toContain('$xyz$');
        adapter.destroy();
        host.remove();
    }, 20000);

    test('inline math conversion fires at the closing $ with no trailing space typed', async () => {
        const { adapter, host } = await createAdapter({ value: '' });
        const visual = adapter._visual();
        typeText(visual.view, 'see $y=x^2$');
        expect(countInlineNodes(visual.view, 'math_inline')).toBe(1);
        expect(adapter.getText()).toContain('see $y=x^2$');
        adapter.destroy();
        host.remove();
    }, 20000);

    test('no hint mid-line, with trailing whitespace, or when math is disabled', async () => {
        const mid = await createAdapter({ value: '' });
        typeText(mid.adapter._visual().view, 'cost is $');
        expect(hintEl(mid.host)).toBeNull();
        mid.adapter.destroy();
        mid.host.remove();

        const trailing = await createAdapter({ value: '' });
        typeText(trailing.adapter._visual().view, '$x ');
        expect(hintEl(trailing.host)).toBeNull();
        trailing.adapter.destroy();
        trailing.host.remove();

        const noMath = await createAdapter({ value: '', math: false });
        typeText(noMath.adapter._visual().view, '$');
        expect(hintEl(noMath.host)).toBeNull();
        noMath.adapter.destroy();
        noMath.host.remove();
    }, 20000);
});

describe('W-284 strikethrough typing', () => {
    function countStruck(view) {
        let count = 0;
        view.state.doc.descendants((node) => {
            if (node.isText && node.marks.some((m) => m.type.name === 'strike_through')) {
                count++;
            }
            return true;
        });
        return count;
    }

    test('typing ~~text~~ converts to strikethrough and serializes back to ~~text~~', async () => {
        const { adapter, host } = await createAdapter({ value: '' });
        const visual = adapter._visual();
        typeText(visual.view, '~~gone~~');
        expect(countStruck(visual.view)).toBe(1);
        expect(adapter.getText()).toContain('~~gone~~');
        adapter.destroy();
        host.remove();
    }, 20000);

    test('typing ~~ without a closing pair stays plain text', async () => {
        const { adapter, host } = await createAdapter({ value: '' });
        const visual = adapter._visual();
        typeText(visual.view, 'a ~~open');
        expect(countStruck(visual.view)).toBe(0);
        adapter.destroy();
        host.remove();
    }, 20000);

    test('strike toolbar command toggles the mark on the selection', async () => {
        const { adapter, host } = await createAdapter({ value: '' });
        const visual = adapter._visual();
        typeText(visual.view, 'plain');
        const TextSelection = visual.view.state.selection.constructor;
        const doc = visual.view.state.doc;
        visual.view.dispatch(visual.view.state.tr.setSelection(TextSelection.create(doc, 1, doc.content.size - 1)));
        visual.runCommand('strike');
        expect(countStruck(visual.view)).toBe(1);
        expect(adapter.getText()).toContain('~~plain~~');
        adapter.destroy();
        host.remove();
    }, 20000);
});

describe('W-284 paste URL over selection', () => {
    function pasteEvent(text) {
        return { clipboardData: { getData: (type) => (type === 'text/plain' ? text : '') } };
    }
    function selectAll(view) {
        const TextSelection = view.state.selection.constructor;
        view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1, view.state.doc.content.size - 1)));
    }
    function linkHref(view) {
        let href = null;
        view.state.doc.descendants((node) => {
            const link = node.marks.find((m) => m.type.name === 'link');
            if (link) {
                href = link.attrs.href;
            }
            return true;
        });
        return href;
    }

    test('URL pasted over selected text wraps it in a link', async () => {
        const { adapter, host } = await createAdapter({ value: '' });
        const visual = adapter._visual();
        typeText(visual.view, 'click here');
        selectAll(visual.view);
        const handled = visual.view.someProp('handlePaste', (f) => f(visual.view, pasteEvent('https://example.com/x')));
        expect(handled).toBe(true);
        expect(linkHref(visual.view)).toBe('https://example.com/x');
        expect(visual.view.state.doc.textContent).toBe('click here');
        expect(adapter.getText()).toContain('[click here](https://example.com/x)');
        adapter.destroy();
        host.remove();
    }, 20000);

    test('URL pasted with an empty selection falls through to plain-text paste', async () => {
        const { adapter, host } = await createAdapter({ value: '' });
        const visual = adapter._visual();
        visual.view.someProp('handlePaste', (f) => f(visual.view, pasteEvent('https://example.com/x')));
        expect(visual.view.state.doc.textContent).toContain('https://example.com/x');
        adapter.destroy();
        host.remove();
    }, 20000);

    test('non-URL pasted over a selection does not create a link', async () => {
        const { adapter, host } = await createAdapter({ value: '' });
        const visual = adapter._visual();
        typeText(visual.view, 'click here');
        selectAll(visual.view);
        visual.view.someProp('handlePaste', (f) => f(visual.view, pasteEvent('hello world')));
        expect(linkHref(visual.view)).toBeNull();
        adapter.destroy();
        host.remove();
    }, 20000);
});

describe('W-284 token popup i18n', () => {
    test('popup button titles come from the i18n-expanded strings', async () => {
                const token = { ...WIKI_TOKEN, render: (raw) => ({ text: raw, href: '#x' }), onFollow: () => {} };
        const { adapter, host } = await createAdapter({ value: 'a [[target]] chip\n', tokens: [token] });
        host.querySelector('.plg-emd-token').dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }));
        const popup = document.querySelector('.plg-emd-token-popup');
        expect(popup).toBeTruthy();
        const titles = Array.from(popup.querySelectorAll('button')).map((b) => b.title);
        expect(titles).toEqual(['Copy', 'Edit', 'Remove']);
        adapter.destroy();
        host.remove();
    }, 20000);
});

describe('W-284 slash menu custom tokens', () => {
    const MENU_TOKEN = {
        name: 'wiki',
        pattern: '\\[\\[[^\\]\\n]+\\]\\]',
        label: 'Wiki link',
        keywords: ['alias', 'page'],
        menuHint: '[[',
        insertText: '[[#target]]',
        insertSelection: { start: 2, end: 9 }
    };
    const menuEl = () => document.querySelector('.plg-emd-slashmenu');
    const menuVisible = () => {
        const el = menuEl();
        return !!(el && el.style.display !== 'none');
    };
    const keyDown = (view, key) => {
        view.dom.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    };

    test('token with label appears in the menu with its hint, filtered by keywords', async () => {
        const { adapter, host } = await createAdapter({ value: '', tokens: [MENU_TOKEN] });
        const visual = adapter._visual();
        typeText(visual.view, '/page');
        expect(menuVisible()).toBe(true);
        const labels = Array.from(menuEl().querySelectorAll('.plg-emd-slashmenu-label')).map((el) => el.textContent);
        expect(labels).toContain('Wiki link');
        const item = Array.from(menuEl().querySelectorAll('.plg-emd-slashmenu-item'))
            .find((el) => el.textContent.indexOf('Wiki link') !== -1);
        expect(item.textContent).toContain('[[');
        adapter.destroy();
        host.remove();
    }, 20000);

    test('token without label never appears in the menu', async () => {
        const { adapter, host } = await createAdapter({ value: '', tokens: [{ name: 'wiki', pattern: MENU_TOKEN.pattern }] });
        const visual = adapter._visual();
        typeText(visual.view, '/wiki');
        const labels = menuEl() ? Array.from(menuEl().querySelectorAll('.plg-emd-slashmenu-label')).map((el) => el.textContent) : [];
        expect(labels.some((l) => /wiki/i.test(l))).toBe(false);
        adapter.destroy();
        host.remove();
    }, 20000);

    test('Enter inserts the placeholder token and opens the editor pinned with preselection', async () => {
        const { adapter, host } = await createAdapter({ value: '', tokens: [MENU_TOKEN] });
        const visual = adapter._visual();
        typeText(visual.view, '/wiki');
        expect(menuVisible()).toBe(true);
        keyDown(visual.view, 'Enter');
        expect(menuVisible()).toBe(false);
        // query replaced by the placeholder chip
        expect(countInlineNodes(visual.view, 'jp_token')).toBe(1);
        expect(visual.view.state.doc.textContent).not.toContain('/wiki');
        // pinned editor open with the target range preselected
        const popup = document.querySelector('.plg-emd-token-popup');
        expect(popup).toBeTruthy();
        const input = popup.querySelector('input');
        expect(input).toBeTruthy();
        expect(input.value).toBe('[[#target]]');
        expect(input.selectionStart).toBe(2);
        expect(input.selectionEnd).toBe(9);
        // type a replacement target and commit with Enter
        input.value = '[[#sales]]';
        input.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        expect(document.querySelector('.plg-emd-token-popup')).toBeNull();
        expect(adapter.getText()).toContain('[[#sales]]');
        expect(adapter.getText()).not.toContain('#target');
        adapter.destroy();
        host.remove();
    }, 20000);

    test('Escape while pinned removes the inserted placeholder token', async () => {
        const { adapter, host } = await createAdapter({ value: '', tokens: [MENU_TOKEN] });
        const visual = adapter._visual();
        typeText(visual.view, '/wiki');
        keyDown(visual.view, 'Enter');
        const input = document.querySelector('.plg-emd-token-popup input');
        expect(input).toBeTruthy();
        input.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        expect(document.querySelector('.plg-emd-token-popup')).toBeNull();
        expect(countInlineNodes(visual.view, 'jp_token')).toBe(0);
        expect(adapter.getText()).not.toContain('#target');
        adapter.destroy();
        host.remove();
    }, 20000);

    test('click outside while pinned commits a modified input, removes an untouched one', async () => {
        const { adapter, host } = await createAdapter({ value: '', tokens: [MENU_TOKEN] });
        const visual = adapter._visual();
        typeText(visual.view, '/wiki');
        keyDown(visual.view, 'Enter');
        // untouched: click away drops the placeholder
        document.body.dispatchEvent(new dom.window.MouseEvent('mousedown', { bubbles: true, cancelable: true }));
        expect(countInlineNodes(visual.view, 'jp_token')).toBe(0);
        expect(adapter.getText()).not.toContain('#target');
        // modified: click away commits
        typeText(visual.view, '/wiki');
        keyDown(visual.view, 'Enter');
        const input = document.querySelector('.plg-emd-token-popup input');
        input.value = '[[#typed]]';
        document.body.dispatchEvent(new dom.window.MouseEvent('mousedown', { bubbles: true, cancelable: true }));
        expect(document.querySelector('.plg-emd-token-popup')).toBeNull();
        expect(adapter.getText()).toContain('[[#typed]]');
        adapter.destroy();
        host.remove();
    }, 20000);
});

describe('W-286 multi-entry token insertion', () => {
    const WIKI_BARE = {
        name: 'wiki',
        pattern: '\\[\\[[^\\]\\|\\n]+\\]\\]',
        label: 'Wiki link',
        menuHint: '[[',
        insertText: '[[#target]]',
        insertSelection: { start: 2, end: 9 }
    };
    const WIKI_LABELED = {
        name: 'wikiLabel',
        pattern: '\\[\\[[^\\]\\|\\n]+(\\]\\[|\\|)[^\\]\\n]+\\]\\]',
        label: 'Wiki link with label',
        menuHint: '[[\u00b7][\u00b7]]',
        insertText: '[[#target][Label]]',
        insertSelection: { start: 2, end: 9 }
    };
    const menuEl = () => document.querySelector('.plg-emd-slashmenu');
    const keyDown = (view, key) => {
        view.dom.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    };
    const tokenAttrs = (view) => {
        const out = [];
        view.state.doc.descendants((node) => {
            if (node.type.name === 'jp_token') {
                out.push({ tokenName: node.attrs.tokenName, value: node.attrs.value });
            }
            return true;
        });
        return out;
    };
    const openTokenEditor = async (host) => {
        host.querySelector('.plg-emd-token').dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }));
        const popup = document.querySelector('.plg-emd-token-popup');
        Array.from(popup.querySelectorAll('button')).find((b) => b.title === 'Edit')
            .dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }));
        return document.querySelector('.plg-emd-token-popup input');
    };

    test('both family entries appear in the menu with their own labels', async () => {
        const { adapter, host } = await createAdapter({ value: '', tokens: [WIKI_BARE, WIKI_LABELED] });
        const visual = adapter._visual();
        typeText(visual.view, '/wiki');
        const labels = Array.from(menuEl().querySelectorAll('.plg-emd-slashmenu-label')).map((el) => el.textContent);
        expect(labels).toContain('Wiki link');
        expect(labels).toContain('Wiki link with label');
        adapter.destroy();
        host.remove();
    }, 20000);

    test('labeled entry insertion forms a chip and pins the editor with preselection', async () => {
        const { adapter, host } = await createAdapter({ value: '', tokens: [WIKI_BARE, WIKI_LABELED] });
        const visual = adapter._visual();
        typeText(visual.view, '/label');
        keyDown(visual.view, 'Enter');
        expect(countInlineNodes(visual.view, 'jp_token')).toBe(1);
        expect(tokenAttrs(visual.view)[0]).toEqual({ tokenName: 'wikiLabel', value: '[[#target][Label]]' });
        const input = document.querySelector('.plg-emd-token-popup input');
        expect(input).toBeTruthy();
        expect(input.value).toBe('[[#target][Label]]');
        expect(input.selectionStart).toBe(2);
        expect(input.selectionEnd).toBe(9);
        adapter.destroy();
        host.remove();
    }, 20000);

    test('pin-by-value: pinning works when the scan claims the text as a different token', async () => {
        // pipe-form insertText matches the broad bare pattern too (pipe is a normal
        // character there), so the scan claims the chip as 'wiki' although the menu
        // entry is 'wikiLabel'; matching by value still finds the chip and pins
        const broad = { name: 'wiki', pattern: '\\[\\[[^\\]\\n]+\\]\\]', label: 'Wiki link', insertText: '[[#target]]', insertSelection: { start: 2, end: 9 } };
        const pipeLabeled = {
            name: 'wikiLabel',
            pattern: '\\[\\[[^\\]\\n]+\\|[^\\]\\n]+\\]\\]',
            label: 'Wiki link with label',
            insertText: '[[#target|Label]]',
            insertSelection: { start: 2, end: 9 }
        };
        const { adapter, host } = await createAdapter({ value: '', tokens: [broad, pipeLabeled] });
        const visual = adapter._visual();
        typeText(visual.view, '/label');
        keyDown(visual.view, 'Enter');
        expect(countInlineNodes(visual.view, 'jp_token')).toBe(1);
        expect(tokenAttrs(visual.view)[0].tokenName).toBe('wiki');
        const input = document.querySelector('.plg-emd-token-popup input');
        expect(input).toBeTruthy();
        expect(input.value).toBe('[[#target|Label]]');
        adapter.destroy();
        host.remove();
    }, 20000);

    test('cross-form editing morphs the chip into the matching token', async () => {
        const { adapter, host } = await createAdapter({ value: 'a [[#a]] chip\n', tokens: [WIKI_BARE, WIKI_LABELED] });
        const visual = adapter._visual();
        expect(tokenAttrs(visual.view)).toEqual([{ tokenName: 'wiki', value: '[[#a]]' }]);
        const input = await openTokenEditor(host);
        input.value = '[[#a][b]]';
        input.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        expect(document.querySelector('.plg-emd-token-popup')).toBeNull();
        // still a chip - now of the labeled form - not unwrapped plain text
        expect(countInlineNodes(visual.view, 'jp_token')).toBe(1);
        expect(tokenAttrs(visual.view)).toEqual([{ tokenName: 'wikiLabel', value: '[[#a][b]]' }]);
        expect(adapter.getText()).toContain('[[#a][b]]');
        adapter.destroy();
        host.remove();
    }, 20000);

    test('editing into text matching no pattern still unwraps to plain text', async () => {
        const { adapter, host } = await createAdapter({ value: 'a [[#a]] chip\n', tokens: [WIKI_BARE, WIKI_LABELED] });
        const visual = adapter._visual();
        const input = await openTokenEditor(host);
        input.value = 'plain text';
        input.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        expect(countInlineNodes(visual.view, 'jp_token')).toBe(0);
        expect(adapter.getText()).toContain('plain text');
        adapter.destroy();
        host.remove();
    }, 20000);

    test('setup warning when insertText matches no token pattern', async () => {
        const warnings = [];
        const origWarn = console.warn;
        console.warn = (msg) => warnings.push(msg);
        const bad = { name: 'wiki', pattern: WIKI_BARE.pattern, label: 'Wiki link', insertText: '<<not-a-token>>', insertSelection: { start: 0, end: 1 } };
        const { adapter, host } = await createAdapter({ value: '', tokens: [bad] });
        console.warn = origWarn;
        expect(warnings.some((w) => w.indexOf('matches no token pattern') !== -1)).toBe(true);
        adapter.destroy();
        host.remove();
    }, 20000);

    test('setup warning when insertText matches multiple token patterns', async () => {
        const warnings = [];
        const origWarn = console.warn;
        console.warn = (msg) => warnings.push(msg);
        const broad = { name: 'wiki', pattern: '\\[\\[[^\\]\\n]+\\]\\]', label: 'Wiki link', insertText: '[[#target]]', insertSelection: { start: 2, end: 9 } };
        const overlapping = { name: 'wikiLabel', pattern: '\\[\\[[^\\]\\n]+\\]\\]', label: 'Wiki link with label', insertText: '[[#x]]', insertSelection: { start: 2, end: 4 } };
        const { adapter, host } = await createAdapter({ value: '', tokens: [broad, overlapping] });
        console.warn = origWarn;
        expect(warnings.some((w) => w.indexOf('token patterns') !== -1 && w.indexOf('ambiguous') !== -1)).toBe(true);
        adapter.destroy();
        host.remove();
    }, 20000);

    test('no setup warning for a well-formed disjoint family', async () => {
        const warnings = [];
        const origWarn = console.warn;
        console.warn = (msg) => warnings.push(msg);
        const { adapter, host } = await createAdapter({ value: '', tokens: [WIKI_BARE, WIKI_LABELED] });
        console.warn = origWarn;
        expect(warnings.length).toBe(0);
        adapter.destroy();
        host.remove();
    }, 20000);
});

// EOF plugins/edit-markdown/webapp/tests/unit/client.test.js

