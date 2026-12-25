// Pure helpers that guess what a child meant to type. No DOM and no imports:
// constants.js, the parser and the runtime can all use them safely.

const LATIN_LOOKALIKES = 'aceiopxyABCEHIKMOPTXY';
const CYRILLIC_LOOKALIKES = 'асеіорхуАВСЕНІКМОРТХУ';

const COMMAND_SYNONYMS = new Map(Object.entries({
    'направо': 'праворуч', 'вправо': 'праворуч',
    'наліво': 'ліворуч', 'налево': 'ліворуч', 'вліво': 'ліворуч', 'влево': 'ліворуч',
    'вперёд': 'вперед', 'прямо': 'вперед', 'іти': 'вперед', 'йти': 'вперед', 'крок': 'вперед',
    'цвет': 'колір', 'если': 'якщо', 'иначе': 'інакше', 'пока': 'поки', 'играть': 'грати',
    'создать': 'створити', 'повторить': 'повторити', 'поднять': 'підняти', 'опустить': 'опустити',
    'очистить': 'очистити', 'толщина': 'товщина', 'спрятать': 'сховати', 'показать': 'показати',
    'домой': 'додому', 'ждать': 'чекати', 'жди': 'чекати', 'стой': 'стоп',
}));

const COLOR_SYNONYMS = new Map(Object.entries({
    'красный': 'червоний', 'жёлтый': 'жовтий', 'желтый': 'жовтий', 'розовый': 'рожевий',
    'голубой': 'блакитний', 'зелёный': 'зелений', 'чёрный': 'чорний', 'белый': 'білий',
}));

function swapLookalikes(word, from, to) {
    let firstLetter = null;
    const fixed = [...word].map((letter) => {
        const position = from.indexOf(letter);
        if (position === -1) return letter;
        firstLetter ??= letter;
        return to[position];
    }).join('');
    return { fixed, letter: firstLetter };
}

// "впeред" with a Latin "e" looks right but is another word for the computer.
export function findWrongAlphabet(word, isKnownWord) {
    for (const [from, to, isLatin] of [
        [LATIN_LOOKALIKES, CYRILLIC_LOOKALIKES, true],
        [CYRILLIC_LOOKALIKES, LATIN_LOOKALIKES, false],
    ]) {
        const { fixed, letter } = swapLookalikes(word, from, to);
        if (letter && isKnownWord(fixed.toLowerCase())) return { fixed: fixed.toLowerCase(), letter, isLatin };
    }
    return null;
}

// Edit distance where a swap of two neighbouring letters is one mistake.
function editDistance(a, b) {
    let beforePrevious = [];
    let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
        const current = [i];
        for (let j = 1; j <= b.length; j++) {
            const cost = a[i - 1] === b[j - 1] ? 0 : 1;
            current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
            if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
                current[j] = Math.min(current[j], beforePrevious[j - 2] + 1);
            }
        }
        beforePrevious = previous;
        previous = current;
    }
    return previous[b.length];
}

function closestWord(word, candidates) {
    // Short words are too easy to confuse, so a wrong guess would only mislead.
    if (word.length < 4 || word.length > 30) return null;
    let best = null;
    let bestDistance = (word.length < 6 ? 1 : 2) + 1;
    for (const candidate of candidates) {
        if (Math.abs(candidate.length - word.length) >= bestDistance) continue;
        const distance = editDistance(word, candidate);
        if (distance < bestDistance) {
            best = candidate;
            bestDistance = distance;
        }
    }
    return best;
}

export function suggestCommand(word, candidates) {
    const lower = String(word || '').toLowerCase();
    return COMMAND_SYNONYMS.get(lower) || closestWord(lower, candidates);
}

export function suggestColor(word, colorNames) {
    const lower = String(word || '').toLowerCase();
    return COLOR_SYNONYMS.get(lower) || closestWord(lower, colorNames);
}

export function stripQuotes(text) {
    return String(text || '').replace(/^["'`“”„«»‘’]+|["'`“”„«»‘’]+$/gu, '');
}
