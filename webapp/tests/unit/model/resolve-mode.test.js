/**
 * @name            jPulse Framework / Plugins / Edit-Markdown / Tests / Unit / Model / Resolve Mode
 * @tagline         resolveMode model unit tests
 * @description     Editor mode resolution matrix: plugin default, user choice, allowUserChoice
 * @file            plugins/edit-markdown/webapp/tests/unit/model/resolve-mode.test.js
 * @version         1.0.6
 * @release         2026-12-14
 * @repository      https://github.com/jpulse-net/plugin-edit-markdown
 * @author          jPulse Team, https://jpulse.net
 * @copyright       2026 Peter Thoeny, https://twiki.org & https://github.com/peterthoeny/
 * @license         BUSL-1.1
 * @genai           90%, Devin, SWE-2.1
 */

import { describe, test, expect } from '@jest/globals';
import { resolveMode } from '../../../model/editMarkdown.js';

describe('resolveMode', () => {
    const cases = [
        // [name, config, userMode, expected]
        ['default visual, no user setting', {}, '', { defaultMode: 'visual', allowUserChoice: true, userMode: '', mode: 'visual' }],
        ['default markdown, no user setting', { defaultMode: 'markdown' }, '', { defaultMode: 'markdown', allowUserChoice: true, userMode: '', mode: 'markdown' }],
        ['user visual wins over markdown default', { defaultMode: 'markdown' }, 'visual', { defaultMode: 'markdown', allowUserChoice: true, userMode: 'visual', mode: 'visual' }],
        ['user markdown wins over visual default', { defaultMode: 'visual' }, 'markdown', { defaultMode: 'visual', allowUserChoice: true, userMode: 'markdown', mode: 'markdown' }],
        ['allowUserChoice off ignores user setting', { defaultMode: 'visual', allowUserChoice: false }, 'markdown', { defaultMode: 'visual', allowUserChoice: false, userMode: 'markdown', mode: 'visual' }],
        ['invalid user mode falls back to default', { defaultMode: 'markdown' }, 'wysiwyg', { defaultMode: 'markdown', allowUserChoice: true, userMode: '', mode: 'markdown' }],
        ['invalid defaultMode falls back to visual', { defaultMode: 'wysiwyg' }, '', { defaultMode: 'visual', allowUserChoice: true, userMode: '', mode: 'visual' }],
        ['missing config defaults', null, '', { defaultMode: 'visual', allowUserChoice: true, userMode: '', mode: 'visual' }],
        ['undefined config defaults', undefined, 'visual', { defaultMode: 'visual', allowUserChoice: true, userMode: 'visual', mode: 'visual' }]
    ];
    test.each(cases)('%s', (name, config, userMode, expected) => {
        expect(resolveMode(config, userMode)).toEqual(expected);
    });
});

// EOF plugins/edit-markdown/webapp/tests/unit/model/resolve-mode.test.js
