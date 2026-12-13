/**
 * @name            jPulse Framework / Plugins / Edit-Markdown / WebApp / View / jPulse Common
 * @tagline         jPulse.UI.editMarkdown: lazy loader, create, adapter, toolbar, source toggle
 * @description     Visual (WYSIWYG) markdown editor with markdown storage. The adapter
 *                  (getText, setText, isDirty, getMode, setMode, focus, destroy) is the
 *                  single code path for visual and Markdown mode
 * @file            plugins/edit-markdown/webapp/view/jpulse-common.js
 * @version         1.0.3
 * @release         2026-12-13
 * @repository      https://github.com/jpulse-net/plugin-edit-markdown
 * @author          jPulse Team, https://jpulse.net
 * @copyright       2026 Peter Thoeny, https://twiki.org & https://github.com/peterthoeny/
 * @license         BSL 1.1
 * @genai           90%, Devin, SWE-2.1
 */

(function() {
    'use strict';

    if (!window.jPulse) {
        return;
    }
    jPulse.UI = jPulse.UI || {};

    const SCRIPT_URL = '/assets/edit-markdown/edit-markdown.js';
    const CSS_URL = '/assets/edit-markdown/edit-markdown.css';
    const VUE_URL = '/common/vue/vue.min.js';
    const SETTINGS_URL = '/api/1/edit-markdown/settings';

    const TOOLBAR_DEFAULT = ['heading', 'bold', 'italic', 'strike', 'code', 'math', 'link', 'bulletList', 'orderedList', 'taskList', 'outdent', 'indent', 'quote', 'codeBlock', 'mathBlock', 'table'];

    // OS-aware shortcut labels: '%SHORTCUT%' in a translated tooltip is replaced
    // client-side (the concatenated js is cached server-side, so the OS is only
    // knowable in the browser) with the button's shortcut — glyphs on macOS
    // (⌘K), localized modifier names elsewhere (Ctrl+K / Strg+K)
    const MODIFIERS = {
        ctrl: '{{i18n.modifierKeys.ctrl}}',
        alt: '{{i18n.modifierKeys.alt}}',
        shift: '{{i18n.modifierKeys.shift}}'
    };

    function isMacPlatform() {
        const platform = navigator.userAgentData ? navigator.userAgentData.platform : navigator.platform;
        return /Mac|iPhone|iPod|iPad/i.test(platform || '');
    }

    function shortcutLabel(shortcut) {
        if (!shortcut) {
            return '';
        }
        const parts = shortcut.toLowerCase().split('+');
        const key = (parts.pop() || '').toUpperCase();
        const has = (mod) => parts.indexOf(mod) !== -1;
        if (isMacPlatform()) {
            return (has('ctrl') ? '⌘' : '') + (has('alt') ? '⌥' : '') + (has('shift') ? '⇧' : '') + key;
        }
        const mods = [];
        if (has('ctrl')) {
            mods.push(MODIFIERS.ctrl);
        }
        if (has('alt')) {
            mods.push(MODIFIERS.alt);
        }
        if (has('shift')) {
            mods.push(MODIFIERS.shift);
        }
        mods.push(key);
        return mods.join('+');
    }

    function tooltipText(def) {
        const text = def.tooltip || '';
        if (text.indexOf('%SHORTCUT%') === -1) {
            return text;
        }
        return text.replace(/%SHORTCUT%/g, shortcutLabel(def.shortcut));
    }

    const BUTTON_DEFS = {
        heading:     { glyph: '<b>H</b>',  tooltip: '{{i18n.plugin.editMarkdown.toolbar.heading}}' },
        bold:        { glyph: '<b>B</b>',  tooltip: '{{i18n.plugin.editMarkdown.toolbar.bold}}', shortcut: 'ctrl+B' },
        italic:      { glyph: '<i>I</i>',  tooltip: '{{i18n.plugin.editMarkdown.toolbar.italic}}', shortcut: 'ctrl+I' },
        strike:      { glyph: '<s>S</s>',  tooltip: '{{i18n.plugin.editMarkdown.toolbar.strike}}' },
        code:        { glyph: '<code>&lt;/&gt;</code>', tooltip: '{{i18n.plugin.editMarkdown.toolbar.code}}' },
        link:        { glyph: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>', tooltip: '{{i18n.plugin.editMarkdown.toolbar.link}}', shortcut: 'ctrl+K' },
        bulletList:  { glyph: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><circle cx="4" cy="6" r="0.5" fill="currentColor"/><circle cx="4" cy="12" r="0.5" fill="currentColor"/><circle cx="4" cy="18" r="0.5" fill="currentColor"/></svg>', tooltip: '{{i18n.plugin.editMarkdown.toolbar.bulletList}}' },
        orderedList: { glyph: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="10" y1="6" x2="21" y2="6"/><line x1="10" y1="12" x2="21" y2="12"/><line x1="10" y1="18" x2="21" y2="18"/><path d="M4 6h1v4"/><path d="M4 10h2"/><path d="M6 18H4c0-1 2-2 2-3s-1-1.5-2-1"/></svg>', tooltip: '{{i18n.plugin.editMarkdown.toolbar.orderedList}}' },
        taskList:    { glyph: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="6" height="6" rx="1"/><path d="m3 17 2 2 4-4"/><line x1="13" y1="8" x2="21" y2="8"/><line x1="13" y1="18" x2="21" y2="18"/></svg>', tooltip: '{{i18n.plugin.editMarkdown.toolbar.taskList}}' },
        indent:      { glyph: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 8 7 12 3 16"/><line x1="11" y1="6" x2="21" y2="6"/><line x1="11" y1="12" x2="21" y2="12"/><line x1="11" y1="18" x2="21" y2="18"/></svg>', tooltip: '{{i18n.plugin.editMarkdown.toolbar.indent}}' },
        outdent:     { glyph: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="7 8 3 12 7 16"/><line x1="11" y1="6" x2="21" y2="6"/><line x1="11" y1="12" x2="21" y2="12"/><line x1="11" y1="18" x2="21" y2="18"/></svg>', tooltip: '{{i18n.plugin.editMarkdown.toolbar.outdent}}' },
        quote:       { glyph: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 21c3 0 7-1 7-8V5c0-1.25-.756-2.017-2-2H4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2 1 0 1 0 1 1v1c0 1-1 2-2 2s-1 .008-1 1.031V20c0 1 0 1 1 1z"/><path d="M15 21c3 0 7-1 7-8V5c0-1.25-.757-2.017-2-2h-4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2h.75c0 2.25.25 4-2.75 4v3c0 1 0 1 1 1z"/></svg>', tooltip: '{{i18n.plugin.editMarkdown.toolbar.quote}}' },
        codeBlock:   { glyph: '<span class="plg-emd-boxglyph">&lt;/&gt;</span>', tooltip: '{{i18n.plugin.editMarkdown.toolbar.codeBlock}}' },
        mathBlock:   { glyph: '<span class="plg-emd-boxglyph"><i>&Sigma;x</i></span>', tooltip: '{{i18n.plugin.editMarkdown.toolbar.mathBlock}}' },
        table:       { glyph: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="16" rx="1"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="3" y1="14" x2="21" y2="14"/><line x1="12" y1="4" x2="12" y2="20"/></svg><span class="plg-emd-caret">\u25be</span>', tooltip: '{{i18n.plugin.editMarkdown.toolbar.table}}' },
        math:        { glyph: '<i>&Sigma;x</i>', tooltip: '{{i18n.plugin.editMarkdown.toolbar.math}}' }
    };

    function loadScriptOnce(url, check) {
        return new Promise((resolve) => {
            if (check()) {
                resolve(true);
                return;
            }
            const script = document.createElement('script');
            script.src = url;
            script.onload = () => resolve(check());
            script.onerror = () => resolve(false);
            document.head.appendChild(script);
        });
    }

    function loadCssOnce(url) {
        // Cosmetic only: resolve right after inserting the tag, never blocks editing
        if (!document.querySelector('link[href="' + url + '"]')) {
            const link = document.createElement('link');
            link.rel = 'stylesheet';
            link.href = url;
            document.head.appendChild(link);
        }
        return Promise.resolve(true);
    }

    function isModKey(event) {
        return event.metaKey || event.ctrlKey;
    }

    /**
     * Resolve which toolbar buttons an editor shows. A caller option wins when
     * given (array, or falsy for no buttons); otherwise the admin-configured list
     * from the settings API applies with exact semantics - only listed buttons
     * appear, in that order, so buttons introduced by later plugin versions stay
     * hidden until the admin enables them. Unknown or duplicate ids are dropped;
     * a list that holds nothing valid falls back to the built-in default
     * @param {*} callerOption - options.toolbar of create()
     * @param {*} configList - toolbar list from the settings API
     * @returns {*} Button id list, or the caller option unchanged
     */
    function resolveToolbar(callerOption, configList) {
        if (callerOption !== undefined) {
            return callerOption;
        }
        if (Array.isArray(configList) && configList.length) {
            const seen = new Set();
            const list = configList.filter((id) => {
                if (!BUTTON_DEFS[id] || seen.has(id)) {
                    return false;
                }
                seen.add(id);
                return true;
            });
            if (list.length) {
                return list;
            }
        }
        return TOOLBAR_DEFAULT;
    }

    jPulse.UI.editMarkdown = {
        _loadPromise: null,
        _settings: null,

        /**
         * Lazy loader. Runs once; later calls return the same promise.
         * Resolves true when ready, false when anything fails (never throws),
         * so the caller can fall back to a plain textarea
         */
        load() {
            const md = jPulse.UI.editMarkdown;
            if (md._loadPromise) {
                return md._loadPromise;
            }
            md._loadPromise = (async () => {
                try {
                    const settingsTask = jPulse.api.call(SETTINGS_URL)
                        .then((result) => {
                            if (result && result.success && result.data) {
                                md._settings = result.data;
                                return true;
                            }
                            return false;
                        })
                        .catch(() => false);
                    const parts = await Promise.all([
                        loadScriptOnce(VUE_URL, () => !!window.Vue),
                        jPulse.markdown.math.load(),
                        loadCssOnce(CSS_URL),
                        settingsTask
                    ]);
                    if (parts.some((ok) => !ok)) {
                        return false;
                    }
                    return await loadScriptOnce(SCRIPT_URL, () => !!window.jPulseEditMarkdownLib);
                } catch (error) {
                    return false;
                }
            })();
            return md._loadPromise;
        },

        /**
         * Settings resolved by the settings API on load(), null when unavailable
         */
        settings() {
            return jPulse.UI.editMarkdown._settings;
        },

        /**
         * Create an editor. Call after load() resolved true.
         * @param {HTMLElement} element - Host element
         * @param {Object} options - value, mode (auto|visual|markdown), breaks, math, tokens,
         *   toolbar, sourceToggle, readOnly, placeholder, onChange, onSave, onCancel, onLinkFollow
         * @returns {Promise<Object>} Adapter: getText, setText, isDirty, getMode, setMode, focus, destroy
         */
        async create(element, options = {}) {
            const md = jPulse.UI.editMarkdown;
            if (!window.jPulseEditMarkdownLib) {
                const ok = await md.load();
                if (!ok) {
                    throw new Error('editMarkdown not loaded');
                }
            }
            const lib = window.jPulseEditMarkdownLib;

            let mode = options.mode || 'auto';
            if (mode === 'auto') {
                mode = (md._settings && md._settings.mode) || 'visual';
            }
            if (mode !== 'visual' && mode !== 'markdown') {
                mode = 'visual';
            }

            // The per-instance mode segment is a user choice: when the admin
            // disallows user choice it stays hidden, unless the call site
            // deliberately forces it with an explicit sourceToggle option
            let sourceToggle = options.sourceToggle;
            if (sourceToggle === undefined) {
                sourceToggle = !(md._settings && md._settings.allowUserChoice === false);
            }
            sourceToggle = sourceToggle !== false && !options.readOnly;
            const toolbarOption = resolveToolbar(options.toolbar, md._settings && md._settings.toolbar);
            const tokens = Array.isArray(options.tokens) ? options.tokens : [];

            // DOM skeleton
            element.classList.add('plg-emd');
            const toolbarEl = document.createElement('div');
            toolbarEl.className = 'plg-emd-toolbar';
            const bodyEl = document.createElement('div');
            bodyEl.className = 'plg-emd-body';
            element.appendChild(toolbarEl);
            element.appendChild(bodyEl);

            const state = {
                mode: null,
                baseline: typeof options.value === 'string' ? options.value : '',
                visual: null,
                textarea: null,
                destroyed: false,
                docListeners: []
            };

            const notifyChange = () => {
                if (typeof options.onChange === 'function') {
                    options.onChange(adapter);
                }
            };

            const createVisual = async (text) => {
                const host = document.createElement('div');
                host.className = 'plg-emd-visual';
                if (state.editorHeight) {
                    host.style.height = state.editorHeight;
                }
                bodyEl.appendChild(host);
                const visual = await lib.createVisualEditor(host, {
                    value: text,
                    breaks: options.breaks === true,
                    math: options.math === true,
                    tokens,
                    readOnly: options.readOnly === true,
                    placeholder: options.placeholder,
                    strings: {
                        slashMenu: {
                            groups: {
                                blocks: '{{i18n.plugin.editMarkdown.menu.groupBlocks}}',
                                text: '{{i18n.plugin.editMarkdown.menu.groupText}}',
                                lists: '{{i18n.plugin.editMarkdown.menu.groupLists}}'
                            },
                            items: {
                                mathBlock: '{{i18n.plugin.editMarkdown.menu.mathBlock}}',
                                codeBlock: '{{i18n.plugin.editMarkdown.menu.codeBlock}}',
                                table: '{{i18n.plugin.editMarkdown.menu.table}}',
                                quote: '{{i18n.plugin.editMarkdown.menu.quote}}',
                                divider: '{{i18n.plugin.editMarkdown.menu.divider}}',
                                heading1: '{{i18n.plugin.editMarkdown.menu.heading1}}',
                                heading2: '{{i18n.plugin.editMarkdown.menu.heading2}}',
                                heading3: '{{i18n.plugin.editMarkdown.menu.heading3}}',
                                heading4: '{{i18n.plugin.editMarkdown.menu.heading4}}',
                                heading5: '{{i18n.plugin.editMarkdown.menu.heading5}}',
                                bulletList: '{{i18n.plugin.editMarkdown.menu.bulletList}}',
                                orderedList: '{{i18n.plugin.editMarkdown.menu.orderedList}}',
                                taskList: '{{i18n.plugin.editMarkdown.menu.taskList}}'
                            }
                        },
                        mathHints: {
                            blockHint: '{{i18n.plugin.editMarkdown.hint.blockMath}}',
                            inlineHint: '{{i18n.plugin.editMarkdown.hint.inlineMath}}'
                        },
                        tokenPopup: {
                            copy: '{{i18n.plugin.editMarkdown.popup.copy}}',
                            edit: '{{i18n.plugin.editMarkdown.popup.edit}}',
                            remove: '{{i18n.plugin.editMarkdown.popup.remove}}'
                        }
                    },
                    onChange: () => notifyChange()
                });
                state.visual = visual;
                // Heading dropdown label tracks the cursor context; prosemirror does
                // not emit DOM events for every selection change, keyup/mouseup covers
                // the practical cases
                ['keyup', 'mouseup', 'focusin'].forEach((evt) => {
                    host.addEventListener(evt, () => updateHeadingLabel());
                });
                updateHeadingLabel();
                return visual;
            };

            const createTextarea = (text) => {
                const ta = document.createElement('textarea');
                ta.className = 'jp-form-input jp-form-textarea plg-emd-textarea';
                if (state.editorHeight) {
                    ta.style.height = state.editorHeight;
                    ta.style.minHeight = '0';
                }
                ta.value = text;
                if (options.placeholder) {
                    ta.placeholder = options.placeholder;
                }
                if (options.readOnly) {
                    ta.readOnly = true;
                }
                ta.addEventListener('input', notifyChange);
                bodyEl.appendChild(ta);
                state.textarea = ta;
                return ta;
            };

            const clearBody = () => {
                if (state.visual) {
                    state.visual.destroy();
                    state.visual = null;
                }
                bodyEl.textContent = '';
                state.textarea = null;
            };

            const enterMode = async (targetMode, text) => {
                // Carry a user-resized height across the mode switch
                const surface = bodyEl.querySelector('.plg-emd-visual') || bodyEl.querySelector('.plg-emd-textarea');
                if (surface && surface.style.height) {
                    state.editorHeight = surface.style.height;
                }
                clearBody();
                state.mode = targetMode;
                if (targetMode === 'visual') {
                    await createVisual(text);
                } else {
                    createTextarea(text);
                }
                updateToolbarVisibility();
            };

            const hideActiveTooltip = () => {
                // An open tooltip hangs over the dropdown below the button
                const tt = jPulse.UI.tooltip;
                if (tt && tt._activeTooltip && typeof tt._hideTooltipImmediate === 'function') {
                    tt._hideTooltipImmediate(tt._activeTooltip);
                }
            };

            const closeLinkDialog = () => {
                document.querySelectorAll('.plg-emd-linkdialog').forEach((panel) => panel.remove());
            };

            const openLinkDialog = (anchorBtn) => {
                closeLinkDialog();
                const panel = document.createElement('div');
                panel.className = 'plg-emd-linkdialog';
                const input = document.createElement('input');
                input.type = 'text';
                input.className = 'jp-form-input plg-emd-linkdialog-input';
                input.value = 'https://';
                const okBtn = document.createElement('button');
                okBtn.type = 'button';
                okBtn.className = 'jp-btn jp-btn-primary jp-btn-sm';
                okBtn.textContent = '{{i18n.plugin.editMarkdown.toolbar.linkInsert}}';
                panel.appendChild(input);
                panel.appendChild(okBtn);
                document.body.appendChild(panel);
                const rect = anchorBtn.getBoundingClientRect();
                panel.style.left = Math.max(8, rect.left) + 'px';
                panel.style.top = (rect.bottom + 6) + 'px';
                const apply = () => {
                    const href = input.value.trim();
                    if (href && state.visual) {
                        state.visual.runCommand('link', { href });
                        notifyChange();
                    }
                    closeLinkDialog();
                };
                okBtn.addEventListener('click', apply);
                input.addEventListener('keydown', (event) => {
                    if (event.key === 'Enter') {
                        event.preventDefault();
                        event.stopPropagation();
                        apply();
                    } else if (event.key === 'Escape') {
                        event.preventDefault();
                        event.stopPropagation();
                        closeLinkDialog();
                    }
                });
                setTimeout(() => {
                    document.addEventListener('mousedown', function onOutside(event) {
                        if (!panel.contains(event.target)) {
                            closeLinkDialog();
                            document.removeEventListener('mousedown', onOutside);
                        }
                    });
                }, 0);
                input.focus();
                input.select();
            };

            const updateHeadingLabel = () => {
                const wrap = toolbarEl.querySelector('.plg-emd-heading');
                if (!wrap) {
                    return;
                }
                const block = state.visual && typeof state.visual.getActiveBlock === 'function'
                    ? state.visual.getActiveBlock()
                    : null;
                const label = wrap.querySelector('.plg-emd-heading-label');
                if (label) {
                    label.textContent = block && block.type === 'heading' ? 'H' + block.level : 'H';
                }
                wrap.querySelectorAll('.plg-emd-dropdown-item[data-level]').forEach((item) => {
                    const level = parseInt(item.getAttribute('data-level'), 10);
                    const active = level === 0
                        ? !block || block.type !== 'heading'
                        : !!(block && block.type === 'heading' && block.level === level);
                    item.classList.toggle('plg-emd-active', active);
                });
            };

            const closeHeadingMenu = () => {
                const menu = toolbarEl.querySelector('.plg-emd-dropdown');
                if (menu) {
                    menu.style.display = 'none';
                }
            };

            const updateToolbarVisibility = () => {
                const inVisual = state.mode === 'visual' && !options.readOnly;
                toolbarEl.querySelectorAll('.plg-emd-btn[data-cmd]').forEach((btn) => {
                    btn.style.display = inVisual ? '' : 'none';
                });
                if (state.sourceToggleEl) {
                    state.sourceToggleEl.querySelectorAll('input[type="radio"]').forEach((radio) => {
                        radio.checked = radio.value === state.mode;
                    });
                }
            };

            // Toolbar buttons (none in read-only mode)
            const buttons = options.readOnly ? [] : (Array.isArray(toolbarOption) ? toolbarOption : []);
            for (const name of buttons) {
                if (name === 'math' && options.math !== true) {
                    continue;
                }
                const def = BUTTON_DEFS[name];
                if (!def) {
                    continue;
                }
                if (name === 'heading') {
                    // Dropdown: Heading 1..5 and Normal text, label shows the cursor context
                    const wrap = document.createElement('span');
                    wrap.className = 'plg-emd-heading';
                    const hBtn = document.createElement('button');
                    hBtn.type = 'button';
                    hBtn.className = 'plg-emd-btn plg-emd-heading-btn';
                    hBtn.setAttribute('data-cmd', 'heading');
                    hBtn.innerHTML = '<b class="plg-emd-heading-label">H</b><span class="plg-emd-caret">\u25be</span>';
                    hBtn.classList.add('jp-tooltip');
                    hBtn.setAttribute('data-tooltip', tooltipText(def));
                    hBtn.setAttribute('data-tooltip-position', 'bottom');
                    if (jPulse.UI.tooltip && typeof jPulse.UI.tooltip.init === 'function') {
                        jPulse.UI.tooltip.init(hBtn);
                    }
                    const menu = document.createElement('div');
                    menu.className = 'plg-emd-dropdown';
                    menu.style.display = 'none';
                    const items = [
                        { level: 0, tooltip: '{{i18n.plugin.editMarkdown.toolbar.normalText}}', shortcut: 'ctrl+alt+0' },
                        { level: 1, tooltip: '{{i18n.plugin.editMarkdown.toolbar.heading1}}', shortcut: 'ctrl+alt+1' },
                        { level: 2, tooltip: '{{i18n.plugin.editMarkdown.toolbar.heading2}}', shortcut: 'ctrl+alt+2' },
                        { level: 3, tooltip: '{{i18n.plugin.editMarkdown.toolbar.heading3}}', shortcut: 'ctrl+alt+3' },
                        { level: 4, tooltip: '{{i18n.plugin.editMarkdown.toolbar.heading4}}', shortcut: 'ctrl+alt+4' },
                        { level: 5, tooltip: '{{i18n.plugin.editMarkdown.toolbar.heading5}}', shortcut: 'ctrl+alt+5' }
                    ];
                    for (const item of items) {
                        const entry = document.createElement('button');
                        entry.type = 'button';
                        entry.className = 'plg-emd-dropdown-item plg-emd-level-' + item.level;
                        entry.setAttribute('data-level', String(item.level));
                        entry.textContent = tooltipText(item);
                        entry.addEventListener('mousedown', (event) => event.preventDefault());
                        entry.addEventListener('click', (event) => {
                            event.preventDefault();
                            if (state.visual) {
                                state.visual.runCommand('heading', { level: item.level });
                                notifyChange();
                            }
                            closeHeadingMenu();
                            updateHeadingLabel();
                        });
                        menu.appendChild(entry);
                    }
                    hBtn.addEventListener('mousedown', (event) => event.preventDefault());
                    hBtn.addEventListener('click', (event) => {
                        event.preventDefault();
                        hideActiveTooltip();
                        const open = menu.style.display !== 'none';
                        menu.style.display = open ? 'none' : '';
                        if (!open) {
                            updateHeadingLabel();
                        }
                    });
                    const onDocClickHeading = (event) => {
                        if (!wrap.contains(event.target)) {
                            closeHeadingMenu();
                        }
                    };
                    document.addEventListener('click', onDocClickHeading);
                    state.docListeners.push(['click', onDocClickHeading]);
                    wrap.appendChild(hBtn);
                    wrap.appendChild(menu);
                    toolbarEl.appendChild(wrap);
                    continue;
                }
                if (name === 'table') {
                    // Grid picker: hover or arrow keys choose rows x cols, click/Enter inserts
                    const wrap = document.createElement('span');
                    wrap.className = 'plg-emd-tablepick';
                    const tBtn = document.createElement('button');
                    tBtn.type = 'button';
                    tBtn.className = 'plg-emd-btn plg-emd-table-btn';
                    tBtn.setAttribute('data-cmd', 'table');
                    tBtn.innerHTML = def.glyph;
                    tBtn.classList.add('jp-tooltip');
                    tBtn.setAttribute('data-tooltip', tooltipText(def));
                    tBtn.setAttribute('data-tooltip-position', 'bottom');
                    if (jPulse.UI.tooltip && typeof jPulse.UI.tooltip.init === 'function') {
                        jPulse.UI.tooltip.init(tBtn);
                    }
                    const panel = document.createElement('div');
                    panel.className = 'plg-emd-dropdown plg-emd-gridpanel';
                    panel.style.display = 'none';
                    panel.tabIndex = -1;
                    const sizeLabel = document.createElement('div');
                    sizeLabel.className = 'plg-emd-gridsize';
                    const grid = document.createElement('div');
                    grid.className = 'plg-emd-grid';
                    const cells = [];
                    for (let r = 1; r <= 10; r++) {
                        for (let c = 1; c <= 10; c++) {
                            const cell = document.createElement('div');
                            cell.className = 'plg-emd-cell';
                            cell.setAttribute('data-r', String(r));
                            cell.setAttribute('data-c', String(c));
                            grid.appendChild(cell);
                            cells.push(cell);
                        }
                    }
                    panel.appendChild(grid);
                    panel.appendChild(sizeLabel);
                    let curR = 3;
                    let curC = 3;
                    const paint = () => {
                        sizeLabel.textContent = curR + ' \u00d7 ' + curC;
                        cells.forEach((cell) => {
                            const r = parseInt(cell.getAttribute('data-r'), 10);
                            const c = parseInt(cell.getAttribute('data-c'), 10);
                            cell.classList.toggle('plg-emd-active', r <= curR && c <= curC);
                        });
                    };
                    const closePanel = () => {
                        panel.style.display = 'none';
                    };
                    const apply = () => {
                        if (state.visual) {
                            state.visual.runCommand('table', { rows: curR, cols: curC });
                            notifyChange();
                        }
                        closePanel();
                    };
                    grid.addEventListener('mouseover', (event) => {
                        const cell = event.target.closest('.plg-emd-cell');
                        if (!cell) {
                            return;
                        }
                        curR = parseInt(cell.getAttribute('data-r'), 10);
                        curC = parseInt(cell.getAttribute('data-c'), 10);
                        paint();
                    });
                    grid.addEventListener('click', (event) => {
                        const cell = event.target.closest('.plg-emd-cell');
                        if (cell) {
                            event.preventDefault();
                            curR = parseInt(cell.getAttribute('data-r'), 10);
                            curC = parseInt(cell.getAttribute('data-c'), 10);
                            apply();
                        }
                    });
                    panel.addEventListener('keydown', (event) => {
                        if (event.key === 'ArrowRight') {
                            curC = Math.min(10, curC + 1);
                        } else if (event.key === 'ArrowLeft') {
                            curC = Math.max(1, curC - 1);
                        } else if (event.key === 'ArrowDown') {
                            curR = Math.min(10, curR + 1);
                        } else if (event.key === 'ArrowUp') {
                            curR = Math.max(1, curR - 1);
                        } else if (event.key === 'Enter') {
                            event.preventDefault();
                            event.stopPropagation();
                            apply();
                            return;
                        } else if (event.key === 'Escape') {
                            event.preventDefault();
                            event.stopPropagation();
                            closePanel();
                            return;
                        } else {
                            return;
                        }
                        event.preventDefault();
                        event.stopPropagation();
                        paint();
                    });
                    tBtn.addEventListener('mousedown', (event) => event.preventDefault());
                    tBtn.addEventListener('click', (event) => {
                        event.preventDefault();
                        hideActiveTooltip();
                        const open = panel.style.display !== 'none';
                        panel.style.display = open ? 'none' : '';
                        if (!open) {
                            curR = 3;
                            curC = 3;
                            paint();
                            panel.focus();
                        }
                    });
                    const onDocClickTable = (event) => {
                        if (!wrap.contains(event.target)) {
                            closePanel();
                        }
                    };
                    document.addEventListener('click', onDocClickTable);
                    state.docListeners.push(['click', onDocClickTable]);
                    paint();
                    wrap.appendChild(tBtn);
                    wrap.appendChild(panel);
                    toolbarEl.appendChild(wrap);
                    continue;
                }
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'plg-emd-btn';
                btn.setAttribute('data-cmd', name);
                btn.innerHTML = def.glyph;
                btn.classList.add('jp-tooltip');
                btn.setAttribute('data-tooltip', tooltipText(def));
                btn.setAttribute('data-tooltip-position', 'bottom');
                if (jPulse.UI.tooltip && typeof jPulse.UI.tooltip.init === 'function') {
                    jPulse.UI.tooltip.init(btn);
                }
                btn.addEventListener('mousedown', (event) => event.preventDefault());
                btn.addEventListener('click', (event) => {
                    event.preventDefault();
                    hideActiveTooltip();
                    if (!state.visual) {
                        return;
                    }
                    if (name === 'link') {
                        openLinkDialog(btn);
                        return;
                    } else {
                        state.visual.runCommand(name);
                    }
                    notifyChange();
                    updateHeadingLabel();
                });
                toolbarEl.appendChild(btn);
            }

            // Mode segment control at the end of the toolbar
            if (sourceToggle) {
                const seg = document.createElement('div');
                seg.className = 'jp-segment jp-segment-sm plg-emd-source-toggle';
                seg.innerHTML = '<label class="jp-segment-item">'
                    + '<input type="radio" value="visual">'
                    + '<span class="plg-emd-seg-long">{{i18n.plugin.editMarkdown.card.modeVisual}}</span>'
                    + '<span class="plg-emd-seg-short">Aa</span></label>'
                    + '<label class="jp-segment-item">'
                    + '<input type="radio" value="markdown">'
                    + '<span class="plg-emd-seg-long">{{i18n.plugin.editMarkdown.toolbar.segmentMarkdown}}</span>'
                    + '<span class="plg-emd-seg-short">M\u2193</span></label>';
                seg.addEventListener('change', (event) => {
                    if (event.target.value && event.target.value !== state.mode) {
                        adapter.setMode(event.target.value);
                    }
                });
                state.sourceToggleEl = seg;
                toolbarEl.appendChild(seg);
                if (jPulse.UI.input && jPulse.UI.input.segment) {
                    jPulse.UI.input.segment.init(seg);
                }
            }
            if (typeof ResizeObserver === 'function' && state.sourceToggleEl) {
                const checkCompact = () => {
                    toolbarEl.classList.remove('plg-emd-compact');
                    const kids = Array.from(toolbarEl.children).filter((el) => el.offsetParent !== null || el.offsetTop || el.offsetHeight);
                    let wrapped = false;
                    if (kids.length > 1) {
                        const top = kids[0].offsetTop;
                        wrapped = kids.some((el) => el.offsetTop > top + 4);
                    }
                    toolbarEl.classList.toggle('plg-emd-compact', wrapped);
                };
                const ro = new ResizeObserver(() => checkCompact());
                ro.observe(toolbarEl);
                checkCompact();
            }

            if (!toolbarEl.children.length || options.readOnly) {
                toolbarEl.style.display = 'none';
            }

            // Keys: Mod+S / Mod+Enter save, Escape cancel
            element.addEventListener('keydown', (event) => {
                if (state.destroyed) {
                    return;
                }
                if (isModKey(event) && (event.key === 's' || event.key === 'Enter')) {
                    event.preventDefault();
                    event.stopPropagation();
                    if (typeof options.onSave === 'function') {
                        options.onSave(adapter);
                    }
                } else if (event.key === 'Escape' && typeof options.onCancel === 'function') {
                    event.stopPropagation();
                    options.onCancel(adapter);
                }
            });

            // Mod+click: link follow and token follow; plain click places the cursor
            element.addEventListener('click', (event) => {
                if (!isModKey(event)) {
                    return;
                }
                const tokenEl = event.target.closest && event.target.closest('.plg-emd-token');
                if (tokenEl) {
                    const name = tokenEl.getAttribute('data-token-name');
                    const raw = tokenEl.getAttribute('data-token-value') || '';
                    const def = tokens.find((t) => t && t.name === name);
                    if (def && typeof def.onFollow === 'function') {
                        event.preventDefault();
                        event.stopPropagation();
                        def.onFollow(raw, event);
                        return;
                    }
                }
                const linkEl = event.target.closest && event.target.closest('a[href]');
                if (linkEl) {
                    event.preventDefault();
                    event.stopPropagation();
                    const href = linkEl.getAttribute('href');
                    if (typeof options.onLinkFollow === 'function') {
                        options.onLinkFollow(href, event);
                    } else if (href) {
                        window.open(href, '_blank', 'noopener');
                    }
                }
            });

            const adapter = {
                getText() {
                    if (state.mode === 'visual' && state.visual) {
                        return state.visual.getText();
                    }
                    return state.textarea ? state.textarea.value : state.baseline;
                },

                setText(text) {
                    const value = typeof text === 'string' ? text : '';
                    state.baseline = value;
                    if (state.mode === 'visual' && state.visual) {
                        state.visual.setText(value);
                    } else if (state.textarea) {
                        state.textarea.value = value;
                    }
                },

                isDirty() {
                    return adapter.getText() !== state.baseline;
                },

                getMode() {
                    return state.mode;
                },

                /**
                 * Switch this instance between visual and markdown. Unsaved edits
                 * carry over in both directions. The user setting is not changed
                 */
                async setMode(targetMode) {
                    if (targetMode !== 'visual' && targetMode !== 'markdown') {
                        return;
                    }
                    if (targetMode === state.mode) {
                        return;
                    }
                    const text = adapter.getText();
                    await enterMode(targetMode, text);
                },

                focus() {
                    if (state.mode === 'visual' && state.visual && state.visual.view) {
                        state.visual.view.focus();
                    } else if (state.textarea) {
                        state.textarea.focus();
                    }
                },

                runCommand(name, args) {
                    return state.visual ? state.visual.runCommand(name, args) : false;
                },

                destroy() {
                    if (state.destroyed) {
                        return;
                    }
                    state.destroyed = true;
                    state.docListeners.forEach(([type, fn]) => document.removeEventListener(type, fn));
                    state.docListeners.length = 0;
                    closeLinkDialog();
                    if (state.visual) {
                        state.visual.destroy();
                        state.visual = null;
                    }
                    element.textContent = '';
                    element.classList.remove('plg-emd');
                },

                // exposed for tests and advanced integrations
                _state: state,
                _visual: () => state.visual
            };

            await enterMode(mode, state.baseline);
            return adapter;
        }
    };

    // Exposed for tests
    jPulse.UI.editMarkdown._resolveToolbar = resolveToolbar;

    // Custom config renderers (plugin.json type 'custom' fields). The schema-form
    // renderer resolves dotted names against window.jPulse.plugins.* first
    jPulse.plugins = jPulse.plugins || {};
    jPulse.plugins.editMarkdown = {
        /**
         * Toolbar button list editor for the toolbar config field: one row per
         * known button with a checkbox (included) and up/down ordering. The value
         * is the array of enabled button ids in row order; an empty array means
         * the built-in default set. Buttons added by later plugin versions are
         * not in a saved list, so they stay hidden until the admin enables them
         * @param {Object} ctx - { container, value, onChange, schema, config, disabled }
         */
        renderToolbarEditor: function(ctx) {
            const container = ctx.container;
            const onChange = ctx.onChange;
            const disabled = !!ctx.disabled;
            const escape = jPulse.string.escapeHtml;
            const canonical = TOOLBAR_DEFAULT.concat(
                Object.keys(BUTTON_DEFS).filter((id) => !TOOLBAR_DEFAULT.includes(id)));
            const labelOf = (id) => BUTTON_DEFS[id].tooltip.replace(/\s*[（(]%SHORTCUT%[)）]/g, '');

            // Enabled rows first in saved order, then the rest in canonical order.
            // An empty saved value means the default set: display it in full
            const saved = Array.isArray(ctx.value)
                ? ctx.value.filter((id) => typeof id === 'string' && BUTTON_DEFS[id])
                : [];
            const rows = [];
            (saved.length ? saved : canonical).forEach((id) => {
                if (!rows.some((row) => row.id === id)) {
                    rows.push({ id, enabled: true });
                }
            });
            canonical.forEach((id) => {
                if (!rows.some((row) => row.id === id)) {
                    rows.push({ id, enabled: false });
                }
            });

            const emit = () => onChange(rows.filter((row) => row.enabled).map((row) => row.id));
            let dragIdx = null;

            function render() {
                const rowsHtml = rows.map((row, idx) => {
                    const def = BUTTON_DEFS[row.id];
                    const handle = disabled ? '' :
                        '<span class="plg-emd-tbed-drag" draggable="true" data-idx="' + idx + '" title="Drag to reorder">⋮⋮</span>';
                    return '<div class="plg-emd-tbed-row" data-idx="' + idx + '">'
                        + handle
                        + '<label class="plg-emd-tbed-label">'
                        + '<input type="checkbox" class="plg-emd-tbed-check" data-idx="' + idx + '"'
                        + (row.enabled ? ' checked' : '') + (disabled ? ' disabled' : '') + '>'
                        + '<span class="plg-emd-tbed-glyph">' + def.glyph + '</span>'
                        + escape(labelOf(row.id))
                        + '</label>'
                        + '</div>';
                }).join('');
                container.innerHTML = '<div class="plg-emd-tbed">' + rowsHtml + '</div>';
                if (disabled) {
                    return;
                }
                container.querySelectorAll('.plg-emd-tbed-check').forEach((box) => {
                    box.addEventListener('change', () => {
                        rows[parseInt(box.dataset.idx, 10)].enabled = box.checked;
                        emit();
                    });
                });
                // Drag to reorder: the dragged index lives in the closure, so no
                // dataTransfer is needed and the logic is testable without a real DnD impl
                container.querySelectorAll('.plg-emd-tbed-drag').forEach((handle) => {
                    handle.addEventListener('dragstart', (event) => {
                        dragIdx = parseInt(handle.dataset.idx, 10);
                        if (event.dataTransfer) {
                            event.dataTransfer.effectAllowed = 'move';
                        }
                    });
                });
                const clearDropMarks = () => {
                    container.querySelectorAll('.plg-emd-tbed-drop-before, .plg-emd-tbed-drop-after').forEach((el) => {
                        el.classList.remove('plg-emd-tbed-drop-before', 'plg-emd-tbed-drop-after');
                    });
                };
                // Insertion point in original row indexing: before the target row,
                // or after it when the pointer is in its lower half
                const dropPoint = (rowEl, event) => {
                    const rect = rowEl.getBoundingClientRect();
                    const after = event.clientY - rect.top > rect.height / 2;
                    return parseInt(rowEl.dataset.idx, 10) + (after ? 1 : 0);
                };
                container.querySelectorAll('.plg-emd-tbed-row').forEach((rowEl) => {
                    rowEl.addEventListener('dragover', (event) => {
                        event.preventDefault();
                        clearDropMarks();
                        const rect = rowEl.getBoundingClientRect();
                        const after = event.clientY - rect.top > rect.height / 2;
                        rowEl.classList.add(after ? 'plg-emd-tbed-drop-after' : 'plg-emd-tbed-drop-before');
                    });
                    rowEl.addEventListener('drop', (event) => {
                        event.preventDefault();
                        if (dragIdx === null) {
                            return;
                        }
                        let point = dropPoint(rowEl, event);
                        const moved = rows.splice(dragIdx, 1)[0];
                        if (dragIdx < point) {
                            point -= 1;
                        }
                        rows.splice(point, 0, moved);
                        dragIdx = null;
                        emit();
                        render();
                    });
                });
                container.querySelectorAll('.plg-emd-tbed-drag').forEach((handle) => {
                    handle.addEventListener('dragend', () => {
                        dragIdx = null;
                        clearDropMarks();
                    });
                });
            }
            render();
        }
    };
})();

// EOF plugins/edit-markdown/webapp/view/jpulse-common.js
