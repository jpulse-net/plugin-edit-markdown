/**
 * @name            jPulse Framework / Plugins / Edit-Markdown / Tests / Unit / Controller / Edit Markdown Controller
 * @tagline         Edit-markdown controller settings API tests
 * @description     Mode resolution and sanitization, toolbar passthrough
 * @file            plugins/edit-markdown/webapp/tests/unit/controller/edit-markdown.test.js
 * @version         1.0.6
 * @release         2026-12-14
 * @repository      https://github.com/jpulse-net/plugin-edit-markdown
 * @author          jPulse Team, https://jpulse.net
 * @copyright       2026 Peter Thoeny, https://twiki.org & https://github.com/peterthoeny/
 * @license         BUSL-1.1
 * @genai           90%, Devin, SWE-2.1
 */

import { describe, test, expect, beforeEach, jest } from '@jest/globals';
import EditMarkdownController from '../../../controller/editMarkdown.js';
import { extendUserSchema, getUserCardVisible, setUserCardVisible, syncUserCardMeta } from '../../../model/editMarkdown.js';

function res() {
    return {
        statusCode: 200,
        body: null,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(body) {
            this.body = body;
            return this;
        }
    };
}

function req(session) {
    return { session: session || {}, query: {}, body: {}, originalUrl: '/api/1/edit-markdown/settings', path: '/api/1/edit-markdown/settings', method: 'GET' };
}

function setupGlobals(config) {
    const metadata = {};
    global.LogController = {
        logRequest: jest.fn(),
        logInfo: jest.fn(),
        logError: jest.fn(),
        logWarning: jest.fn()
    };
    global.PluginModel = {
        getByName: jest.fn(async () => ({ config: config || {} }))
    };
    global.UserModel = {
        findByUsername: jest.fn(async () => null),
        coreDisplaySchema: { preferences: {} },
        extendSchema(extension) {
            for (const [blockKey, blockDef] of Object.entries(extension)) {
                if (blockDef && blockDef._meta) {
                    metadata[blockKey] = blockDef;
                }
            }
        },
        extendDisplaySchema(blockKey, fields) {
            Object.assign(this.coreDisplaySchema[blockKey], fields);
        },
        getSchemaExtensionsMetadata() {
            return metadata;
        },
        _metadata: metadata
    };
    return metadata;
}

function setupI18n() {
    global.i18n = {
        langs: {
            en: { plugin: { editMarkdown: { card: {
                modeSiteDefault: 'Site default: {{default}}',
                modeVisual: 'Visual',
                modeMarkdown: 'Markdown (plain text)'
            } } } },
            de: { plugin: { editMarkdown: { card: {
                modeSiteDefault: 'Site-Standard ({{default}})',
                modeVisual: 'Visuell',
                modeMarkdown: 'Markdown (Nur-Text)'
            } } } }
        },
        substitute(text, context = {}) {
            return text.replace(/{{(.*?)}}/g, (m, p1) => (p1 in context ? context[p1] : m));
        },
        translate(req, keyPath, context = {}) {
            const keys = keyPath.split('.');
            let result = this.langs.en;
            for (const key of keys) {
                result = result && result[key];
            }
            if (typeof result !== 'string') {
                return keyPath;
            }
            return this.substitute(result, context);
        }
    };
}

describe('markdown editor settings API', () => {
    beforeEach(() => {
        setupGlobals({});
    });

    test('anonymous user gets the site default mode', async () => {
        setupGlobals({ defaultMode: 'markdown' });
        const r = res();
        await EditMarkdownController.apiSettings(req(), r);
        expect(r.body.success).toBe(true);
        expect(r.body.data).toEqual({ defaultMode: 'markdown', allowUserChoice: true, userMode: '', mode: 'markdown', toolbar: [] });
        expect(global.LogController.logInfo).toHaveBeenCalled();
    });

    test('user without a setting gets the site default', async () => {
        global.UserModel.findByUsername = jest.fn(async () => ({ username: 'alice' }));
        const r = res();
        await EditMarkdownController.apiSettings(req({ user: { username: 'alice' } }), r);
        expect(r.body.data.userMode).toBe('');
        expect(r.body.data.mode).toBe('visual');
    });

    test('user setting wins when allowed', async () => {
        global.UserModel.findByUsername = jest.fn(async () => ({ username: 'alice', editMarkdown: { mode: 'markdown' } }));
        const r = res();
        await EditMarkdownController.apiSettings(req({ user: { username: 'alice' } }), r);
        expect(r.body.data.userMode).toBe('markdown');
        expect(r.body.data.mode).toBe('markdown');
    });

    test('allowUserChoice off ignores the user setting', async () => {
        setupGlobals({ defaultMode: 'visual', allowUserChoice: false });
        global.UserModel.findByUsername = jest.fn(async () => ({ username: 'alice', editMarkdown: { mode: 'markdown' } }));
        const r = res();
        await EditMarkdownController.apiSettings(req({ user: { username: 'alice' } }), r);
        expect(r.body.data.mode).toBe('visual');
        expect(r.body.data.allowUserChoice).toBe(false);
    });

    test('invalid stored user mode falls back to default', async () => {
        setupGlobals({ defaultMode: 'markdown' });
        global.UserModel.findByUsername = jest.fn(async () => ({ username: 'alice', editMarkdown: { mode: 'bogus' } }));
        const r = res();
        await EditMarkdownController.apiSettings(req({ user: { username: 'alice' } }), r);
        expect(r.body.data.userMode).toBe('');
        expect(r.body.data.mode).toBe('markdown');
    });

    test('plugin config read failure sends a 500', async () => {
        global.PluginModel.getByName = jest.fn(async () => { throw new Error('db down'); });
        const r = res();
        await EditMarkdownController.apiSettings(req(), r);
        expect(r.statusCode).toBe(500);
        expect(r.body.success).toBe(false);
        expect(global.LogController.logError).toHaveBeenCalled();
    });

    test('missing plugin document uses defaults', async () => {
        global.PluginModel.getByName = jest.fn(async () => null);
        const r = res();
        await EditMarkdownController.apiSettings(req(), r);
        expect(r.body.data.mode).toBe('visual');
    });

    test('configured toolbar list passes through, non-strings dropped', async () => {
        setupGlobals({ toolbar: ['bold', 'italic', 42, null, 'table'] });
        const r = res();
        await EditMarkdownController.apiSettings(req(), r);
        expect(r.body.data.toolbar).toEqual(['bold', 'italic', 'table']);
    });

    test('missing or non-array toolbar config yields an empty list', async () => {
        setupGlobals({ toolbar: 'bold' });
        const r = res();
        await EditMarkdownController.apiSettings(req(), r);
        expect(r.body.data.toolbar).toEqual([]);
    });
});

describe('user card visibility', () => {
    beforeEach(() => {
        setupGlobals({});
        setupI18n();
    });

    test('extendUserSchema registers storage without a card and injects into preferences', () => {
        extendUserSchema();
        const meta = global.UserModel.getSchemaExtensionsMetadata();
        expect(meta.editMarkdown).toBeTruthy();
        expect(meta.editMarkdown._meta.plugin).toBe('edit-markdown');
        expect(meta.editMarkdown._meta.userCard).toBeUndefined();
        expect(meta.editMarkdown.mode).toEqual({ type: 'string', default: '' });
        const injected = global.UserModel.coreDisplaySchema.preferences.mode;
        expect(injected.inputType).toBe('select');
        expect(injected.dataPath).toBe('editMarkdown.mode');
        expect(injected.options.map((o) => o.value)).toEqual(['', 'visual', 'markdown']);
    });

    test('initialize hides the card when allowUserChoice is false', async () => {
        setupGlobals({ allowUserChoice: false });
        await EditMarkdownController.initialize();
        expect(getUserCardVisible()).toBe(false);
    });

    test('initialize shows the card by default and when config unreadable', async () => {
        await EditMarkdownController.initialize();
        expect(getUserCardVisible()).toBe(true);
        global.PluginModel.getByName = jest.fn(async () => { throw new Error('not ready'); });
        await EditMarkdownController.initialize();
        expect(getUserCardVisible()).toBe(true);
    });

    test('onPluginConfigBeforeSave follows the new config', async () => {
        extendUserSchema();
        await EditMarkdownController.onPluginConfigBeforeSave({ configData: { allowUserChoice: false } });
        expect(getUserCardVisible()).toBe(false);
        await EditMarkdownController.onPluginConfigBeforeSave({ configData: { allowUserChoice: true } });
        expect(getUserCardVisible()).toBe(true);
    });

    test('settings API re-syncs the card visibility', async () => {
        setupGlobals({ allowUserChoice: false });
        extendUserSchema();
        setUserCardVisible(true);
        expect(getUserCardVisible()).toBe(true);
        await EditMarkdownController.apiSettings(req(), res());
        expect(getUserCardVisible()).toBe(false);
    });

    test('site default label resolves as a plain string in the default language', async () => {
        setupI18n();
        extendUserSchema();
        expect(global.UserModel.coreDisplaySchema.preferences.mode.options[0].label).toBe('Site default: Visual');
        syncUserCardMeta({ defaultMode: 'markdown' });
        expect(global.UserModel.coreDisplaySchema.preferences.mode.options[0].label).toBe('Site default: Markdown (plain text)');
        syncUserCardMeta({});
        expect(global.UserModel.coreDisplaySchema.preferences.mode.options[0].label).toBe('Site default: Visual');
    });

    test('extendUserSchema resolves the label from the passed defaultMode', async () => {
        setupI18n();
        extendUserSchema('markdown');
        expect(global.UserModel.coreDisplaySchema.preferences.mode.options[0].label).toBe('Site default: Markdown (plain text)');
    });

    test('initialize syncs the site default label from config', async () => {
        setupGlobals({ defaultMode: 'markdown' });
        setupI18n();
        await EditMarkdownController.initialize();
        expect(global.UserModel.coreDisplaySchema.preferences.mode.options[0].label).toBe('Site default: Markdown (plain text)');
    });

    test('onPluginConfigBeforeSave syncs the site default label', async () => {
        setupI18n();
        extendUserSchema();
        await EditMarkdownController.onPluginConfigBeforeSave({ configData: { defaultMode: 'markdown' } });
        expect(global.UserModel.coreDisplaySchema.preferences.mode.options[0].label).toBe('Site default: Markdown (plain text)');
        await EditMarkdownController.onPluginConfigBeforeSave({ configData: { defaultMode: 'visual' } });
        expect(global.UserModel.coreDisplaySchema.preferences.mode.options[0].label).toBe('Site default: Visual');
    });
});

// EOF plugins/edit-markdown/webapp/tests/unit/controller/edit-markdown.test.js
