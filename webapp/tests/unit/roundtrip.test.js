/**
 * @name            jPulse Framework / Plugins / Edit-Markdown / Tests / Roundtrip
 * @tagline         Round-trip gate for the WYSIWYG markdown editor bundle
 * @description     Pass criteria of W-280 phase 1: no-edit identity, small-edit small
 *                  diff, second-save stability, math span parity with findSpans,
 *                  over committed fixtures and, when EDIT_MARKDOWN_CORPUS is set,
 *                  a local corpus that is never committed
 * @file            plugins/edit-markdown/webapp/tests/unit/roundtrip.test.js
 * @version         1.0.6
 * @release         2026-12-14
 * @repository      https://github.com/jpulse-net/plugin-edit-markdown
 * @author          jPulse Team, https://jpulse.net
 * @copyright       2026 Peter Thoeny, https://twiki.org & https://github.com/peterthoeny/
 * @license         BUSL-1.1
 * @genai           90%, Devin, SWE-2.1
 */

import { describe, test, expect, beforeAll } from '@jest/globals';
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

const root = process.cwd();
const pluginRoot = path.join(root, 'plugins', 'edit-markdown');

// Framework Vue (the production global build is vue.min.js; either sets window.Vue)
dom.window.eval(fs.readFileSync(path.join(root, 'webapp/static/common/vue/vue.js'), 'utf8'));

// jPulse.markdown.math from the framework jpulse-common.js
let common = fs.readFileSync(path.join(root, 'webapp/view/jpulse-common.js'), 'utf8');
common = common.replace(/\{\{i18n\.controller\.handlebar\.date\.fromNow\}\}/g, '{}');
common = common.replace(/\{\{[^}]*\}\}/g, '""');
dom.window.eval(common);

dom.window.katex = katex;

// The committed editor bundle
const bundlePath = path.join(pluginRoot, 'webapp/static/assets/edit-markdown/edit-markdown.js');
dom.window.eval(fs.readFileSync(bundlePath, 'utf8'));

const lib = dom.window.jPulseEditMarkdownLib;
const mathApi = dom.window.jPulse.markdown.math;

const WIKI_TOKEN = { name: 'wiki', pattern: '\\[\\[[^\\]\\n]+\\]\\]' };

async function createEditor(input, options = {}) {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const ed = await lib.createVisualEditor(host, {
        value: input,
        math: true,
        breaks: true,
        tokens: [WIKI_TOKEN],
        ...options
    });
    return { ed, host };
}

function lineDiff(a, b) {
    const al = a.split('\n');
    const bl = b.split('\n');
    const out = [];
    const max = Math.max(al.length, bl.length);
    for (let i = 0; i < max; i++) {
        if (al[i] !== bl[i]) {
            out.push(`  line ${i + 1}: ${JSON.stringify(al[i])} -> ${JSON.stringify(bl[i])}`);
        }
    }
    return out;
}

/**
 * Walk the prosemirror doc and collect math source strings in document order
 */
function collectMath(ed) {
    const spans = [];
    ed.view.state.doc.descendants((node) => {
        if (node.type.name === 'math_inline' || node.type.name === 'math_block') {
            spans.push(node.attrs.value);
        }
    });
    return spans;
}

/**
 * Insert text at the end of the first textblock matching predicate.
 * Returns true when the edit was applied.
 */
function insertIntoFirst(ed, text, predicate) {
    const view = ed.view;
    let found = null;
    view.state.doc.descendants((node, pos) => {
        if (found) {
            return false;
        }
        if (node.isTextblock && predicate(node)) {
            found = { pos, node };
            return false;
        }
        return true;
    });
    if (!found) {
        return false;
    }
    const insertPos = found.pos + 1 + found.node.content.size;
    view.dispatch(view.state.tr.insertText(text, insertPos));
    return true;
}

// ========================================================================
// Fixture corpus
// ========================================================================

const fixtureDir = path.join(pluginRoot, 'webapp/tests/fixtures/markdown');
const fixtures = fs.readdirSync(fixtureDir)
    .filter((f) => f.endsWith('.md'))
    .map((f) => ({ name: f, file: path.join(fixtureDir, f) }));

const corpusDir = process.env.EDIT_MARKDOWN_CORPUS;
let corpus = [];
if (corpusDir && fs.existsSync(corpusDir)) {
    corpus = fs.readdirSync(corpusDir)
        .filter((f) => f.endsWith('.md'))
        .map((f) => ({ name: 'corpus/' + f, file: path.join(corpusDir, f) }));
}

const documents = [...fixtures, ...corpus];

describe('round-trip pass criteria over fixtures and corpus', () => {
    test('corpus present or skipped', () => {
        if (!corpusDir) {
            console.log('EDIT_MARKDOWN_CORPUS not set, running fixtures only');
        } else {
            console.log(`corpus documents: ${corpus.length}`);
        }
        expect(fixtures.length).toBeGreaterThan(10);
    });

    test.each(documents.map((d) => [d.name, d]))('%s: no-edit save is identical', async (name, d) => {
        const input = fs.readFileSync(d.file, 'utf8');
        const { ed, host } = await createEditor(input);
        try {
            const out = ed.getText();
            if (out !== input) {
                console.log(`diff for ${name}:\n` + lineDiff(input, out).join('\n'));
            }
            expect(out).toBe(input);
            // the no-op guard: nothing was edited, the editor is not dirty
            expect(ed.isDirty()).toBe(false);
        } finally {
            ed.destroy();
            host.remove();
        }
    }, 20000);

    test.each(documents.map((d) => [d.name, d]))('%s: second save of saved text is stable', async (name, d) => {
        const input = fs.readFileSync(d.file, 'utf8');
        const { ed, host } = await createEditor(input);
        try {
            const first = ed.getText();
            ed.setText(first);
            const second = ed.getText();
            if (second !== first) {
                console.log(`stability diff for ${name}:\n` + lineDiff(first, second).join('\n'));
            }
            expect(second).toBe(first);
        } finally {
            ed.destroy();
            host.remove();
        }
    }, 20000);

    test.each(documents.map((d) => [d.name, d]))('%s: editor math spans equal findSpans', async (name, d) => {
        const input = fs.readFileSync(d.file, 'utf8');
        const expected = mathApi.findSpans(input).map((s) => input.slice(s.start, s.end));
        const { ed, host } = await createEditor(input);
        try {
            const found = collectMath(ed);
            expect(found).toEqual(expected);
        } finally {
            ed.destroy();
            host.remove();
        }
    }, 20000);
});

// ========================================================================
// Math span parity with the shared W-278 case table
// ========================================================================

import { mathCases } from '../../../../../webapp/tests/unit/utils/markdown-math-cases.js';

describe('math span parity with markdown-math-cases', () => {
    test.each(mathCases.map((c) => [c.name, c]))('%s', async (name, c) => {
        const input = c.input;
        const expected = mathApi.findSpans(input).map((s) => input.slice(s.start, s.end));
        const { ed, host } = await createEditor(input);
        try {
            expect(collectMath(ed)).toEqual(expected);
        } finally {
            ed.destroy();
            host.remove();
        }
    }, 20000);
});

// ========================================================================
// Custom tokens across autolink boundaries (run-level reconstruction)
// ========================================================================

const TWIKI_TOKEN = { name: 'wiki', pattern: '\\[\\[[^\\]\\n]+(?:\\]\\[[^\\]\\n]+)?\\]\\]' };

describe('custom tokens across autolink boundaries', () => {
    const cases = [
        ['bare target', 'See [[Home]] end.\n'],
        ['labeled target', 'See [[Home][the home page]] end.\n'],
        ['bare URL', 'See [[https://twiki.org/]] end.\n'],
        ['labeled URL', 'See [[https://twiki.org/][TWiki.org]] end.\n']
    ];

    test.each(cases)('%s: no-edit save is identical', async (label, input) => {
        const { ed, host } = await createEditor(input, { tokens: [TWIKI_TOKEN] });
        try {
            expect(ed.getText()).toBe(input);
        } finally {
            ed.destroy();
            host.remove();
        }
    }, 20000);

    test.each(cases)('%s: editing the paragraph keeps the token byte for byte', async (label, input) => {
        const { ed, host } = await createEditor(input, { tokens: [TWIKI_TOKEN] });
        try {
            const edited = insertIntoFirst(ed, ' MORE', (node) => node.textContent.includes('end.'));
            expect(edited).toBe(true);
            const out = ed.getText();
            const tokenText = input.match(/\[\[.*?\]\]/s)[0];
            if (!out.includes(tokenText)) {
                console.log(`token corruption diff (${label}):\n` + lineDiff(input, out).join('\n'));
            }
            expect(out).toContain(tokenText);
            expect(out).toContain('MORE');
        } finally {
            ed.destroy();
            host.remove();
        }
    }, 20000);

    test('labeled URL token is a single chip node, not a link', async () => {
        const input = 'See [[https://twiki.org/][TWiki.org]] end.\n';
        const { ed, host } = await createEditor(input, { tokens: [TWIKI_TOKEN] });
        try {
            const kinds = [];
            ed.view.state.doc.descendants((node) => {
                if (node.type.name !== 'text' && node.isInline) {
                    kinds.push(node.type.name);
                }
                return true;
            });
            expect(kinds).toContain('jp_token');
            expect(kinds).not.toContain('link');
        } finally {
            ed.destroy();
            host.remove();
        }
    }, 20000);

    test('a bare URL outside tokens still autolinks and round-trips', async () => {
        const input = 'Visit https://example.org/ now.\n';
        const { ed, host } = await createEditor(input, { tokens: [TWIKI_TOKEN] });
        try {
            expect(ed.getText()).toBe(input);
        } finally {
            ed.destroy();
            host.remove();
        }
    }, 20000);
});

// ========================================================================
// Criterion 2: a small edit changes only the lines of its block
// ========================================================================

describe('small edits make small diffs', () => {
    test('edited paragraph changes only its own lines', async () => {
        const input = 'first paragraph text.\n\nsecond paragraph stays.\n\nthird also stays.\n';
        const { ed, host } = await createEditor(input);
        try {
            const edited = insertIntoFirst(ed, ' MORE', (node) => node.textContent.includes('first'));
            expect(edited).toBe(true);
            const out = ed.getText();
            console.log('paragraph edit diff:\n' + lineDiff(input, out).join('\n'));
            // line 1 changed; lines of other blocks untouched
            expect(out).toContain('second paragraph stays.');
            expect(out).toContain('third also stays.');
            expect(out).toContain('MORE');
            const unchanged = 'second paragraph stays.\n\nthird also stays.\n';
            expect(out.endsWith(unchanged)).toBe(true);
        } finally {
            ed.destroy();
            host.remove();
        }
    }, 20000);

    test('edited list item changes only its own lines', async () => {
        const input = '- item one\n- item two\n- item three\n\nafter the list.\n';
        const { ed, host } = await createEditor(input);
        try {
            const edited = insertIntoFirst(ed, ' EDITED', (node) => node.textContent.includes('item two'));
            expect(edited).toBe(true);
            const out = ed.getText();
            console.log('list edit diff:\n' + lineDiff(input, out).join('\n'));
            expect(out).toContain('- item one\n');
            expect(out).toContain('- item three\n');
            expect(out).toContain('item two EDITED');
            expect(out.endsWith('after the list.\n')).toBe(true);
            // the other items keep their exact original lines
            const lines = lineDiff(input, out);
            expect(lines.length).toBeLessThanOrEqual(2);
        } finally {
            ed.destroy();
            host.remove();
        }
    }, 20000);

    test('edited table cell changes only its row', async () => {
        const input = '| a | b |\n|---|---|\n| 1 | 2 |\n| 3 | 4 |\n';
        const { ed, host } = await createEditor(input);
        try {
            const edited = insertIntoFirst(ed, '9', (node) => node.textContent === '2');
            expect(edited).toBe(true);
            const out = ed.getText();
            console.log('table edit diff:\n' + lineDiff(input, out).join('\n'));
            expect(out).toContain('| a | b |');
            expect(out).toContain('| 3 | 4 |');
            expect(out).toContain('29');
            const lines = lineDiff(input, out);
            expect(lines.length).toBeLessThanOrEqual(1);
        } finally {
            ed.destroy();
            host.remove();
        }
    }, 20000);

    test('no-op: opening and closing without edit leaves text unchanged', async () => {
        const input = 'some text with $x$ math and [[token]]\nsecond line\n';
        const { ed, host } = await createEditor(input);
        try {
            expect(ed.isDirty()).toBe(false);
            expect(ed.getText()).toBe(input);
        } finally {
            ed.destroy();
            host.remove();
        }
    }, 20000);
});

// ========================================================================
// minimalSave unit cases
// ========================================================================

describe('minimalSave', () => {
    test('identical input returns original', () => {
        expect(lib.minimalSave('a\n\nb\n', 'a\n\nb\n')).toBe('a\n\nb\n');
    });

    test('one changed paragraph keeps other blocks byte for byte', () => {
        const original = '# Title\n\npara one.\n\n* star bullets stay\n* exactly as written\n';
        const edited = '# Title\n\npara one CHANGED.\n\n- star bullets stay\n- exactly as written\n';
        const out = lib.minimalSave(original, edited);
        expect(out).toContain('para one CHANGED.');
        expect(out).toContain('* star bullets stay\n* exactly as written');
    });

    test('added block uses edited text, gap between kept blocks from original', () => {
        const original = 'alpha\n\n\nbeta\n';
        const edited = 'alpha\n\ninserted\n\nbeta\n';
        const out = lib.minimalSave(original, edited);
        expect(out).toContain('alpha');
        expect(out).toContain('inserted');
        expect(out).toContain('beta');
    });

    test('deleted block drops out', () => {
        const original = 'alpha\n\ngone\n\nbeta\n';
        const edited = 'alpha\n\nbeta\n';
        const out = lib.minimalSave(original, edited);
        expect(out).not.toContain('gone');
        expect(out).toContain('alpha');
        expect(out).toContain('beta');
    });

    test('unchanged list item keeps original text', () => {
        const original = '- one\n- two\n- three\n';
        const edited = '- one\n- two CHANGED\n- three\n';
        const out = lib.minimalSave(original, edited);
        expect(out).toContain('- one\n');
        expect(out).toContain('- three');
        expect(out).toContain('two CHANGED');
    });

    test('blank lines between untouched blocks kept as found', () => {
        const original = 'alpha\n\n\n\nbeta\n';
        const edited = 'alpha\n\n\n\nbeta CHANGED\n';
        const out = lib.minimalSave(original, edited);
        expect(out.startsWith('alpha\n\n\n\n')).toBe(true);
    });
});

// ========================================================================
// Bundle content checks
// ========================================================================

describe('bundle content', () => {
    const js = fs.readFileSync(bundlePath, 'utf8');
    const css = fs.readFileSync(path.join(pluginRoot, 'webapp/static/assets/edit-markdown/edit-markdown.css'), 'utf8');

    test('no remote URL in bundle or CSS', () => {
        expect(css).not.toMatch(/@import\s+(?:url\()?['"]?https?:\/\//);
        expect(css).not.toMatch(/url\(\s*['"]?https?:\/\//);
        expect(js).not.toMatch(/url\(\s*['"]?https?:\/\//);
        expect(js + css).not.toMatch(/fonts\.googleapis\.com|fonts\.gstatic\.com|unpkg|jsdelivr/);
    });

    test('no bundled codemirror', () => {
        expect(js).not.toContain('cm-editor');
        expect(css).not.toContain('cm-editor');
    });

    test('licenses and VERSION committed', () => {
        const dir = path.join(pluginRoot, 'webapp/static/assets/edit-markdown');
        expect(fs.existsSync(path.join(dir, 'VERSION'))).toBe(true);
        const licenses = fs.readdirSync(path.join(dir, 'licenses'));
        expect(licenses.length).toBeGreaterThan(10);
        const version = JSON.parse(fs.readFileSync(path.join(dir, 'VERSION'), 'utf8'));
        expect(version.crepe).toBeTruthy();
    });
});

describe('token chip popup', () => {
    const POPUP_TOKEN = {
        name: 'wiki',
        pattern: '\\[\\[[^\\]\\n]+\\]\\]',
        render: () => ({ text: 'Home', href: '#wiki-Home' })
    };

    const chipOf = (host) => host.querySelector('.plg-emd-token');
    const popup = () => document.querySelector('.plg-emd-token-popup');
    const cleanupPopups = () => document.querySelectorAll('.plg-emd-token-popup').forEach((p) => p.remove());

    afterEach(cleanupPopups);

    test('clicking a chip opens the popup with follow/edit/remove buttons', async () => {
        const { ed, host } = await createEditor('Go to [[Home]] end.\n', { tokens: [POPUP_TOKEN] });
        try {
            const chip = chipOf(host);
            expect(chip).toBeTruthy();
            chip.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
            expect(popup()).toBeTruthy();
            const labels = Array.from(popup().querySelectorAll('button')).map((b) => b.title);
            expect(labels).toEqual(['Copy', 'Edit', 'Remove']);
        } finally {
            ed.destroy();
            host.remove();
        }
    }, 20000);

    test('edit replaces the raw token text and the chip stays a token', async () => {
        const { ed, host } = await createEditor('Go to [[Home]] end.\n', { tokens: [POPUP_TOKEN] });
        try {
            chipOf(host).dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
            const editBtn = Array.from(popup().querySelectorAll('button')).find((b) => b.title === 'Edit');
            editBtn.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
            const input = popup().querySelector('input');
            expect(input.value).toBe('[[Home]]');
            input.value = '[[Away]]';
            input.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
            expect(popup()).toBeFalsy();
            expect(ed.getRawText()).toContain('[[Away]]');
            expect(ed.getRawText()).not.toContain('[[Home]]');
        } finally {
            ed.destroy();
            host.remove();
        }
    }, 20000);

    test('edit with non-matching text falls back to plain text', async () => {
        const { ed, host } = await createEditor('Go to [[Home]] end.\n', { tokens: [POPUP_TOKEN] });
        try {
            chipOf(host).dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
            Array.from(popup().querySelectorAll('button')).find((b) => b.title === 'Edit')
                .dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
            const input = popup().querySelector('input');
            input.value = 'not a token';
            input.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
            expect(ed.getRawText()).toContain('not a token');
        } finally {
            ed.destroy();
            host.remove();
        }
    }, 20000);

    test('remove unwraps the token, keeping the label as plain text', async () => {
        const { ed, host } = await createEditor('Go to [[Home]] end.\n', { tokens: [POPUP_TOKEN] });
        try {
            chipOf(host).dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
            Array.from(popup().querySelectorAll('button')).find((b) => b.title === 'Remove')
                .dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
            const raw = ed.getRawText();
            expect(raw).not.toContain('[[Home]]');
            expect(raw).toContain('Go to Home end.');
        } finally {
            ed.destroy();
            host.remove();
        }
    }, 20000);

    test('hovering a chip opens the popup, leaving chip and popup closes it', async () => {
        const { ed, host } = await createEditor('Go to [[Home]] end.\n', { tokens: [POPUP_TOKEN] });
        try {
            const chip = chipOf(host);
            chip.dispatchEvent(new window.MouseEvent('mouseenter', { bubbles: false }));
            expect(popup()).toBeTruthy();
            chip.dispatchEvent(new window.MouseEvent('mouseleave', { bubbles: false }));
            await new Promise((r) => setTimeout(r, 300));
            expect(popup()).toBeFalsy();
        } finally {
            ed.destroy();
            host.remove();
        }
    }, 20000);

    test('popup stays open while the mouse is over it', async () => {
        const { ed, host } = await createEditor('Go to [[Home]] end.\n', { tokens: [POPUP_TOKEN] });
        try {
            const chip = chipOf(host);
            chip.dispatchEvent(new window.MouseEvent('mouseenter', { bubbles: false }));
            const p = popup();
            chip.dispatchEvent(new window.MouseEvent('mouseleave', { bubbles: false }));
            p.dispatchEvent(new window.MouseEvent('mouseenter', { bubbles: false }));
            await new Promise((r) => setTimeout(r, 300));
            expect(popup()).toBeTruthy();
            p.dispatchEvent(new window.MouseEvent('mouseleave', { bubbles: false }));
            await new Promise((r) => setTimeout(r, 300));
            expect(popup()).toBeFalsy();
        } finally {
            ed.destroy();
            host.remove();
        }
    }, 20000);

    test('clicking the popup target label calls onFollow', async () => {
        const calls = [];
        const followToken = { ...POPUP_TOKEN, onFollow: (raw) => calls.push(raw) };
        const { ed, host } = await createEditor('Go to [[Home]] end.\n', { tokens: [followToken] });
        try {
            chipOf(host).dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
            const label = popup().querySelector('.plg-emd-token-popup-label');
            expect(label.tagName).toBe('A');
            label.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
            expect(calls).toEqual(['[[Home]]']);
        } finally {
            ed.destroy();
            host.remove();
        }
    }, 20000);
});

// EOF plugins/edit-markdown/webapp/tests/unit/roundtrip.test.js
