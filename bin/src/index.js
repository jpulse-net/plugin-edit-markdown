/**
 * @name            jPulse Framework / Plugins / Edit-Markdown / Bin / Src / Index
 * @tagline         Bundle entry, exposes window.jPulseEditMarkdownLib
 * @description     One browser global for the plugin jpulse-common.js. CSS is bundled
 *                  from index.css. Vue and KaTeX come from the framework globals
 * @file            plugins/edit-markdown/bin/src/index.js
 * @version         1.0.6
 * @release         2026-12-14
 * @repository      https://github.com/jpulse-net/plugin-edit-markdown
 * @author          jPulse Team, https://jpulse.net
 * @copyright       2026 Peter Thoeny, https://twiki.org & https://github.com/peterthoeny/
 * @license         BUSL-1.1
 * @genai           90%, Devin, SWE-2.1
 */

import './index.css';

import { createVisualEditor } from './editor.js';
import {
    maskMath,
    minimalSave,
    serializerOptions,
    mathRestorePluginFactory,
    tokenRestorePluginFactory,
    breaksPlugin
} from './markdown-dialect.js';
import { mathSource } from './nodes.js';

window.jPulseEditMarkdownLib = {
    createVisualEditor,
    minimalSave,
    // exposed for tests and for the plugin jpulse-common.js
    _internals: {
        maskMath,
        serializerOptions,
        mathRestorePluginFactory,
        tokenRestorePluginFactory,
        breaksPlugin,
        mathSource
    }
};

// EOF plugins/edit-markdown/bin/src/index.js
