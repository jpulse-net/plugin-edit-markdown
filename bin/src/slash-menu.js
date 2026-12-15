/**
 * @name            jPulse Framework / Plugins / Edit-Markdown / Bin / Src / Slash Menu
 * @tagline         Notion-style slash command menu with a table-size grid panel
 * @description     '/' at the start of an empty textblock opens a filterable block
 *                  menu. The typed query filters in place; one keyboard mode is
 *                  active at a time, so arrow ownership is structural. Every handled
 *                  key uses preventDefault and stopPropagation: nothing leaks to the
 *                  outer editor or host dialog
 * @file            plugins/edit-markdown/bin/src/slash-menu.js
 * @version         1.0.6
 * @release         2026-12-14
 * @repository      https://github.com/jpulse-net/plugin-edit-markdown
 * @author          jPulse Team, https://jpulse.net
 * @copyright       2026 Peter Thoeny, https://twiki.org & https://github.com/peterthoeny/
 * @license         BUSL-1.1
 * @genai           90%, Devin, SWE-2.1
 */

import { Plugin, PluginKey } from '@milkdown/kit/prose/state';

export const slashMenuKey = new PluginKey('jpSlashMenu');

const GRID_MAX = 10;

/**
 * Analyze the editor state for an active slash query.
 * The whole textblock content must be '/query' with the cursor at its end:
 * the '/' is the first character, no whitespace in the query, no nested
 * list/table/code contexts, no inline-code mark.
 * @param {Object} state - ProseMirror editor state
 * @returns {null|{from: number, query: string}} Slash position and query, or null
 */
export function slashQueryAt(state) {
    const sel = state.selection;
    if (!sel.empty) {
        return null;
    }
    const { $from } = sel;
    const parent = $from.parent;
    if (!parent.isTextblock || parent.type.spec.code) {
        return null;
    }
    const name = parent.type.name;
    if (name !== 'paragraph' && name !== 'heading') {
        return null;
    }
    if ($from.parentOffset !== parent.content.size) {
        return null;
    }
    for (let depth = $from.depth; depth >= 1; depth--) {
        const node = $from.node(depth);
        const role = node.type.spec.tableRole;
        if (node.type.spec.code || role || node.type.name === 'list_item') {
            return null;
        }
    }
    if ($from.marks().some((mark) => mark.type.spec.code)) {
        return null;
    }
    const match = /^\/([^\s]*)$/.exec(parent.textContent);
    if (!match) {
        return null;
    }
    return { from: $from.start($from.depth), query: match[1] };
}

function defaultStrings() {
    return {
        groups: { blocks: 'Blocks', text: 'Text', lists: 'Lists' },
        items: {
            mathBlock: 'Math block',
            codeBlock: 'Code block',
            table: 'Table',
            quote: 'Quote',
            divider: 'Divider',
            heading1: 'Heading 1',
            heading2: 'Heading 2',
            heading3: 'Heading 3',
            heading4: 'Heading 4',
            heading5: 'Heading 5',
            bulletList: 'Bullet list',
            orderedList: 'Numbered list',
            taskList: 'Task list'
        }
    };
}

/**
 * Build the menu item descriptors, localized through strings.
 * @param {Object} strings - merged group/item labels
 * @param {boolean} mathEnabled - math block only when math is enabled
 */
export function slashMenuItems(strings, mathEnabled) {
    const labels = strings.items;
    const items = [];
    if (mathEnabled) {
        items.push({ id: 'mathBlock', command: 'mathBlock', group: 'blocks', hint: '$$', aliases: ['math', 'latex', 'formula', '$$'] });
    }
    items.push(
        { id: 'codeBlock', command: 'codeBlock', group: 'blocks', hint: '```', aliases: ['code', 'pre', 'fence', '```'] },
        { id: 'table', command: 'table', group: 'blocks', hint: '', aliases: ['table', 'grid'], submenu: true },
        { id: 'quote', command: 'quote', group: 'blocks', hint: '>', aliases: ['quote', 'blockquote', '>'] },
        { id: 'divider', command: 'divider', group: 'blocks', hint: '---', aliases: ['divider', 'hr', 'horizontal', 'rule', '---'] },
        { id: 'heading1', command: 'heading', args: { level: 1 }, group: 'text', hint: '#', aliases: ['h1', 'heading 1', '#'] },
        { id: 'heading2', command: 'heading', args: { level: 2 }, group: 'text', hint: '##', aliases: ['h2', 'heading 2', '##'] },
        { id: 'heading3', command: 'heading', args: { level: 3 }, group: 'text', hint: '###', aliases: ['h3', 'heading 3', '###'] },
        { id: 'heading4', command: 'heading', args: { level: 4 }, group: 'text', hint: '####', aliases: ['h4', 'heading 4'] },
        { id: 'heading5', command: 'heading', args: { level: 5 }, group: 'text', hint: '#####', aliases: ['h5', 'heading 5'] },
        { id: 'bulletList', command: 'bulletList', group: 'lists', hint: '-', aliases: ['bullet', 'list', 'ul', '-'] },
        { id: 'orderedList', command: 'orderedList', group: 'lists', hint: '1.', aliases: ['numbered', 'ordered', 'ol', '1.'] },
        { id: 'taskList', command: 'taskList', group: 'lists', hint: '[ ]', aliases: ['task', 'todo', 'check', 'checkbox', '[ ]'] }
    );
    for (const item of items) {
        item.label = item.label || labels[item.id] || item.id;
    }
    return items;
}

/**
 * Build menu items from custom token metadata. A token opts in by carrying a
 * label; the caller-localized label is used as is, keywords join the filter
 * aliases, menuHint shows in the trigger column, and section picks the group
 * @param {Array} tokens - custom token definitions passed to createVisualEditor
 */
export function tokenMenuItems(tokens) {
    const out = [];
    for (const t of tokens || []) {
        if (!t || !t.name || !t.label) {
            continue;
        }
        out.push({
            id: 'token:' + t.name,
            group: ['blocks', 'text', 'lists'].indexOf(t.section) !== -1 ? t.section : 'text',
            hint: typeof t.menuHint === 'string' ? t.menuHint : '',
            aliases: [t.name].concat(Array.isArray(t.keywords) ? t.keywords : []),
            label: t.label,
            token: t
        });
    }
    return out;
}

function filterItems(items, query) {
    const q = (query || '').toLowerCase();
    if (!q) {
        return items.slice();
    }
    return items.filter((item) => {
        if (item.label.toLowerCase().indexOf(q) !== -1) {
            return true;
        }
        return item.aliases.some((alias) => alias.toLowerCase().indexOf(q) !== -1);
    });
}

/**
 * ProseMirror plugin for the slash command menu.
 * @param {Object} options - math, readOnly, strings, commands (mutable ref that
 *   receives { runCommand } after editor creation)
 */
export function createSlashMenuPlugin(options) {
    const strings = defaultStrings();
    const given = options.strings || {};
    if (given.groups) {
        Object.assign(strings.groups, given.groups);
    }
    if (given.items) {
        Object.assign(strings.items, given.items);
    }
    const items = slashMenuItems(strings, options.math === true).concat(tokenMenuItems(options.tokens));
    const groupOrder = ['blocks', 'text', 'lists'];
    const readOnly = options.readOnly === true;

    // The plugin view instance, so the keydown prop can delegate to it
    const ref = { current: null };

    return new Plugin({
        key: slashMenuKey,
        view(editorView) {
            const el = document.createElement('div');
            el.className = 'plg-emd-slashmenu';
            el.style.display = 'none';
            // The editor keeps focus while the mouse interacts with the menu
            el.addEventListener('mousedown', (event) => event.preventDefault());
            document.body.appendChild(el);

            const ui = {
                mode: 'list',
                activeIndex: 0,
                rows: 3,
                cols: 3,
                dismissed: null,
                prevQuery: null,
                filtered: []
            };

            const editable = () => (editorView.props.editable ? editorView.props.editable(editorView.state) : true);

            const activeSlash = () => {
                if (readOnly || !editable()) {
                    return null;
                }
                const slash = slashQueryAt(editorView.state);
                if (!slash) {
                    return null;
                }
                if (ui.dismissed && ui.dismissed.from === slash.from && ui.dismissed.query === slash.query) {
                    return null;
                }
                return slash;
            };

            const resetUi = () => {
                ui.mode = 'list';
                ui.activeIndex = 0;
                ui.rows = 3;
                ui.cols = 3;
                ui.prevQuery = null;
            };

            const hide = () => {
                el.style.display = 'none';
            };

            const close = () => {
                hide();
                resetUi();
            };

            const deleteQueryAndRun = (run) => {
                const slash = slashQueryAt(editorView.state);
                if (!slash) {
                    return;
                }
                const tr = editorView.state.tr.delete(slash.from, editorView.state.selection.from);
                editorView.dispatch(tr);
                close();
                if (options.commands) {
                    run(options.commands);
                }
            };

            const applyItem = (item) => {
                if (!item) {
                    return;
                }
                if (item.submenu) {
                    ui.mode = 'grid';
                    ui.rows = 3;
                    ui.cols = 3;
                    render();
                    return;
                }
                deleteQueryAndRun((commands) => {
                    if (item.token) {
                        if (typeof commands.insertToken === 'function') {
                            commands.insertToken(item.token);
                        }
                        return;
                    }
                    if (typeof commands.runCommand === 'function') {
                        commands.runCommand(item.command, { ...(item.args || {}), replaceEmptyBlock: true });
                    }
                });
            };

            const insertTable = () => {
                const rows = ui.rows;
                const cols = ui.cols;
                deleteQueryAndRun((commands) => {
                    if (typeof commands.runCommand === 'function') {
                        commands.runCommand('table', { rows, cols, replaceEmptyBlock: true });
                    }
                });
            };

            const positionMenu = (slash) => {
                let coords = null;
                try {
                    coords = editorView.coordsAtPos(editorView.state.selection.from);
                } catch (e) {
                    coords = null;
                }
                if (!coords) {
                    return;
                }
                el.style.left = '0px';
                el.style.top = '0px';
                const margin = 8;
                const viewWidth = document.documentElement.clientWidth || 1024;
                let left = Math.round(coords.left + window.scrollX);
                const maxLeft = Math.round(window.scrollX + viewWidth - el.offsetWidth - margin);
                if (left > maxLeft) {
                    left = Math.max(Math.round(window.scrollX + margin), maxLeft);
                }
                el.style.left = left + 'px';
                let top = Math.round(coords.bottom + window.scrollY + 4);
                const viewHeight = document.documentElement.clientHeight || 768;
                if (coords.bottom + el.offsetHeight + 8 > window.scrollY + viewHeight && coords.top - el.offsetHeight - 8 > window.scrollY) {
                    top = Math.round(coords.top + window.scrollY - el.offsetHeight - 4);
                }
                el.style.top = top + 'px';
            };

            const paintGrid = () => {
                const sizeLabel = el.querySelector('.plg-emd-slashgrid-size');
                if (sizeLabel) {
                    sizeLabel.textContent = ui.rows + ' × ' + ui.cols;
                }
                el.querySelectorAll('.plg-emd-slashgrid-cell').forEach((cell) => {
                    const r = parseInt(cell.getAttribute('data-r'), 10);
                    const c = parseInt(cell.getAttribute('data-c'), 10);
                    cell.classList.toggle('plg-emd-active', r <= ui.rows && c <= ui.cols);
                });
            };

            const renderGrid = (slash) => {
                el.textContent = '';
                const header = document.createElement('button');
                header.type = 'button';
                header.className = 'plg-emd-slashgrid-back';
                header.textContent = '‹ ' + (strings.items.table || 'Table');
                header.addEventListener('click', (event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    ui.mode = 'list';
                    render();
                });
                el.appendChild(header);
                const grid = document.createElement('div');
                grid.className = 'plg-emd-slashgrid';
                for (let r = 1; r <= GRID_MAX; r++) {
                    for (let c = 1; c <= GRID_MAX; c++) {
                        const cell = document.createElement('div');
                        cell.className = 'plg-emd-slashgrid-cell';
                        cell.setAttribute('data-r', String(r));
                        cell.setAttribute('data-c', String(c));
                        grid.appendChild(cell);
                    }
                }
                grid.addEventListener('mouseover', (event) => {
                    const cell = event.target.closest('.plg-emd-slashgrid-cell');
                    if (!cell) {
                        return;
                    }
                    ui.rows = parseInt(cell.getAttribute('data-r'), 10);
                    ui.cols = parseInt(cell.getAttribute('data-c'), 10);
                    paintGrid();
                });
                grid.addEventListener('click', (event) => {
                    const cell = event.target.closest('.plg-emd-slashgrid-cell');
                    if (!cell) {
                        return;
                    }
                    event.preventDefault();
                    event.stopPropagation();
                    ui.rows = parseInt(cell.getAttribute('data-r'), 10);
                    ui.cols = parseInt(cell.getAttribute('data-c'), 10);
                    insertTable();
                });
                el.appendChild(grid);
                const size = document.createElement('div');
                size.className = 'plg-emd-slashgrid-size';
                el.appendChild(size);
                paintGrid();
                positionMenu(slash);
            };

            const renderList = (slash) => {
                el.textContent = '';
                // Hint column width in ch (hints are monospace): sized to the
                // widest visible hint so the column is left-aligned like a table
                // column without wrapping multi-character hints
                let maxHintLen = 0;
                for (const item of ui.filtered) {
                    if (item.hint && item.hint.length > maxHintLen) {
                        maxHintLen = item.hint.length;
                    }
                }
                el.style.setProperty('--plg-emd-hint-width', maxHintLen + 'ch');
                for (const group of groupOrder) {
                    const groupItems = ui.filtered.filter((item) => item.group === group);
                    if (!groupItems.length) {
                        continue;
                    }
                    const header = document.createElement('div');
                    header.className = 'plg-emd-slashmenu-group';
                    header.textContent = strings.groups[group] || group;
                    el.appendChild(header);
                    for (const item of groupItems) {
                        const row = document.createElement('button');
                        row.type = 'button';
                        row.className = 'plg-emd-slashmenu-item';
                        row.setAttribute('data-id', item.id);
                        const index = ui.filtered.indexOf(item);
                        if (index === ui.activeIndex) {
                            row.classList.add('plg-emd-active');
                        }
                        const label = document.createElement('span');
                        label.className = 'plg-emd-slashmenu-label';
                        label.textContent = item.label;
                        row.appendChild(label);
                        if (item.hint) {
                            const hint = document.createElement('span');
                            hint.className = 'plg-emd-slashmenu-hint';
                            hint.textContent = item.hint;
                            row.appendChild(hint);
                        }
                        if (item.submenu) {
                            const chevron = document.createElement('span');
                            chevron.className = 'plg-emd-slashmenu-chevron';
                            chevron.textContent = '›';
                            row.appendChild(chevron);
                        }
                        row.addEventListener('mouseover', () => {
                            if (ui.activeIndex !== index) {
                                ui.activeIndex = index;
                                el.querySelectorAll('.plg-emd-slashmenu-item').forEach((other) => {
                                    other.classList.toggle('plg-emd-active', other === row);
                                });
                            }
                        });
                        row.addEventListener('click', (event) => {
                            event.preventDefault();
                            event.stopPropagation();
                            applyItem(item);
                        });
                        el.appendChild(row);
                    }
                }
                positionMenu(slash);
            };

            const render = () => {
                const slash = activeSlash();
                if (!slash) {
                    close();
                    return;
                }
                // A changed query reopens a dismissed menu and drops grid mode:
                // typing in grid mode means the user is filtering again
                if (ui.prevQuery !== slash.query) {
                    if (ui.dismissed && ui.dismissed.from === slash.from && ui.dismissed.query !== slash.query) {
                        ui.dismissed = null;
                    }
                    if (ui.mode === 'grid' && ui.prevQuery !== null) {
                        ui.mode = 'list';
                    }
                    ui.activeIndex = 0;
                    ui.prevQuery = slash.query;
                }
                ui.filtered = filterItems(items, slash.query);
                if (!ui.filtered.length) {
                    close();
                    return;
                }
                if (ui.activeIndex >= ui.filtered.length) {
                    ui.activeIndex = ui.filtered.length - 1;
                }
                el.style.display = '';
                if (ui.mode === 'grid') {
                    renderGrid(slash);
                } else {
                    renderList(slash);
                }
            };

            const instance = {
                visible() {
                    return el.style.display !== 'none';
                },
                handleKey(event) {
                    const key = event.key;
                    const swallow = () => {
                        event.preventDefault();
                        event.stopPropagation();
                    };
                    if (ui.mode === 'grid') {
                        if (key === 'ArrowRight') {
                            ui.cols = Math.min(GRID_MAX, ui.cols + 1);
                        } else if (key === 'ArrowLeft') {
                            ui.cols = Math.max(1, ui.cols - 1);
                        } else if (key === 'ArrowDown') {
                            ui.rows = Math.min(GRID_MAX, ui.rows + 1);
                        } else if (key === 'ArrowUp') {
                            ui.rows = Math.max(1, ui.rows - 1);
                        } else if (key === 'Enter') {
                            swallow();
                            insertTable();
                            return true;
                        } else if (key === 'Escape') {
                            swallow();
                            ui.mode = 'list';
                            render();
                            return true;
                        } else {
                            return false;
                        }
                        swallow();
                        paintGrid();
                        return true;
                    }
                    if (key === 'ArrowDown' || key === 'ArrowUp') {
                        swallow();
                        const delta = key === 'ArrowDown' ? 1 : -1;
                        const count = ui.filtered.length;
                        if (count) {
                            ui.activeIndex = ((ui.activeIndex + delta) % count + count) % count;
                        }
                        render();
                        return true;
                    }
                    if (key === 'Enter') {
                        swallow();
                        applyItem(ui.filtered[ui.activeIndex]);
                        return true;
                    }
                    if (key === 'ArrowRight') {
                        const item = ui.filtered[ui.activeIndex];
                        if (item && item.submenu) {
                            swallow();
                            applyItem(item);
                            return true;
                        }
                        return false;
                    }
                    if (key === 'Escape') {
                        swallow();
                        const slash = slashQueryAt(editorView.state);
                        ui.dismissed = slash ? { from: slash.from, query: slash.query } : null;
                        close();
                        return true;
                    }
                    return false;
                },
                update() {
                    render();
                },
                destroy() {
                    document.removeEventListener('keydown', onKeyDownCapture, true);
                    document.removeEventListener('mousedown', onMouseDownCapture, true);
                    el.remove();
                    ref.current = null;
                },
                // exposed for tests
                _el: el,
                _ui: ui
            };
            // Capture phase on document: the menu acts before the event reaches
            // the editor DOM, so milkdown keymaps and the base keymap never see
            // a handled key at all. stopPropagation here is the containment the
            // outer editor and host dialogs rely on; prosemirror prop handlers
            // could not guarantee either ordering or propagation stopping
            const onKeyDownCapture = (event) => {
                if (!instance.visible() || !editorView.dom.contains(event.target)) {
                    return;
                }
                instance.handleKey(event);
            };
            document.addEventListener('keydown', onKeyDownCapture, true);
            // Clicking anywhere outside the menu closes it. Clicks inside the
            // editor close too: the selection change usually re-renders closed
            // anyway, but clicking exactly back into the query keeps it open,
            // which is the correct outcome either way
            const onMouseDownCapture = (event) => {
                if (instance.visible() && !el.contains(event.target)) {
                    close();
                }
            };
            document.addEventListener('mousedown', onMouseDownCapture, true);
            ref.current = instance;
            render();
            return instance;
        }
    });
}

// EOF plugins/edit-markdown/bin/src/slash-menu.js
