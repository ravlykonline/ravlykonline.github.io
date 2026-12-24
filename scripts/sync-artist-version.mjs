// Versions every asset URL of the «Равлик Художник» game (artist/) with the
// release token.
//
// Cloudflare Pages serves static files with `Cache-Control: max-age=14400` and
// ignores overrides from `_headers`. artist/ is a tree of ES modules that import
// each other by plain relative paths, so after a deploy a returning browser
// could combine fresh index.html with up to four-hour-old CSS and modules and
// break. Two things fix that:
//   1. stylesheet and entry-script URLs in artist/index.html carry `?v=<token>`;
//   2. a generated import map remaps every module under artist/js/ to
//      `<module>?v=<token>`, so relative imports between modules get new URLs
//      too, without touching the module sources.
// Browsers without import maps still work; they just keep the old caching.
//
// The block editor (blocks/) is versioned the same way. It also runs the root
// interpreter, so its import map covers js/modules/ too.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const ARTIST_INDEX = 'artist/index.html';
export const BLOCKS_INDEX = 'blocks/index.html';

const importMapMarkers = (indexPath) => {
    const name = indexPath.split('/')[0];
    return [`<!-- BEGIN generated:${name}-importmap -->`, `<!-- END generated:${name}-importmap -->`];
};

export function listArtistModules(projectRoot) {
    return listModules(path.join(projectRoot, 'artist', 'js'), './js/');
}

/** blocks/js/** as the page requests them, then the root js/modules/ they import. */
export function listBlocksModules(projectRoot) {
    return [
        ...listModules(path.join(projectRoot, 'blocks', 'js'), './js/'),
        ...listModules(path.join(projectRoot, 'js', 'modules'), '/js/modules/'),
    ];
}

function listModules(jsRoot, prefix) {
    const modules = [];
    const walk = (dir) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
            const absolute = path.join(dir, entry.name);
            if (entry.isDirectory()) walk(absolute);
            else if (entry.name.endsWith('.js')) {
                modules.push(`${prefix}${path.relative(jsRoot, absolute).split(path.sep).join('/')}`);
            }
        }
    };
    walk(jsRoot);
    return modules;
}

export function buildArtistImportMap(modules, version, indexPath = ARTIST_INDEX) {
    const [begin, end] = importMapMarkers(indexPath);
    const imports = Object.fromEntries(modules.map((specifier) => [specifier, `${specifier}?v=${version}`]));
    const importMapText = `\n${JSON.stringify({ imports }, null, 2)}\n`;
    const csp = buildArtistCsp(importMapText);
    return `${begin}\n<meta http-equiv="Content-Security-Policy" content="${csp}">\n<script type="importmap">${importMapText}</script>\n${end}`;
}

// The inline import map changes with every release token, so CSP `script-src 'self'`
// would block it. The generated block therefore carries the page's CSP too, with the
// sha256 of the exact import-map text (the characters between <script> and </script>).
export function buildArtistCsp(importMapText) {
    const hash = crypto.createHash('sha256').update(importMapText, 'utf8').digest('base64');
    return [
        "default-src 'self'",
        `script-src 'self' 'sha256-${hash}'`,
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data:",
        "font-src 'self'",
        "connect-src 'self'",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
    ].join('; ');
}

export function versionArtistIndex(html, modules, version, indexPath = ARTIST_INDEX) {
    const [beginMarker, endMarker] = importMapMarkers(indexPath);
    let updated = html
        .replace(/href="css\/([a-z0-9-]+\.css)(?:\?v=[^"]*)?"/gi, `href="css/$1?v=${version}"`)
        .replace(/src="js\/main\.js(?:\?v=[^"]*)?"/, `src="js/main.js?v=${version}"`);

    const block = buildArtistImportMap(modules, version, indexPath);
    const begin = updated.indexOf(beginMarker);
    const end = updated.indexOf(endMarker);
    if (begin !== -1 && end > begin) {
        updated = updated.slice(0, begin) + block + updated.slice(end + endMarker.length);
    } else {
        // The import map must come before the first module script.
        const firstStylesheet = updated.indexOf('<link rel="stylesheet"');
        if (firstStylesheet === -1) throw new Error(`Could not place the import map in ${indexPath}`);
        updated = `${updated.slice(0, firstStylesheet)}${block}\n${updated.slice(firstStylesheet)}`;
    }

    if (!updated.includes(`src="js/main.js?v=${version}"`)) {
        throw new Error(`Could not version js/main.js in ${indexPath}`);
    }
    return updated;
}

export function syncArtistEntryPoint({ projectRoot, version }) {
    syncEntryPoint(projectRoot, ARTIST_INDEX, listArtistModules(projectRoot), version);
}

export function syncBlocksEntryPoint({ projectRoot, version }) {
    syncEntryPoint(projectRoot, BLOCKS_INDEX, listBlocksModules(projectRoot), version);
}

function syncEntryPoint(projectRoot, indexPath, modules, version) {
    const absolutePath = path.join(projectRoot, indexPath);
    const original = fs.readFileSync(absolutePath, 'utf8');
    const updated = versionArtistIndex(original, modules, version, indexPath);
    if (updated !== original) {
        fs.writeFileSync(absolutePath, updated, 'utf8');
        console.log(`Updated ${indexPath}`);
    } else {
        console.log(`No changes needed in ${indexPath}`);
    }
}
