/**
 * Значення в полі блока (чисті функції, без DOM). Це одне з:
 *   число чи слово      — 50, 'випадково', 'червоний'
 *   { kind: 'var', name }
 *   { kind: 'op', op, left, right }   — op з OPERATORS
 *   { kind: 'random', from, to }      — випадково(від, до)
 *   { kind: 'angle' } — поточний кут
 * У полі умови — { kind: 'compare', op, left, right }, { kind: 'edge' },
 * { kind: 'not', condition } або порожнє гніздо { kind: 'empty' }.
 * Вкладені значення адресує шлях із ключів: ['left', 'to'].
 */
import { getOperatorPrecedence } from '../../../js/modules/parserExpressions.js';

export const OPERATORS = Object.freeze({
    '+': 'додати',
    '-': 'відняти',
    '*': 'помножити',
    '/': 'поділити',
});

export const COMPARISONS = Object.freeze({
    '=': 'дорівнює',
    '!=': 'не дорівнює',
    '<': 'менше',
    '>': 'більше',
    '<=': 'менше або дорівнює',
    '>=': 'більше або дорівнює',
});

/** Глибші вирази дитині вже не прочитати, тому редактор їх не пропонує. */
export const MAX_VALUE_DEPTH = 5;

const CHILD_KEYS = {
    var: [], angle: [], op: ['left', 'right'], random: ['from', 'to'],
    compare: ['left', 'right'], edge: [], not: ['condition'], empty: [],
};

export const hasEmptyCondition = (value) => value?.kind === 'empty'
    || (value?.kind === 'not' && hasEmptyCondition(value.condition));

export const isExpression = (value) => typeof value === 'object' && value !== null;

const childKeys = (value) => (isExpression(value) ? CHILD_KEYS[value.kind] : []);

const inBrackets = (parts) => [{ text: '(' }, ...parts, { text: ')' }];

/** Дужки потрібні там, де без них парсер згрупував би дії інакше. */
function operand(value, path, minPrecedence, isRight) {
    const parts = valueParts(value, path);
    const regrouped = value.kind === 'op' && getOperatorPrecedence(value.op) < minPrecedence;
    // «5 - -3» парсер розуміє, але «5 - (-3)» легше прочитати.
    const negative = isRight && typeof value === 'number' && value < 0;
    return regrouped || negative ? inBrackets(parts) : parts;
}

/**
 * Фрагменти тексту значення: [{ text, path? }]. Фрагмент зі шляхом — це число,
 * змінна, знак дії чи слово «випадково», тобто те, що можна вибрати й змінити.
 */
export function valueParts(value, path = []) {
    if (!isExpression(value)) return [{ text: String(value), path }];
    if (value.kind === 'var') return [{ text: value.name, path }];
    if (value.kind === 'random') {
        return [
            { text: 'випадково', path }, { text: '(' },
            ...valueParts(value.from, [...path, 'from']), { text: ', ' },
            ...valueParts(value.to, [...path, 'to']), { text: ')' },
        ];
    }
    if (value.kind === 'edge') return [{ text: 'край', path }];
    if (value.kind === 'angle') return [{ text: 'кут', path }];
    if (value.kind === 'empty') return [{ text: '…', path }];
    if (value.kind === 'not') {
        return [{ text: 'не', path }, { text: ' ' }, ...valueParts(value.condition, [...path, 'condition'])];
    }
    if (value.kind === 'compare') {
        return [
            ...valueParts(value.left, [...path, 'left']),
            { text: ' ' }, { text: value.op, path }, { text: ' ' },
            ...valueParts(value.right, [...path, 'right']),
        ];
    }
    const precedence = getOperatorPrecedence(value.op);
    return [
        ...operand(value.left, [...path, 'left'], precedence, false),
        { text: ' ' }, { text: value.op, path }, { text: ' ' },
        // Однакові за силою дії виконуються зліва направо, тож праворуч дужки потрібні й для них.
        ...operand(value.right, [...path, 'right'], precedence + 1, true),
    ];
}

export const valueToCode = (value) => valueParts(value).map((part) => part.text).join('');

export const valueAt = (value, path) => path.reduce((node, key) => node[key], value);

/** Копія значення, у якій за шляхом стоїть replacement. */
export function replaceAt(value, path, replacement) {
    if (path.length === 0) return replacement;
    const [key, ...rest] = path;
    return { ...value, [key]: replaceAt(value[key], rest, replacement) };
}

export function valueDepth(value) {
    return 1 + Math.max(0, ...childKeys(value).map((key) => valueDepth(value[key])));
}

/** Чи є у значенні змінна з такою назвою. */
export const mentionsName = (value, name) => isExpression(value)
    && (value.name === name || childKeys(value).some((key) => mentionsName(value[key], name)));

export function renameInValue(value, from, to) {
    if (!isExpression(value)) return value;
    if (value.kind === 'var') return value.name === from ? { ...value, name: to } : value;
    const copy = { ...value };
    for (const key of childKeys(value)) copy[key] = renameInValue(value[key], from, to);
    return copy;
}
