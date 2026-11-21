import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Гра «Равлик-мандрівник» працює офлайн: усе, що потрібно в рантаймі, має бути в STATIC_ASSETS,
// а кожен запис озвучки — мати текст із наголосами для повторного синтезу.

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const game = path.join(root, 'game');
const sw = fs.readFileSync(path.join(game, 'sw.js'), 'utf8');
const listed = [...sw.matchAll(/^\s+'(\.\/[^']*)',?$/gm)].map((match) => match[1]);

function walk(dir) {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const full = path.join(dir, entry.name);
        return entry.isDirectory() ? walk(full) : [full];
    });
}

const toAsset = (file) => `./${path.relative(game, file).split(path.sep).join('/')}`;

let failures = 0;
function check(name, fn) {
    try {
        fn();
        console.log(`ok - ${name}`);
    } catch (error) {
        failures += 1;
        console.error(`not ok - ${name}\n  ${error.message}`);
    }
}

check('game SW lists only files that exist', () => {
    const missing = listed.filter((asset) => asset !== './' && !fs.existsSync(path.join(game, asset)));
    assert.deepEqual(missing, []);
});

check('game SW caches every runtime module and task bank', () => {
    const runtime = walk(path.join(game, 'js'))
        .filter((file) => /\.(js|json)$/.test(file))
        .map(toAsset);
    assert.deepEqual(runtime.filter((asset) => !listed.includes(asset)), []);
});

check('game SW caches every voice recording', () => {
    const voices = walk(path.join(game, 'assets/voice')).filter((file) => file.endsWith('.mp3')).map(toAsset);
    assert.deepEqual(voices.filter((asset) => !listed.includes(asset)), []);
});

check('every game voice recording has a stressed transcript and vice versa', () => {
    const pronunciation = JSON.parse(fs.readFileSync(path.join(game, 'assets/voice/pronunciation.json'), 'utf8'));
    const recordings = fs.readdirSync(path.join(game, 'assets/voice'))
        .filter((name) => name.endsWith('.mp3'))
        .map((name) => name.slice(0, -4));
    assert.deepEqual(recordings.filter((key) => !(key in pronunciation)), [], 'recordings without transcript');
    assert.deepEqual(Object.keys(pronunciation).filter((key) => !recordings.includes(key)), [], 'transcripts without recording');
});

check('every voiced question in the task banks matches its transcript', () => {
    const pronunciation = JSON.parse(fs.readFileSync(path.join(game, 'assets/voice/pronunciation.json'), 'utf8'));
    const categories = path.join(game, 'js/tasks/task-data/categories');
    const mismatched = [];
    for (const name of fs.readdirSync(categories)) {
        const bank = JSON.parse(fs.readFileSync(path.join(categories, name), 'utf8'));
        for (const task of bank.tasks) {
            const question = task.variant?.question;
            if (!question) continue;
            const spoken = pronunciation[task.id]?.replace(/́/g, '');
            if (spoken !== question) mismatched.push(`${task.id}: "${question}" vs "${spoken}"`);
        }
    }
    assert.deepEqual(mismatched, []);
});

if (failures > 0) {
    process.exitCode = 1;
}
