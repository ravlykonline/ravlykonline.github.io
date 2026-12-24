import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PAGES_PUBLICATION_MANIFEST } from './build-pages-artifact.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const defaultProjectRoot = path.resolve(__dirname, '..');
// Projects whose files carry the release token (scripts/sync-artist-version.mjs).
const VERSIONED_PROJECTS = ['artist', 'blocks'];
const START_MARKER = '// BEGIN GENERATED PRECACHE MANIFEST';
const END_MARKER = '// END GENERATED PRECACHE MANIFEST';

function toPosixPath(relativePath) {
    return relativePath.split(path.sep).join('/');
}

function listFilesRecursively(projectRoot, relativeDirectory) {
    const absoluteDirectory = path.join(projectRoot, relativeDirectory);
    if (!fs.existsSync(absoluteDirectory)) {
        throw new Error(`Missing published directory: ${relativeDirectory}`);
    }

    return fs.readdirSync(absoluteDirectory, { withFileTypes: true })
        .flatMap((entry) => {
            const relativePath = path.join(relativeDirectory, entry.name);
            return entry.isDirectory()
                ? listFilesRecursively(projectRoot, relativePath)
                : [toPosixPath(relativePath)];
        });
}

export function listRootPublicationFiles({ projectRoot = defaultProjectRoot } = {}) {
    const rootManifest = PAGES_PUBLICATION_MANIFEST.root;
    const publishedPaths = [
        ...rootManifest.files,
        ...rootManifest.directories.flatMap((directory) =>
            listFilesRecursively(projectRoot, directory)
        ),
    ].map(toPosixPath);

    const excludedPaths = new Set((rootManifest.excludes || []).map(toPosixPath));
    return [...new Set(publishedPaths)]
        .filter((relativePath) => !excludedPaths.has(relativePath))
        .sort();
}

function collectVersionedHtmlAssets(projectRoot, publicationFiles, precacheExtensions) {
    const publicationSet = new Set(publicationFiles);
    const versionedUrls = new Set();

    publicationFiles
        .filter((relativePath) => path.posix.extname(relativePath) === '.html')
        .forEach((relativePath) => {
            const html = fs.readFileSync(path.join(projectRoot, relativePath), 'utf8');
            for (const match of html.matchAll(/(?:href|src)="([^"#?]+\?[^"#]+)"/g)) {
                const reference = match[1];
                if (/^(?:[a-z]+:|\/\/)/i.test(reference)) continue;

                const [referencePath] = reference.split('?');
                const resolvedPath = toPosixPath(path.posix.normalize(
                    path.posix.join(path.posix.dirname(relativePath), referencePath)
                )).replace(/^\.\//, '').replace(/^\//, '');
                const extension = path.posix.extname(resolvedPath).toLowerCase();

                if (publicationSet.has(resolvedPath) && precacheExtensions.has(extension)) {
                    const query = reference.slice(referencePath.length);
                    versionedUrls.add(`/${resolvedPath}${query}`);
                }
            }
        });

    return [...versionedUrls].sort();
}

// «Художник» and the block editor are served by this worker too. Their files are optional, so a problem
// there never blocks the root site from installing. index.html is cached as the
// directory URL, and CSS and modules carry the same ?v= the page requests them with.
function listProjectUrls(projectRoot, directory) {
    const indexPath = path.join(projectRoot, directory, 'index.html');
    if (!fs.existsSync(indexPath)) return [];

    const html = fs.readFileSync(indexPath, 'utf8');
    const version = html.match(/src="js\/main\.js\?v=([^"]+)"/)?.[1];
    if (!version) throw new Error(`${directory}/index.html has no versioned js/main.js entry point.`);

    const assets = PAGES_PUBLICATION_MANIFEST[directory].directories
        .flatMap((name) => listFilesRecursively(projectRoot, path.join(directory, name)))
        .filter((relativePath) => /\.(?:css|js)$/i.test(relativePath))
        .sort()
        .map((relativePath) => `/${relativePath}?v=${version}`);

    // Root modules that the page's import map requests with ?v=.
    const rootModules = [...html.matchAll(/"(\/js\/modules\/[^"]+\?v=[^"]+)"/g)].map((match) => match[1]);

    // The page loads the registration script by its unversioned URL.
    return [`/${directory}/`, '/js/registerServiceWorker.js', ...assets, ...rootModules];
}

export function buildPrecacheManifest({ projectRoot = defaultProjectRoot } = {}) {
    const rootManifest = PAGES_PUBLICATION_MANIFEST.root;
    const config = rootManifest.precache;
    if (!config) {
        throw new Error('PAGES_PUBLICATION_MANIFEST.root.precache is required.');
    }

    const publicationFiles = listRootPublicationFiles({ projectRoot });
    const precacheExtensions = new Set(config.extensions);
    const excludedPaths = new Set(config.excludes || []);
    const staticUrls = publicationFiles
        .filter((relativePath) => !excludedPaths.has(relativePath))
        .filter((relativePath) => precacheExtensions.has(path.posix.extname(relativePath).toLowerCase()))
        .map((relativePath) => `/${relativePath}`);
    const versionedUrls = collectVersionedHtmlAssets(
        projectRoot,
        publicationFiles,
        precacheExtensions
    );
    const versionedPaths = new Set(versionedUrls.map((url) => url.split('?')[0]));
    const unversionedUrls = staticUrls.filter((url) => !versionedPaths.has(url));

    const urls = [...new Set([
        ...(config.routeAliases || []),
        ...unversionedUrls,
        ...versionedUrls,
    ])];
    const projectUrls = [...new Set(
        VERSIONED_PROJECTS.flatMap((directory) => listProjectUrls(projectRoot, directory))
    )];
    const routeAliases = new Set(config.routeAliases || []);
    const criticalExtensions = new Set(config.criticalExtensions || []);
    const criticalUrls = urls.filter((url) => {
        if (routeAliases.has(url)) return true;
        return criticalExtensions.has(path.posix.extname(url.split('?')[0]).toLowerCase());
    });
    const criticalUrlSet = new Set(criticalUrls);

    return {
        extensions: [...precacheExtensions],
        urls: [...urls, ...projectUrls],
        criticalUrls,
        optionalUrls: [...urls.filter((url) => !criticalUrlSet.has(url)), ...projectUrls],
    };
}

function renderGeneratedBlock(manifest) {
    const extensions = manifest.extensions.map((extension) => `    '${extension}',`).join('\n');
    const criticalUrls = manifest.criticalUrls.map((url) => `    '${url}',`).join('\n');
    const optionalUrls = manifest.optionalUrls.map((url) => `    '${url}',`).join('\n');

    return [
        START_MARKER,
        '// Generated by scripts/sync-precache-manifest.mjs from',
        '// PAGES_PUBLICATION_MANIFEST.root. Do not edit this block manually.',
        'const CACHEABLE_EXTENSIONS = new Set([',
        extensions,
        ']);',
        '',
        'const CRITICAL_PRECACHE_URLS = [',
        criticalUrls,
        '];',
        '',
        'const OPTIONAL_PRECACHE_URLS = [',
        optionalUrls,
        '];',
        END_MARKER,
    ].join('\n');
}

export function syncPrecacheManifest({
    projectRoot = defaultProjectRoot,
    checkOnly = false,
} = {}) {
    const swPath = path.join(projectRoot, 'sw.js');
    const original = fs.readFileSync(swPath, 'utf8');
    const startIndex = original.indexOf(START_MARKER);
    const endIndex = original.indexOf(END_MARKER);

    if (startIndex === -1 || endIndex <= startIndex) {
        throw new Error('sw.js is missing generated precache manifest markers.');
    }

    const generatedBlock = renderGeneratedBlock(buildPrecacheManifest({ projectRoot }));
    const updated = original.slice(0, startIndex) + generatedBlock
        + original.slice(endIndex + END_MARKER.length);

    if (updated === original) {
        console.log('Precache manifest is synchronized.');
        return false;
    }

    if (checkOnly) {
        throw new Error('sw.js precache manifest is stale. Run npm run precache:sync.');
    }

    fs.writeFileSync(swPath, updated, 'utf8');
    console.log('Updated sw.js precache manifest.');
    return true;
}

const isCliRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isCliRun) {
    syncPrecacheManifest({ checkOnly: process.argv.includes('--check') });
}
