#!/usr/bin/env node
/**
 * @name            jPulse Framework / Plugins / Edit-Markdown / Bin / Build Assets
 * @tagline         Bundle the editor into one browser script and one CSS file
 * @description     Bundles bin/src with esbuild. Vue and KaTeX are aliased to the
 *                  framework globals. Fails on remote URLs, or if vue, katex, or
 *                  codemirror end up in the bundle. Copies license files of every
 *                  bundled package. Output is committed under webapp/static/assets
 * @file            plugins/edit-markdown/bin/build-assets.js
 * @version         1.0.6
 * @release         2026-12-14
 * @repository      https://github.com/jpulse-net/plugin-edit-markdown
 * @author          jPulse Team, https://jpulse.net
 * @copyright       2026 Peter Thoeny, https://twiki.org & https://github.com/peterthoeny/
 * @license         BUSL-1.1
 * @genai           90%, Devin, SWE-2.1
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pluginDir = path.resolve(__dirname, '..');
const buildDir = path.join(pluginDir, 'tmp', 'build');
const outDir = path.join(pluginDir, 'webapp', 'static', 'assets', 'edit-markdown');
const versions = JSON.parse(fs.readFileSync(path.join(__dirname, 'build-versions.json'), 'utf8'));

function fail(message) {
    console.error('error: ' + message);
    process.exit(1);
}

if (!fs.existsSync(buildDir)) {
    fail('tmp/build not found. Run bin/build-assets instead of this script directly.');
}

// ========================================================================
// Guard: the pinned crepe must accept the framework vue and katex versions
// ========================================================================

const crepePkg = JSON.parse(fs.readFileSync(path.join(buildDir, 'node_modules', '@milkdown', 'crepe', 'package.json'), 'utf8'));
const vueRange = crepePkg.dependencies && crepePkg.dependencies.vue;
const katexRange = crepePkg.dependencies && crepePkg.dependencies.katex;

function minVersion(range) {
    const m = String(range || '').match(/(\d+)\.(\d+)\.(\d+)/);
    return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

function atLeast(version, minimum) {
    const v = version.split('.').map(Number);
    for (let i = 0; i < 3; i++) {
        if (v[i] > minimum[i]) return true;
        if (v[i] < minimum[i]) return false;
    }
    return true;
}

if (vueRange) {
    const min = minVersion(vueRange);
    if (!min || !atLeast(versions.framework.vue, min)) {
        fail(`crepe wants vue ${vueRange}, framework has ${versions.framework.vue}. Upgrade the framework Vue first, or pin an older crepe.`);
    }
}
if (katexRange) {
    const min = minVersion(katexRange);
    if (!min || !atLeast(versions.framework.katex, min)) {
        fail(`crepe wants katex ${katexRange}, framework has ${versions.framework.katex}. Upgrade the framework KaTeX first, or pin an older crepe.`);
    }
}

// Sanity: the framework Vue file really is that version
const frameworkVue = path.resolve(pluginDir, '..', '..', 'webapp', 'static', 'common', 'vue', 'vue.js');
if (fs.existsSync(frameworkVue)) {
    const head = fs.readFileSync(frameworkVue, 'utf8').slice(0, 4000);
    const m = head.match(/version = "([0-9.]+)"/);
    if (m && m[1] !== versions.framework.vue) {
        fail(`framework Vue is ${m[1]}, expected ${versions.framework.vue}. Update build-versions.json.`);
    }
}

// ========================================================================
// Bundle
// ========================================================================

const esbuild = await import(pathToFileURL(path.join(buildDir, 'node_modules', 'esbuild', 'lib', 'main.js')).href);

fs.mkdirSync(outDir, { recursive: true });

const result = await esbuild.build({
    entryPoints: [path.join(__dirname, 'src', 'index.js')],
    bundle: true,
    minify: true,
    format: 'iife',
    target: 'es2022',
    platform: 'browser',
    outfile: path.join(outDir, 'edit-markdown.js'),
    metafile: true,
    absWorkingDir: buildDir,
    nodePaths: [path.join(buildDir, 'node_modules')],
    alias: {
        vue: path.join(__dirname, 'src', 'shim-vue.js'),
        katex: path.join(__dirname, 'src', 'shim-katex.js')
    },
    loader: {
        '.css': 'css'
    },
    legalComments: 'none',
    logLevel: 'silent'
});

const jsFile = path.join(outDir, 'edit-markdown.js');
const cssFile = path.join(outDir, 'edit-markdown.css');

// esbuild writes edit-markdown.css next to the js when css is imported
if (!fs.existsSync(cssFile)) {
    fail('edit-markdown.css was not written. index.css import missing?');
}

// ========================================================================
// Checks: no vue, katex, codemirror in the bundle; no remote access
// ========================================================================

const inputs = Object.keys(result.metafile.inputs);
const bad = inputs.filter((input) => {
    const normalized = input.split('\\').join('/');
    if (/node_modules\/(vue|@vue|katex|codemirror|@codemirror|@lezer)\//.test(normalized)) {
        return true;
    }
    return /node_modules\/(vue|katex|codemirror)\//.test(normalized);
});
if (bad.length) {
    fail('bundle must not contain vue, katex, or codemirror. Found:\n  ' + bad.slice(0, 10).join('\n  '));
}

const js = fs.readFileSync(jsFile, 'utf8');
const css = fs.readFileSync(cssFile, 'utf8');

const remotePatterns = [
    /@import\s+(?:url\()?['"]?https?:\/\//,
    /url\(\s*['"]?https?:\/\//
];
for (const pattern of remotePatterns) {
    if (pattern.test(css)) {
        fail('CSS contains a remote @import or url(). Air-gapped installs must not fetch remote resources.');
    }
    if (pattern.test(js)) {
        fail('bundle JS contains a remote url().');
    }
}
if (/fetch\(\s*['"]https?:\/\/(?!localhost)/.test(js) || /new\s+WebSocket\(\s*['"]wss?:\/\//.test(js)) {
    fail('bundle contains a fetch or WebSocket to a fixed outside host.');
}
if (/fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.|unpkg|jsdelivr/i.test(js + css)) {
    fail('bundle references a CDN or remote font host.');
}

// ========================================================================
// Licenses of every bundled package
// ========================================================================

const licenseDir = path.join(outDir, 'licenses');
fs.mkdirSync(licenseDir, { recursive: true });
for (const stale of fs.readdirSync(licenseDir)) {
    fs.unlinkSync(path.join(licenseDir, stale));
}

const packageNames = new Set();
for (const input of inputs) {
    const normalized = input.split('\\').join('/');
    const m = normalized.match(/node_modules\/((?:@[^/]+\/)?[^/]+)\//);
    if (m) {
        packageNames.add(m[1]);
    }
}

const licenseFiles = [];
for (const name of Array.from(packageNames).sort()) {
    const pkgDir = path.join(buildDir, 'node_modules', ...name.split('/'));
    if (!fs.existsSync(pkgDir)) {
        continue;
    }
    const candidates = fs.readdirSync(pkgDir).filter((f) => /^licen[cs]e/i.test(f));
    const pkgVersion = (() => {
        try {
            return JSON.parse(fs.readFileSync(path.join(pkgDir, 'package.json'), 'utf8')).version;
        } catch (e) {
            return '';
        }
    })();
    if (candidates.length) {
        const target = `${name.replace('/', '--')}-${pkgVersion}-${candidates[0]}`;
        fs.copyFileSync(path.join(pkgDir, candidates[0]), path.join(licenseDir, target));
        licenseFiles.push(target);
    } else {
        console.warn(`warning: no license file found for ${name}`);
    }
}

// VERSION file with the pins and the resulting bundle stats
const stats = {
    crepe: versions.packages['@milkdown/crepe'],
    esbuild: versions.packages.esbuild,
    vue: `framework ${versions.framework.vue} (not bundled)`,
    katex: `framework ${versions.framework.katex} (not bundled)`,
    builtAt: new Date().toISOString(),
    packages: Object.fromEntries(Array.from(packageNames).sort().map((name) => {
        try {
            return [name, JSON.parse(fs.readFileSync(path.join(buildDir, 'node_modules', ...name.split('/'), 'package.json'), 'utf8')).version];
        } catch (e) {
            return [name, '?'];
        }
    }))
};
fs.writeFileSync(path.join(outDir, 'VERSION'), JSON.stringify(stats, null, 2) + '\n');

const kb = (n) => (n / 1024).toFixed(1) + ' kB';
console.log(`built edit-markdown.js  ${kb(fs.statSync(jsFile).size)}`);
console.log(`built edit-markdown.css ${kb(fs.statSync(cssFile).size)}`);
console.log(`licenses: ${licenseFiles.length} files, ${packageNames.size} packages`);
console.log(`output:   ${outDir}`);

// EOF plugins/edit-markdown/bin/build-assets.js
