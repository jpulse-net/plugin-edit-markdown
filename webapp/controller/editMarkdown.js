/**
 * @name            jPulse Framework / Plugins / Edit-Markdown / WebApp / Controller / Edit Markdown
 * @tagline         Editor settings API and user card visibility
 * @description     GET /api/1/edit-markdown/settings resolves the editor mode
 *                  from fresh plugin config and the signed-in user's setting;
 *                  the user settings card visibility follows allowUserChoice
 * @file            plugins/edit-markdown/webapp/controller/editMarkdown.js
 * @version         1.0.6
 * @release         2026-12-14
 * @repository      https://github.com/jpulse-net/plugin-edit-markdown
 * @author          jPulse Team, https://jpulse.net
 * @copyright       2026 Peter Thoeny, https://twiki.org & https://github.com/peterthoeny/
 * @license         BUSL-1.1
 * @genai           90%, Devin, SWE-2.1
 */

import PluginModel from '../../../../webapp/model/plugin.js';
import { extendUserSchema, resolveMode, syncUserCardMeta } from '../model/editMarkdown.js';

const PLUGIN_NAME = 'edit-markdown';

class EditMarkdownController {

    static hooks = {
        onPluginConfigBeforeSave: { priority: 100 }
    };

    static routes = [
        { method: 'GET', path: '/api/1/edit-markdown/settings', handler: 'apiSettings', auth: 'none' }
    ];

    static async initialize() {
        let config = {};
        try {
            const doc = await EditMarkdownController._pluginModel().getByName(PLUGIN_NAME);
            if (doc && doc.config) {
                config = doc.config;
            }
        } catch (error) {
            // Config not readable yet (early init): default to visible
        }
        extendUserSchema(config.defaultMode);
        syncUserCardMeta(config);
    }

    static _pluginModel() {
        return global.PluginModel || PluginModel;
    }

    static _log() {
        return global.LogController;
    }

    static _sendError(req, res, status, message, code) {
        if (global.CommonUtils?.sendError) {
            return global.CommonUtils.sendError(req, res, status, message, code);
        }
        return res.status(status).json({ success: false, error: message, code });
    }

    /**
     * Hook: keep the user settings card visibility in sync when the config is saved
     */
    static async onPluginConfigBeforeSave(context) {
        const configData = context && context.configData;
        if (configData) {
            syncUserCardMeta(configData);
        }
    }

    /**
     * GET /api/1/edit-markdown/settings
     * Open to anonymous users (public pages can host editors). Reads the plugin
     * config fresh on each call and resolves the mode for the signed-in user
     */
    static async apiSettings(req, res) {
        EditMarkdownController._log()?.logRequest?.(req, 'editMarkdown.apiSettings', '');
        try {
            const doc = await EditMarkdownController._pluginModel().getByName(PLUGIN_NAME);
            const config = doc && doc.config ? doc.config : {};
            let userMode = '';
            const username = req.session && req.session.user && req.session.user.username;
            if (username && global.UserModel && typeof global.UserModel.findByUsername === 'function') {
                const user = await global.UserModel.findByUsername(username);
                if (user && user.editMarkdown && typeof user.editMarkdown.mode === 'string') {
                    userMode = user.editMarkdown.mode;
                }
            }
            const resolved = resolveMode(config, userMode);
            // Toolbar list passes through as opaque strings; the client validates
            // the ids against its button registry and drops what it does not know
            const toolbar = Array.isArray(config.toolbar)
                ? config.toolbar.filter((id) => typeof id === 'string')
                : [];
            // Re-sync the card metadata: a multi-instance deployment may hold
            // a stale value until the first settings call after a config change
            syncUserCardMeta(config);
            EditMarkdownController._log()?.logInfo?.(req, 'editMarkdown.apiSettings',
                `success: mode=${resolved.mode} user=${username || 'anonymous'}`);
            return res.json({ success: true, data: { ...resolved, toolbar } });
        } catch (error) {
            EditMarkdownController._log()?.logError?.(req, 'editMarkdown.apiSettings', `error: ${error.message}`);
            return EditMarkdownController._sendError(req, res, 500, 'Failed to read editor settings', 'SETTINGS_ERROR');
        }
    }
}

export default EditMarkdownController;

// EOF plugins/edit-markdown/webapp/controller/editMarkdown.js
