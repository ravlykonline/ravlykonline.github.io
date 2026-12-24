/**
 * Вікна для полів, яким замало рядка введення: значення (число, змінна, дія,
 * випадково), умова (порівняння двох значень або край) і назва змінної. Зміни накопичуються у вікні й потрапляють у блок
 * одним кроком, коли його закрито; Esc і «Скасувати» нічого не змінюють.
 */
import { COMPARE_DEFAULT, RANDOM, VALUE_FIELD } from '../data/blocks.js';
import { normalizeFieldValue } from '../core/blockTree.js';
import {
    COMPARISONS, MAX_VALUE_DEPTH, OPERATORS, isExpression, replaceAt, valueAt, valueDepth, valueParts,
} from '../core/values.js';
import { checkVariableName } from '../core/variables.js';
import { make, makeButton, openDialog, placeAt } from './dialog.js';

const kindOf = (value) => {
    if (value === RANDOM) return 'random';
    return isExpression(value) ? value.kind : 'number';
};

/**
 * @param anchor поле блока, біля якого стає вікно
 * @param startKind вид, який дитина вже вибрала біля поля ('var' | 'op' | 'random')
 * @param variables імена, які можна вставити
 */
export function openValueEditor({ anchor, field, value, variables, startKind = null, onSave }) {
    let draft = value;
    // Порівняння, до якого можна повернутися після «Край»; для нового беремо найближчу змінну.
    let comparison = value.kind === 'compare' ? value : {
        ...COMPARE_DEFAULT, left: variables.length ? { kind: 'var', name: variables.at(-1) } : VALUE_FIELD.default,
    };
    let path = [];
    let view = kindOf(value); // «змінна» можна відкрити й тоді, коли вибрати ще нічого

    const line = make('div', 'value-line');
    line.setAttribute('role', 'group');
    line.setAttribute('aria-label', 'Значення');
    const kinds = make('div', 'value-kinds');
    kinds.setAttribute('role', 'group');
    kinds.setAttribute('aria-label', 'Що тут буде');
    const body = make('div', 'value-body');
    const { dialog, content } = openDialog(anchor, field.label, () => () => onSave(draft));
    content.append(line, kinds, body);

    const node = () => valueAt(draft, path);
    const nodeField = () => (path.length === 0 ? field : VALUE_FIELD);
    const put = (next) => { draft = replaceAt(draft, path, next); };
    const numberHere = () => {
        const current = node();
        const candidate = isExpression(current) ? current.left ?? current.from : current;
        if (typeof candidate === 'number') return normalizeFieldValue(nodeField(), candidate);
        return typeof nodeField().default === 'number' ? nodeField().default : VALUE_FIELD.default;
    };
    const canGrow = () => {
        const wrapped = replaceAt(draft, path, { kind: 'op', op: '+', left: node(), right: 0 });
        return valueDepth(wrapped) <= MAX_VALUE_DEPTH;
    };

    function renderLine() {
        const selected = path.join('.');
        line.replaceChildren(...valueParts(draft).map((part) => {
            if (!part.path) return make('span', 'value-text', part.text);
            const button = makeButton(part.text, 'value-part', () => {
                path = part.path;
                view = kindOf(node());
                render();
                focusSelected();
            }, { label: OPERATORS[part.text] ?? COMPARISONS[part.text] ?? '', pressed: part.path.join('.') === selected });
            const inside = path.every((key, index) => part.path[index] === key);
            button.classList.toggle('is-inside', inside);
            return button;
        }));
    }

    /** Кнопка перемальовується, тож фокус повертаємо на її наступницю. */
    function focusSelected() {
        line.querySelector('[aria-pressed="true"]')?.focus();
    }

    const actions = {
        number() {
            if (kindOf(node()) !== 'number') put(numberHere());
        },
        var() {
            if (kindOf(node()) !== 'var' && variables.length) put({ kind: 'var', name: variables.at(-1) });
        },
        op() {
            if (kindOf(node()) !== 'op') addOperation();
        },
        random() {
            if (kindOf(node()) === 'random') return;
            const [from, to] = nodeField().range;
            put({ kind: 'random', from, to });
        },
        compare() {
            if (kindOf(node()) !== 'compare') put(comparison);
        },
        edge() {
            if (kindOf(node()) === 'edge') return;
            comparison = node();
            put({ kind: 'edge' });
        },
    };

    function addOperation() {
        const left = node() === RANDOM ? numberHere() : node();
        put({ kind: 'op', op: '+', left, right: VALUE_FIELD.default });
    }

    function choose(kind) {
        actions[kind]();
        view = kind;
        render();
        kinds.querySelector(`[data-kind="${kind}"]`)?.focus();
    }

    function renderKinds() {
        const current = kindOf(node());
        const full = path.length >= MAX_VALUE_DEPTH - 1;
        const options = nodeField().kind === 'condition'
            ? [['compare', 'Порівняння'], ['edge', 'Край']]
            : [['number', 'Число'], ['var', 'Змінна'], ['op', 'Дія']];
        if (!field.integer && options.length > 2) options.push(['random', 'Випадково']);
        kinds.replaceChildren(...options.map(([kind, text]) => {
            const button = makeButton(text, 'value-kind', () => choose(kind), {
                pressed: view === kind,
                disabled: (kind === 'op' && current !== 'op' && !canGrow())
                    || (kind === 'random' && current !== 'random' && full),
            });
            button.dataset.kind = kind;
            return button;
        }));
    }

    function numberBody() {
        const limits = nodeField();
        const input = make('input', 'value-input');
        input.type = 'text';
        input.inputMode = limits.decimals ? 'decimal' : 'numeric';
        input.autocomplete = 'off';
        input.setAttribute('aria-label', 'Число');
        input.value = String(node());
        const set = (raw) => {
            const text = String(raw).trim().replace(',', '.');
            if (text === '' || !Number.isFinite(Number(text))) return;
            put(normalizeFieldValue(limits, raw));
            renderLine();
        };
        const setAndShow = (raw) => {
            set(raw);
            input.value = String(node());
        };
        input.addEventListener('input', () => set(input.value));
        input.addEventListener('change', () => { input.value = String(node()); });
        input.addEventListener('focus', () => input.select());
        const row = make('div', 'value-row');
        row.append(
            makeButton('−', 'blk-pop-step', () => setAndShow(node() - limits.step), { label: 'Менше' }),
            input,
            makeButton('+', 'blk-pop-step', () => setAndShow(node() + limits.step), { label: 'Більше' }),
        );
        if (limits.min < 0) row.append(makeButton('±', 'blk-pop-step', () => setAndShow(-node()), { label: 'Змінити знак' }));
        return [row];
    }

    function variableBody() {
        if (!variables.length) {
            return [make('p', 'value-hint', 'Вище ще немає змінних. Постав над цим блоком блок «створити» з групи «Змінні й функції».')];
        }
        const row = make('div', 'value-row');
        row.append(...variables.map((name) => makeButton(name, 'value-option', () => {
            put({ kind: 'var', name });
            render();
            body.querySelector('[aria-pressed="true"]')?.focus();
        }, { pressed: node().name === name })));
        return [row];
    }

    function signButtons(signs) {
        const row = make('div', 'value-row value-operators');
        row.append(...Object.entries(signs).map(([op, word]) => makeButton(`${op} ${word}`, 'value-option', () => {
            put({ ...node(), op });
            render();
            body.querySelector('[aria-pressed="true"]')?.focus();
        }, { pressed: node().op === op })));
        return row;
    }

    function operationBody() {
        const more = makeButton('Додати ще одну дію', 'value-option', () => {
            addOperation();
            render();
            focusSelected();
        }, { disabled: !canGrow() });
        return [signButtons(OPERATORS), more, make('p', 'value-hint', 'Торкнись числа вгорі, щоб його змінити.')];
    }

    function randomBody() {
        const hint = node() === RANDOM
            ? 'Равлик сам вибере значення, яке вміститься на полотні.'
            : 'Число між двома межами. Торкнись межі вгорі, щоб її змінити.';
        if (path.length || !field.allowRandom) return [make('p', 'value-hint', hint)];
        const row = make('div', 'value-row');
        const [from, to] = field.range;
        const options = [
            ['від … до …', { kind: 'random', from, to }, node() !== RANDOM],
            ['будь-яке', RANDOM, node() === RANDOM],
        ];
        row.append(...options.map(([text, next, pressed]) => makeButton(text, 'value-option', () => {
            if (!pressed) put(next);
            render();
            body.querySelector('[aria-pressed="true"]')?.focus();
        }, { pressed })));
        return [row, make('p', 'value-hint', hint)];
    }

    const compareBody = () => [
        signButtons(COMPARISONS),
        make('p', 'value-hint', 'Торкнись значення ліворуч чи праворуч від знака, щоб його змінити.'),
    ];
    const edgeBody = () => [make('p', 'value-hint', 'Умова справджується, коли Равлик торкається краю полотна.')];

    const bodies = {
        number: numberBody, var: variableBody, op: operationBody, random: randomBody, compare: compareBody, edge: edgeBody,
    };

    function render() {
        renderLine();
        renderKinds();
        body.replaceChildren(...bodies[view]());
        // Вікно росте разом із виразом: кнопки внизу мають лишатися на екрані.
        if (dialog.open) placeAt(dialog, dialog.offsetLeft, dialog.offsetTop);
    }

    if (startKind) {
        actions[startKind]();
        view = startKind;
    }
    const rect = anchor.getBoundingClientRect();
    render();
    dialog.showModal();
    placeAt(dialog, rect.left, rect.bottom + 8);
    focusSelected();
}

/** Назва змінної. Непридатну назву вікно пояснює й не закриває. */
export function openNameEditor({ anchor, field, value, onSave }) {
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
        const { name, error } = checkVariableName(input.value);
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
