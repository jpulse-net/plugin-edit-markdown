/**
 * @name            jPulse Framework / Plugins / Edit-Markdown / Bin / Src / Shim Vue
 * @tagline         Map vue imports to the framework window.Vue
 * @description     esbuild aliases 'vue' to this module, so the editor bundle uses the
 *                  Vue global build served from /common/vue/ instead of a second copy
 * @file            plugins/edit-markdown/bin/src/shim-vue.js
 * @version         1.0.6
 * @release         2026-12-14
 * @repository      https://github.com/jpulse-net/plugin-edit-markdown
 * @author          jPulse Team, https://jpulse.net
 * @copyright       2026 Peter Thoeny, https://twiki.org & https://github.com/peterthoeny/
 * @license         BUSL-1.1
 * @genai           90%, Devin, SWE-2.1
 */

const V = window.Vue;

if (!V) {
    throw new Error('edit-markdown: window.Vue is missing. Load /common/vue/vue.min.js first.');
}

export const Fragment = V.Fragment;
export const computed = V.computed;
export const createApp = V.createApp;
export const defineComponent = V.defineComponent;
export const h = V.h;
export const nextTick = V.nextTick;
export const onMounted = V.onMounted;
export const onUnmounted = V.onUnmounted;
export const ref = V.ref;
export const shallowRef = V.shallowRef;
export const watch = V.watch;
export const watchEffect = V.watchEffect;

export default V;

// EOF plugins/edit-markdown/bin/src/shim-vue.js
