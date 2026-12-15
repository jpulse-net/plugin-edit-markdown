/**
 * @name            jPulse Framework / Plugins / Edit-Markdown / Bin / Src / Markdown Dialect
 * @tagline         Load/save transforms so the editor agrees with jPulse markdown rendering
 * @description     Math masking with jPulse.markdown.math.findSpans, custom tokens,
 *                  line breaks, serializer output style, and block-by-block minimalSave.
 *                  Pure functions, no milkdown or prosemirror imports
 * @file            plugins/edit-markdown/bin/src/markdown-dialect.js
 * @version         1.0.6
 * @release         2026-12-14
 * @repository      https://github.com/jpulse-net/plugin-edit-markdown
 * @author          jPulse Team, https://jpulse.net
 * @copyright       2026 Peter Thoeny, https://twiki.org & https://github.com/peterthoeny/
 * @license         BUSL-1.1
 * @genai           90%, Devin, SWE-2.1
 */

import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import { visit } from 'unist-util-visit';

// Private-use placeholders, same format as jPulse.markdown.math.mask
const PH_OPEN = '';
const PH_CLOSE = '';
const PH_RE = /\uE000(\d+)\uE001/g;

// W-278 closing punctuation: characters that may follow a closing dollar sign
const CLOSING_PUNCT = new Set(Array.from('?!.,:;)]}"\'*_~？！。，：；'));

function mathApi() {
    const api = typeof window !== 'undefined' && window.jPulse && window.jPulse.markdown && window.jPulse.markdown.math;
    if (!api || typeof api.findSpans !== 'function') {
        throw new Error('edit-markdown: window.jPulse.markdown.math is missing');
    }
    return api;
}

// ========================================================================
// Load: mask math spans before parsing
// ========================================================================

/**
 * Mask math spans in markdown source using the framework rule.
 * Block spans that sit on their own line inside a paragraph get blank lines added
 * around them, so micromark parses each as its own paragraph. Added blank lines do not
 * matter: positions of the masked text are never mapped back, math nodes carry their
 * original source text.
 * @param {string} text - Markdown source
 * @param {boolean} withMath - false passes the text through unchanged
 * @returns {Object} { text, originals } originals: span source strings by index
 */
export function maskMath(text, withMath) {
    if (!withMath || typeof text !== 'string' || text.indexOf('$') < 0) {
        return { text, originals: [] };
    }
    const spans = mathApi().findSpans(text);
    if (!spans.length) {
        return { text, originals: [] };
    }
    const originals = [];
    const blockIndex = [];
    let out = '';
    let pos = 0;
    spans.forEach((span, index) => {
        out += text.slice(pos, span.start) + PH_OPEN + index + PH_CLOSE;
        originals.push(text.slice(span.start, span.end));
        blockIndex.push(!!span.block);
        pos = span.end;
    });
    out += text.slice(pos);
    // Isolate block placeholders that share a paragraph with other text
    const lines = out.split('\n');
    const result = [];
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const m = line.match(/^\uE000(\d+)\uE001[ \t]*$/);
        if (m && blockIndex[Number(m[1])]) {
            const prev = result.length ? result[result.length - 1] : '';
            const next = i + 1 < lines.length ? lines[i + 1] : '';
            if (prev.trim() !== '') {
                result.push('');
            }
            result.push(line);
            if (next.trim() !== '') {
                result.push('');
            }
        } else {
            result.push(line);
        }
    }
    return { text: result.join('\n'), originals };
}

/**
 * Split a string at placeholders. Returns [{ text } | { index }]
 */
function splitAtPlaceholders(value) {
    const parts = [];
    let pos = 0;
    const re = new RegExp(PH_RE.source, 'g');
    let m;
    while ((m = re.exec(value)) !== null) {
        if (m.index > pos) {
            parts.push({ text: value.slice(pos, m.index) });
        }
        parts.push({ index: Number(m[1]) });
        pos = m.index + m[0].length;
    }
    if (pos < value.length) {
        parts.push({ text: value.slice(pos) });
    }
    return parts;
}

function spanInfo(originals, index) {
    const source = originals[index];
    if (source === undefined) {
        return null;
    }
    const block = source.startsWith('$$\n') || /^\$\$[ \t]*\n/.test(source);
    const display = block || source.startsWith('$$');
    let tex = source;
    if (block) {
        tex = source.replace(/^\$\$[ \t]*\n?/, '').replace(/\n?\$\$[ \t]*$/, '');
    } else if (display) {
        tex = source.slice(2, -2);
    } else {
        tex = source.slice(1, -1);
    }
    return { source, tex: tex.trim(), display, block };
}

/**
 * Unified plugin: replace placeholder text with inlineMath and math nodes.
 * Paragraphs that consist of exactly one block placeholder become a math node.
 * Created with the originals array from maskMath.
 */
export function mathRestorePluginFactory(originals) {
    return function mathRestorePlugin() {
        return (tree) => {
            // Block math: paragraph whose whole text is one block placeholder
            visit(tree, 'paragraph', (node, index, parent) => {
                if (!parent || index === null || index === undefined) {
                    return;
                }
                if (node.children.length !== 1 || node.children[0].type !== 'text') {
                    return;
                }
                const value = node.children[0].value;
                const m = value.match(/^\uE000(\d+)\uE001$/);
                if (!m) {
                    return;
                }
                const info = spanInfo(originals, Number(m[1]));
                if (!info || !info.block) {
                    return;
                }
                parent.children.splice(index, 1, {
                    type: 'math',
                    value: info.source,
                    data: { tex: info.tex, display: true, block: true }
                });
            });
            // Inline math: split text nodes at placeholders
            visit(tree, 'text', (node, index, parent) => {
                if (!parent || index === null || index === undefined) {
                    return;
                }
                if (node.value.indexOf(PH_OPEN) < 0) {
                    return;
                }
                const parts = splitAtPlaceholders(node.value);
                if (!parts.some((p) => p.index !== undefined)) {
                    return;
                }
                const replacement = [];
                for (const part of parts) {
                    if (part.index === undefined) {
                        if (part.text) {
                            replacement.push({ type: 'text', value: part.text });
                        }
                        continue;
                    }
                    const info = spanInfo(originals, part.index);
                    if (!info) {
                        replacement.push({ type: 'text', value: PH_OPEN + part.index + PH_CLOSE });
                        continue;
                    }
                    if (info.block) {
                        // Should have been isolated by maskMath; keep as text fallback
                        replacement.push({ type: 'text', value: info.source });
                    } else {
                        replacement.push({
                            type: 'inlineMath',
                            value: info.source,
                            data: { tex: info.tex, display: info.display, block: false }
                        });
                    }
                }
                parent.children.splice(index, 1, ...replacement);
                return [visit.SKIP, index + replacement.length];
            });
        };
    };
}

// ========================================================================
// Load: mask custom tokens before parsing
// ========================================================================

// Token placeholders use a different private-use pair than math, so both maskings
// apply to the same text without collision
const TPH_RE = /\uE002(\d+)\uE003/g;

/**
 * Mask custom token matches in markdown source, replacing each with a private-use
 * placeholder. Runs after maskMath, so math spans are already placeholders and can
 * never contain a token match. The scan is context-blind: matches inside code spans,
 * code blocks, or raw HTML are masked too and restored verbatim after parsing, so
 * byte-for-byte content is preserved everywhere while tokens form only in real text.
 * Token types apply in registration order; already masked regions are inert text
 * and cannot be re-matched by a later pattern.
 * @param {string} text - Markdown source, math already masked
 * @param {Array} tokens - [{ name, pattern }] pattern: regex source string or RegExp
 * @returns {Object} { text, originals } originals: [{ raw, name }] by index
 */
export function maskTokens(text, tokens) {
    const compiled = (tokens || [])
        .filter((t) => t && t.name && t.pattern)
        .map((t) => {
            const source = t.pattern instanceof RegExp ? t.pattern.source : String(t.pattern);
            return { name: t.name, re: new RegExp(source, 'g') };
        });
    if (!compiled.length || typeof text !== 'string') {
        return { text, originals: [] };
    }
    const originals = [];
    let out = text;
    for (const token of compiled) {
        out = out.replace(token.re, (match) => {
            const index = originals.length;
            originals.push({ raw: match, name: token.name });
            return '\uE002' + index + '\uE003';
        });
    }
    return { text: out, originals };
}

/**
 * Unified plugin: restore masked tokens. In text nodes a placeholder becomes a
 * jpToken node carrying the original raw text; in inlineCode, code, and html node
 * values the placeholder is replaced with the original text verbatim, because the
 * context-blind masking of maskTokens reaches there too. Created with the originals
 * array from maskTokens; reads the array contents at parse time.
 */
export function tokenRestorePluginFactory(originals) {
    const restoreValue = (value) => value.replace(TPH_RE, (m, idx) => {
        const entry = originals[Number(idx)];
        return entry ? entry.raw : m;
    });
    return function tokenRestorePlugin() {
        return (tree) => {
            // Chips: split text nodes at placeholders
            visit(tree, 'text', (node, index, parent) => {
                if (!parent || index === null || index === undefined) {
                    return;
                }
                if (node.value.indexOf('\uE002') < 0) {
                    return;
                }
                const parts = [];
                let pos = 0;
                const re = new RegExp(TPH_RE.source, 'g');
                let m;
                while ((m = re.exec(node.value)) !== null) {
                    if (m.index > pos) {
                        parts.push({ text: node.value.slice(pos, m.index) });
                    }
                    parts.push({ index: Number(m[1]) });
                    pos = m.index + m[0].length;
                }
                if (pos < node.value.length) {
                    parts.push({ text: node.value.slice(pos) });
                }
                const replacement = [];
                for (const part of parts) {
                    if (part.index === undefined) {
                        if (part.text) {
                            replacement.push({ type: 'text', value: part.text });
                        }
                        continue;
                    }
                    const entry = originals[part.index];
                    if (!entry) {
                        replacement.push({ type: 'text', value: '\uE002' + part.index + '\uE003' });
                    } else {
                        replacement.push({
                            type: 'jpToken',
                            value: entry.raw,
                            data: { name: entry.name }
                        });
                    }
                }
                parent.children.splice(index, 1, ...replacement);
                return [visit.SKIP, index + replacement.length];
            });
            // Verbatim restore inside code and raw HTML
            visit(tree, ['inlineCode', 'code', 'html'], (node) => {
                if (typeof node.value === 'string' && node.value.indexOf('\uE002') >= 0) {
                    node.value = restoreValue(node.value);
                }
            });
        };
    };
}

// ========================================================================
// Load: custom tokens
// ========================================================================

/**
 * Split a text node's value at token matches. tokens: [{ name, pattern }]
 * pattern is a single-line regular expression source string or RegExp.
 */
function splitAtTokens(value, tokenRegex) {
    const parts = [];
    let pos = 0;
    let m;
    tokenRegex.lastIndex = 0;
    while ((m = tokenRegex.exec(value)) !== null) {
        if (m[0].length === 0) {
            tokenRegex.lastIndex++;
            continue;
        }
        if (m.index > pos) {
            parts.push({ text: value.slice(pos, m.index) });
        }
        parts.push({ token: m[0], name: m._tokenName });
        pos = m.index + m[0].length;
        if (!tokenRegex.global) {
            break;
        }
    }
    if (pos < value.length) {
        parts.push({ text: value.slice(pos) });
    }
    return parts;
}

// ========================================================================
// Load: line breaks (breaks: true)
// ========================================================================

/**
 * Unified plugin: split text nodes at single newlines into text and break nodes,
 * so a single newline is a hard break in the editor, same as marked with breaks: true
 */
export function breaksPlugin() {
    return (tree) => {
        visit(tree, 'text', (node, index, parent) => {
            if (!parent || index === null || index === undefined) {
                return;
            }
            if (node.value.indexOf('\n') < 0) {
                return;
            }
            const lines = node.value.split('\n');
            const replacement = [];
            lines.forEach((line, i) => {
                if (i > 0) {
                    replacement.push({ type: 'break' });
                }
                if (line) {
                    replacement.push({ type: 'text', value: line });
                }
            });
            parent.children.splice(index, 1, ...replacement);
            return [visit.SKIP, index + replacement.length];
        });
    };
}

// ========================================================================
// Save: serializer output style and handlers
// ========================================================================

/**
 * Encode the first character of value as a numeric entity, so text that follows
 * inline math does not re-parse as part of the math closing rule (W-278):
 * a closing dollar sign must be followed by end of line, whitespace, or punctuation
 */
function encodeFirstChar(value) {
    const first = Array.from(value)[0];
    return '&#' + first.codePointAt(0) + ';' + value.slice(first.length);
}

/**
 * Encode the last character of value as a numeric entity, so text that precedes
 * inline math does not break the opening rule: the character before an opening dollar
 * sign must not be a letter, digit, backslash, or dollar sign
 */
function encodeLastChar(value) {
    const chars = Array.from(value);
    const last = chars[chars.length - 1];
    return chars.slice(0, -1).join('') + '&#' + last.codePointAt(0) + ';';
}

const OPENING_BAD = /^[\p{L}\p{N}\\$]$/u;

/**
 * Options for remark-stringify (passed to mdast-util-to-markdown) implementing the
 * output style: bullets -, emphasis *, strong **, fenced code with backticks, rule ---,
 * one space after a list marker, tables without alignment padding. Handlers write
 * math and custom tokens back as their original source text.
 * @param {Object} [options] - breaks: true writes hard breaks as a plain newline
 */
export function serializerOptions(options = {}) {
    const handlers = {
        inlineMath: (node) => node.value,
        math: (node) => node.value,
        jpToken: (node) => node.value
    };
    if (options.breaks) {
        handlers.break = () => '\n';
    }
    return {
        bullet: '-',
        emphasis: '*',
        strong: '*',
        fence: '`',
        fences: true,
        rule: '-',
        listItemIndent: 'one',
        tightDefinitions: true,
        tableCellPadding: false,
        handlers
    };
}

/**
 * Post-process serialized markdown: protect math round-trip when text sits directly
 * next to inline math. A digit, letter, or dollar sign right before an opening dollar,
 * or a character outside the closing set right after a closing dollar, would re-parse
 * as plain text. This pass is applied on the mdast level in serializerHandlers below.
 */
export function mathGuardHandlers(baseHandlers) {
    const base = baseHandlers && baseHandlers.text;
    return {
        text: (node, parent, state, info) => {
            let value = base ? base(node, parent, state, info) : node.value;
            const siblings = (parent && parent.children) || [];
            const idx = siblings.indexOf(node);
            const before = idx > 0 ? siblings[idx - 1] : null;
            const after = idx < siblings.length - 1 ? siblings[idx + 1] : null;
            if (after && after.type === 'inlineMath' && value && OPENING_BAD.test(Array.from(value).pop())) {
                value = encodeLastChar(value);
            }
            if (before && before.type === 'inlineMath' && value) {
                const first = Array.from(value)[0];
                if (!/\s/.test(first) && !CLOSING_PUNCT.has(first)) {
                    value = encodeFirstChar(value);
                }
            }
            return value;
        }
    };
}

// ========================================================================
// minimalSave: block-by-block save
// ========================================================================

function parser() {
    return unified().use(remarkParse).use(remarkGfm);
}

function stripPositions(node) {
    if (!node || typeof node !== 'object') {
        return node;
    }
    if (Array.isArray(node)) {
        return node.map(stripPositions);
    }
    const out = {};
    for (const key of Object.keys(node)) {
        if (key === 'position') {
            continue;
        }
        out[key] = stripPositions(node[key]);
    }
    return out;
}

function canon(node) {
    return JSON.stringify(stripPositions(node));
}

function topBlocks(text, options) {
    const tree = parser().parse(text);
    // With breaks: true the editor treats a single newline as a hard break, so the
    // canonical comparison must apply the same transform, or a hard break written
    // as a plain newline never matches its serialized form
    if (options && options.breaks) {
        breaksPlugin()(tree);
    }
    return (tree.children || []).map((node) => ({
        node,
        start: node.position.start.offset,
        end: node.position.end.offset,
        canon: canon(node)
    }));
}

/**
 * Longest common subsequence of equal canonical blocks.
 * Returns pairs [oi, ei] of matching block indices in order.
 */
function lcsPairs(oBlocks, eBlocks) {
    const n = oBlocks.length;
    const m = eBlocks.length;
    const table = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
    for (let i = n - 1; i >= 0; i--) {
        for (let j = m - 1; j >= 0; j--) {
            if (oBlocks[i].canon === eBlocks[j].canon) {
                table[i][j] = table[i + 1][j + 1] + 1;
            } else {
                table[i][j] = Math.max(table[i + 1][j], table[i][j + 1]);
            }
        }
    }
    const pairs = [];
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
        if (oBlocks[i].canon === eBlocks[j].canon) {
            pairs.push([i, j]);
            i++;
            j++;
        } else if (table[i + 1][j] >= table[i][j + 1]) {
            i++;
        } else {
            j++;
        }
    }
    return pairs;
}

/**
 * One level deeper inside a changed list pair: an unchanged list item keeps its
 * original text. Falls back to the edited slice when the structure does not match.
 */
function mergeListItems(oSlice, eSlice) {
    return mergeChildBlocks(oSlice, eSlice, 'list');
}

function mergeTableRows(oSlice, eSlice) {
    return mergeChildBlocks(oSlice, eSlice, 'table');
}

/**
 * One level deeper inside a changed list or table pair: an unchanged list item
 * or table row keeps its original text. Falls back to the edited slice when the
 * structure does not match.
 */
function mergeChildBlocks(oSlice, eSlice, type) {
    const parseItems = (text) => {
        const tree = parser().parse(text);
        const parent = tree.children && tree.children[0];
        if (!parent || parent.type !== type || tree.children.length !== 1) {
            return null;
        }
        const children = parent.children || [];
        return children.map((item, i) => {
            let end = item.position.end.offset;
            if (type === 'table' && i === 0 && children.length > 1) {
                // The delimiter row is not a syntax node: extend the header row
                // span to cover it, so an unchanged header keeps its original
                // delimiter line byte for byte
                end = children[1].position.start.offset;
            }
            return {
                start: item.position.start.offset,
                end,
                canon: canon(item)
            };
        });
    };
    const oItems = parseItems(oSlice);
    const eItems = parseItems(eSlice);
    if (!oItems || !eItems || !oItems.length || !eItems.length) {
        return eSlice;
    }
    const pairs = lcsPairs(oItems, eItems);
    if (!pairs.length) {
        return eSlice;
    }
    return mergeByPairs(oSlice, eSlice, oItems, eItems, pairs);
}

/**
 * Rebuild output text from original and edited sources given aligned block pairs.
 * Unchanged blocks emit their original source; everything else comes from edited.
 * A gap of only whitespace between two blocks that are adjacent in both sources
 * keeps the original gap.
 */
function mergeByPairs(original, edited, oBlocks, eBlocks, pairs) {
    const pieces = [];
    let ePos = 0;
    let prev = null;
    for (const [oi, ei] of pairs) {
        const oB = oBlocks[oi];
        const eB = eBlocks[ei];
        const adjacentInOriginal = prev && oi === prev.oi + 1;
        const adjacentInEdited = prev && ei === prev.ei + 1;
        let gap;
        if (prev && adjacentInOriginal && adjacentInEdited
            && /^\s*$/.test(edited.slice(prev.eEnd, eB.start))) {
            gap = original.slice(prev.oEnd, oB.start);
        } else {
            gap = edited.slice(ePos, eB.start);
        }
        pieces.push(gap);
        pieces.push(original.slice(oB.start, oB.end));
        ePos = eB.end;
        prev = { oi, ei, eEnd: eB.end, oEnd: oB.end };
    }
    pieces.push(edited.slice(ePos));
    return pieces.join('');
}

/**
 * Block-by-block save. A block that did not change keeps its original source text
 * byte for byte; only changed, added, or removed blocks use the edited text.
 * Blocks are compared by their syntax trees with positions removed. Lists go one
 * level deeper: an unchanged list item keeps its original text.
 * @param {string} original - Markdown source before editing
 * @param {string} edited - Serialized markdown after editing
 * @returns {string} Text to store
 */
export function minimalSave(original, edited, options) {
    if (original === edited) {
        return original;
    }
    if (!original) {
        return edited;
    }
    if (!edited) {
        return edited;
    }
    const oBlocks = topBlocks(original, options);
    const eBlocks = topBlocks(edited, options);
    if (!oBlocks.length || !eBlocks.length) {
        return edited;
    }
    const pairs = lcsPairs(oBlocks, eBlocks);
    if (pairs.length && pairs.length === oBlocks.length && pairs.length === eBlocks.length) {
        return original;
    }
    // One level deeper inside changed lists: replace the edited slice of a changed
    // list with an item-level merge when both sides are a single list
    const editedParts = new Map();
    for (let ei = 0; ei < eBlocks.length; ei++) {
        const inPairs = pairs.some((p) => p[1] === ei);
        if (inPairs) {
            continue;
        }
        // Find candidate original list block at a nearby position
        for (let oi = 0; oi < oBlocks.length; oi++) {
            const oInPairs = pairs.some((p) => p[0] === oi);
            if (oInPairs) {
                continue;
            }
            const type = oBlocks[oi].node.type;
            if ((type === 'list' || type === 'table') && type === eBlocks[ei].node.type) {
                const oSlice = original.slice(oBlocks[oi].start, oBlocks[oi].end);
                const eSlice = edited.slice(eBlocks[ei].start, eBlocks[ei].end);
                const merged = type === 'list' ? mergeListItems(oSlice, eSlice) : mergeTableRows(oSlice, eSlice);
                if (merged !== eSlice) {
                    editedParts.set(ei, { start: eBlocks[ei].start, end: eBlocks[ei].end, text: merged });
                }
                break;
            }
        }
    }
    let mergedEdited = edited;
    if (editedParts.size) {
        const replacements = Array.from(editedParts.values()).sort((a, b) => a.start - b.start);
        let out = '';
        let pos = 0;
        for (const r of replacements) {
            out += mergedEdited.slice(pos, r.start) + r.text;
            pos = r.end;
        }
        out += mergedEdited.slice(pos);
        mergedEdited = out;
    }
    if (mergedEdited !== edited) {
        // Re-parse after item-level merging so positions match the new text
        return minimalSaveReparse(original, mergedEdited, options);
    }
    return mergeByPairs(original, edited, oBlocks, eBlocks, pairs);
}

function minimalSaveReparse(original, edited, options) {
    const oBlocks = topBlocks(original, options);
    const eBlocks = topBlocks(edited, options);
    const pairs = lcsPairs(oBlocks, eBlocks);
    if (!pairs.length) {
        return edited;
    }
    return mergeByPairs(original, edited, oBlocks, eBlocks, pairs);
}

// EOF plugins/edit-markdown/bin/src/markdown-dialect.js
