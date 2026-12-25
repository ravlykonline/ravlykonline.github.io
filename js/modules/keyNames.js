// Names of keyboard keys: what a child may write and what the browser reports.

const KEY_ALIASES = {
    'вгору': 'arrowup',
    'вверх': 'arrowup',
    'вниз': 'arrowdown',
    'ліво': 'arrowleft',
    'вліво': 'arrowleft',
    'ліворуч': 'arrowleft',
    'право': 'arrowright',
    'вправо': 'arrowright',
    'праворуч': 'arrowright',
    'пробіл': ' ',
    'пробел': ' ',
    'ентер': 'enter',
    space: ' ',
    spacebar: ' ',
    up: 'arrowup',
    down: 'arrowdown',
    left: 'arrowleft',
    right: 'arrowright',
    esc: 'escape',
    ctrl: 'control',
};

const NAMED_KEYS = new Set([
    'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'enter', 'escape', 'tab', 'shift', 'control', 'alt', 'meta',
    'backspace', 'delete', 'insert', 'home', 'end', 'pageup', 'pagedown', 'capslock',
]);

// Ukrainian letters on the physical keys, named the way KeyboardEvent.code names them.
const UKRAINIAN_LETTER_BY_CODE = {
    KeyQ: 'й', KeyW: 'ц', KeyE: 'у', KeyR: 'к', KeyT: 'е', KeyY: 'н', KeyU: 'г', KeyI: 'ш', KeyO: 'щ', KeyP: 'з',
    BracketLeft: 'х', BracketRight: 'ї', KeyA: 'ф', KeyS: 'і', KeyD: 'в', KeyF: 'а', KeyG: 'п', KeyH: 'р',
    KeyJ: 'о', KeyK: 'л', KeyL: 'д', Semicolon: 'ж', Quote: 'є', KeyZ: 'я', KeyX: 'ч', KeyC: 'с', KeyV: 'м',
    KeyB: 'и', KeyN: 'т', KeyM: 'ь', Comma: 'б', Period: 'ю',
};

export function normalizeConditionKey(rawKey) {
    const raw = String(rawKey || '').toLowerCase();
    if (raw === ' ') return ' ';
    // "стрілка вгору" and "arrow up" mean the same as "вгору" and "up".
    const value = raw.trim().replace(/^(?:стрілка|arrow)\s+/u, '');
    return Object.hasOwn(KEY_ALIASES, value) ? KEY_ALIASES[value] : value;
}

export function isKnownKeyName(rawKey) {
    const key = normalizeConditionKey(rawKey);
    return [...key].length === 1 || NAMED_KEYS.has(key) || /^f(?:[1-9]|1[0-2])$/.test(key);
}

// All names one pressed key answers to. `"w"` must work while the Ukrainian layout
// is on, so the letter of the other alphabet is taken from the physical key.
export function getPressedKeyNames(event) {
    const key = event.key.toLowerCase();
    const code = String(event.code || '');
    const names = [key];
    const latin = /^Key([A-Z])$/.exec(code);
    if (latin && !/^[a-z]$/.test(key)) names.push(latin[1].toLowerCase());
    if (Object.hasOwn(UKRAINIAN_LETTER_BY_CODE, code) && !/^\p{Script=Cyrillic}$/u.test(key)) {
        names.push(UKRAINIAN_LETTER_BY_CODE[code]);
    }
    const digit = /^Digit(\d)$/.exec(code);
    if (digit && !/^\d$/.test(key)) names.push(digit[1]);
    return names;
}
