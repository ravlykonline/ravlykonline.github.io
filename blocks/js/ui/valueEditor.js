/** Вкладені гнізда належать полю команди. Шлях завжди читаємо з актуального
 * дерева, бо введення числа в сусіднє поле не перебудовує весь блок. */
import { normalizeFieldValue } from '../core/blockTree.js';
import { RANDOM, VALUE_FIELD } from '../data/blocks.js';
import {
    COMPARISONS, MAX_VALUE_DEPTH, OPERATORS, replaceAt, valueAt, valueDepth,
} from '../core/values.js';
import { checkVariableName } from '../core/variables.js';
import { make, openDialog, placeAt } from './dialog.js';
import { openListPopover } from './popover.js';

const slots = new WeakMap();
const signs = { '*': '×', '/': '÷', '-': '−', '>=': '≥', '<=': '≤', '!=': '≠' };
const symbol = (op) => signs[op] ?? op;
const logical = (kind) => ['compare', 'edge', 'not', 'empty'].includes(kind);
const category = (kind) => {
    if (kind === 'var') return 'data';
    if (kind === 'angle' || kind === 'edge') return 'sensors';
    return 'operators';
};

export function slotAt(target, spec) {
    const el = target?.closest('[data-socket]');
    const slot = slots.get(el);
    return slot?.accepts(spec) ? el : null;
}

export function insertValue(el, spec) {
    // Закінчуємо введення до заміни вузла, інакше blur відновить старе число.
    if (document.activeElement?.tagName === 'INPUT') document.activeElement.blur();
    slots.get(el)?.insert(spec);
}

const arithmetic = Object.keys(OPERATORS).map((op) => ({ kind: 'op', op }));
const comparisons = Object.keys(COMPARISONS).map((op) => ({ kind: 'compare', op }));
export const paletteValues = {
    operators: [...arithmetic, { kind: 'random' }, ...comparisons, { kind: 'not' }],
    sensors: [{ kind: 'edge' }, { kind: 'angle' }],
};

function chip(kind) {
    const shape = logical(kind) ? 'logic' : 'number';
    return `expr expr-${shape} cat-${category(kind)}`;
}

export function valueLabel({ kind, op, name }) {
    if (op) return `${symbol(op)} ${(kind === 'op' ? OPERATORS : COMPARISONS)[op]}`;
    return name ?? { angle: 'кут', edge: 'край', not: 'не', random: 'випадково', empty: 'Додай умову' }[kind];
}

export function valueSample(spec) {
    const { kind, op } = spec;
    const button = make('button', chip(kind));
    button.type = 'button';
    button.setAttribute('aria-label', 'Вставити ' + valueLabel(spec));
    const hole = (text) => make('span', 'expr-hole', text);
    if (op) button.append(hole('…'), symbol(op), hole('…'));
    else if (kind === 'random') button.append('випадково', hole('…'), 'до', hole('…'));
    else if (kind === 'not') button.append('не', make('span', 'expr-empty', '…'));
    else button.append(valueLabel(spec));
    return button;
}

export function variableLabel(name, known) {
    return known.has(name) ? name : name + ' (може не мати значення)';
}

export function buildValue(block, key, field, context, buildNumber) {
    let names;
    const variables = () => (names ??= new Set(context.variablesFor(block.id)));
    const known = () => context.knownFor(block.id);
    const change = (path, value, refocus = true) => {
        const replacement = !path.length && typeof value === 'number' ? normalizeFieldValue(field, value) : value;
        const next = replaceAt(block[key], path, replacement);
        context.onChange(block.id, key, next, { refocus, path: path.join('.') });
    };

    function render(path) {
        const read = () => valueAt(block[key], path);
        const node = read();
        const { kind, op } = node;
        const condition = logical(kind);
        const limits = path.length ? VALUE_FIELD : field;
        const child = (part) => render([...path, part]);
        const accepts = (spec) => {
            if (logical(spec.kind) !== condition) return false;
            if (spec.kind === 'var' && !variables().has(spec.name)) return false;
            if (spec.kind === 'random' && field.integer) return false;
            const depth = spec.kind === 'not' || spec.kind === 'op' ? valueDepth(read()) + 1
                : spec.kind === 'compare' || spec.kind === 'random' ? 2 : 1;
            return path.length + depth <= MAX_VALUE_DEPTH;
        };

        const insert = (spec) => {
            if (!context.canEdit() || !accepts(spec)) return;
            const current = read();
            if (spec.kind === 'compare') {
                const left = known().at(-1);
                const base = current.kind === 'compare' ? current
                    : { left: left ? { kind: 'var', name: left } : VALUE_FIELD.default, right: 100 };
                change(path, { ...base, ...spec });
            } else if (spec.kind === 'not') {
                change(path, { ...spec, condition: current });
            } else if (spec.kind === 'op') {
                change(path, { ...spec, left: current === RANDOM ? limits.default : current, right: VALUE_FIELD.default });
            } else if (spec.kind === 'random') {
                const [from, to] = limits.range;
                change(path, { ...spec, from, to });
            } else change(path, spec);
        };

        function menu(anchor, filter) {
            if (!context.canEdit()) return;
            const items = [];
            const add = (label, onSelect, selected = false) => items.push({ label, onSelect, selected });
            const offer = (spec, label = valueLabel(spec)) => {
                if (!accepts(spec)) return;
                const same = spec.kind === kind && spec.name === node.name && spec.op === op;
                add(label, () => insert(spec), same && kind !== 'op');
            };
            if (condition) {
                if (kind === 'not') add('Прибрати «не»', () => change(path, read().condition));
                offer({ kind: 'edge' });
                comparisons.forEach((spec) => offer(spec));
                if (kind !== 'not') offer({ kind: 'not' }, 'не (заперечити)');
            } else {
                if (!filter && kind) add('Число', () => change(path, limits.default));
                if (!filter || filter === 'var') {
                    const guaranteed = new Set(known());
                    for (const name of variables()) offer({ kind: 'var', name }, variableLabel(name, guaranteed));
                }
                if (kind === 'op') {
                    for (const spec of arithmetic) add(valueLabel(spec), () => change(path, { ...read(), ...spec }), spec.op === op);
                    add('Залишити ліве значення', () => change(path, read().left));
                    add('Залишити праве значення', () => change(path, read().right));
                }
                if (!filter || filter === 'op') {
                    for (const spec of arithmetic) offer(spec, kind === 'op' ? 'Ще дія ' + symbol(spec.op) : valueLabel(spec));
                }
                if (!filter) {
                    offer({ kind: 'angle' });
                    if (kind !== 'random') offer({ kind: 'random' }, 'Випадково від… до…');
                }
            }
            if (!items.length) {
                context.notice(filter === 'var' ? 'Вище ще немає змінних. Додай блок «створити».' : 'Вираз уже надто глибокий.');
                return;
            }
            openListPopover({ anchor, label: condition ? 'Умова' : 'Значення', items });
        }

        let el;
        if (!kind) {
            const holder = { id: block.id, get value() { return read(); } };
            el = buildNumber(holder, 'value', limits, {
                ...context,
                onChange: (_id, _key, value) => change(path, value, false),
                open: (anchor, filter) => {
                    if (filter === 'random' || filter === 'angle') insert({ kind: filter });
                    else menu(anchor, filter);
                },
                canGrow: path.length + 2 <= MAX_VALUE_DEPTH,
                integer: field.integer,
            });
        } else {
            el = make('span', chip(kind));
            if (kind === 'empty') el.classList.add('expr-empty');
            const button = make('button', 'expr-choice', op ? symbol(op) : valueLabel(node));
            button.type = 'button';
            button.setAttribute('aria-haspopup', 'listbox');
            button.setAttribute('aria-label', valueLabel(node));
            button.addEventListener('click', () => menu(button));
            if (op) el.append(child('left'), button, child('right'));
            else if (kind === 'random') el.append(button, child('from'), 'до', child('to'));
            else if (kind === 'not') el.append(button, child('condition'));
            else el.append(button);
        }
        el.dataset.socket = condition ? 'condition' : 'number';
        el.dataset.path = path.join('.');
        slots.set(el, { accepts, insert });
        return el;
    }
    return render([]);
}

/** Назва змінної. Непридатну назву вікно пояснює й не закриває. */
export function openNameEditor({ anchor, field, value, check, onSave }) {
    const input = make('input', 'value-input value-input-name');
    input.type = 'text';
    input.value = value;
    input.maxLength = 20;
    input.autocomplete = 'off';
    input.autocapitalize = 'none';
    input.spellcheck = false;
    input.setAttribute('aria-label', field.label);
    const message = make('p', 'value-hint value-error');
    message.id = 'value-name-error';
    message.setAttribute('role', 'alert');
    input.setAttribute('aria-describedby', message.id);

    const { dialog, content } = openDialog(anchor, field.label, () => {
        const { name, error: invalid } = checkVariableName(input.value);
        const error = invalid || check(name);
        message.textContent = error;
        input.setAttribute('aria-invalid', String(Boolean(error)));
        if (error) {
            input.focus();
            return null;
        }
        return () => onSave(name);
    });
    content.append(input, message);
    const rect = anchor.getBoundingClientRect();
    dialog.showModal();
    placeAt(dialog, rect.left, rect.bottom + 8);
    input.focus();
    input.select();
}
