/**
 * @name            jPulse Framework / Plugins / Edit-Markdown / WebApp / Model / Edit Markdown
 * @tagline         editMarkdown user schema extension and mode resolution
 * @description     User settings card for the editor mode, runtime card visibility,
 *                  and the pure resolveMode function shared by controller and tests
 * @file            plugins/edit-markdown/webapp/model/editMarkdown.js
 * @version         1.0.6
 * @release         2026-12-14
 * @repository      https://github.com/jpulse-net/plugin-edit-markdown
 * @author          jPulse Team, https://jpulse.net
 * @copyright       2026 Peter Thoeny, https://twiki.org & https://github.com/peterthoeny/
 * @license         BUSL-1.1
 * @genai           90%, Devin, SWE-2.1
 */

export const VALID_MODES = ['visual', 'markdown'];

/**
 * Add the editMarkdown block to the user schema with a user settings card.
 * The card visibility is mutated at runtime by setUserCardVisible(), following
 * the plugin config allowUserChoice
 */
export function extendUserSchema(defaultMode) {
    const model = global.UserModel;
    if (!model || typeof model.extendSchema !== 'function') {
        return;
    }
    const defaultEditor = defaultMode === 'markdown' ? 'modeMarkdown' : 'modeVisual';
    const context = { default: global.i18n.translate(null, `plugin.editMarkdown.card.${defaultEditor}`) };
    const message = global.i18n.translate(null, 'plugin.editMarkdown.card.modeSiteDefault', context);
    // Storage: the editMarkdown block holds the data, with no card of its own -
    // the field renders inside the core Preferences card instead
    model.extendSchema({
        editMarkdown: {
            _meta: {
                plugin: 'edit-markdown'
            },
            mode: {
                type: 'string',
                default: ''
            }
        }
    });
    // Display: inject the mode select into the core Preferences card; storage stays
    // in the plugin namespace via dataPath. Visibility is mutated at runtime by
    // setUserCardVisible(), following the plugin config allowUserChoice
    model.extendDisplaySchema('preferences', {
        mode: {
            type: 'string',
            inputType: 'select',
            label: '{{i18n.plugin.editMarkdown.card.mode}}',
            dataPath: 'editMarkdown.mode',
            options: [
                { value: '', label: message },
                { value: 'visual', label: '{{i18n.plugin.editMarkdown.card.modeVisual}}' },
                { value: 'markdown', label: '{{i18n.plugin.editMarkdown.card.modeMarkdown}}' }
            ],
            userCard: { visible: true },
            adminCard: { visible: false }
        }
    });
}

/**
 * Resolve which editor a user gets.
 * @param {object} config - Plugin config (defaultMode, allowUserChoice)
 * @param {string} userMode - Stored user setting, '' when unset
 * @returns {{ defaultMode: string, allowUserChoice: boolean, userMode: string, mode: string }}
 */
export function resolveMode(config, userMode) {
    const defaultMode = config && config.defaultMode === 'markdown' ? 'markdown' : 'visual';
    const allowUserChoice = !config || config.allowUserChoice !== false;
    const validUserMode = VALID_MODES.includes(userMode) ? userMode : '';
    return {
        defaultMode,
        allowUserChoice,
        userMode: validUserMode,
        mode: allowUserChoice && validUserMode ? validUserMode : defaultMode
    };
}

/**
 * Mutate the live schema extension metadata so the user settings card shows
 * only when the plugin config allows user choice. The settings page and the
 * user update filter read the metadata on every request
 */
export function setUserCardVisible(visible) {
    const mode = global.UserModel?.coreDisplaySchema?.preferences?.mode;
    if (mode && mode.userCard) {
        mode.userCard.visible = visible !== false;
    }
}

/**
 * Mutate the live schema extension metadata so the first option of the mode
 * select shows the current site default, e.g. "Site default: Visual"
 */
export function setSiteDefaultLabel(defaultMode) {
    const mode = global.UserModel?.coreDisplaySchema?.preferences?.mode;
    if (!mode?.options?.length) {
        return;
    }
    const defaultEditor = defaultMode === 'markdown' ? 'modeMarkdown' : 'modeVisual';
    const context = { default: global.i18n.translate(null, `plugin.editMarkdown.card.${defaultEditor}`) };
    mode.options[0].label = global.i18n.translate(null, 'plugin.editMarkdown.card.modeSiteDefault', context);
}

/**
 * Sync all runtime card metadata from the plugin config: card visibility
 * follows allowUserChoice, the site default option label follows defaultMode
 */
export function syncUserCardMeta(config) {
    setUserCardVisible(!config || config.allowUserChoice !== false);
    setSiteDefaultLabel(config && config.defaultMode);
}

/**
 * Read the current card visibility, for tests and diagnostics
 */
export function getUserCardVisible() {
    const mode = global.UserModel?.coreDisplaySchema?.preferences?.mode;
    return !mode || !mode.userCard || mode.userCard.visible !== false;
}

// EOF plugins/edit-markdown/webapp/model/editMarkdown.js
