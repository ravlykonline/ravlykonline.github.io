/**
 * DOM одного блока: контур-пазл (SVG за виміряним розміром) і справжні
 * HTML-поля. Дані вставляються лише через textContent/value.
 */
import { COLOR_MAP } from '../../../js/modules/constants.js';
import { ARGUMENT_FIELD, RANDOM, RAINBOW, blockDefinitions, signatureOf } from '../data/blocks.js';
import { normalizeFieldValue } from '../core/blockTree.js';
import { hatPath, loopPath, stackPath, SHAPE } from '../core/blockShape.js';
import { isExpression, valueToCode } from '../core/values.js';
import { openFunctionEditor } from './functionEditor.js';
import { closePopover, openListPopover, openNumberPopover } from './popover.js';
import { openNameEditor, openValueEditor } from './valueEditor.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const partsByBlock = new WeakMap();
let resizeObserver = null;

const RAINBOW_DOT = 'conic-gradient(red, orange, yellow, green, blue, violet, red)';

function colorDot(name) {
    if (name === RANDOM) return null;
    return name === RAINBOW ? RAINBOW_DOT : COLOR_MAP[name];
}

// ── Контур ──────────────────────────────────────────────────────────────────

export function updateShape(el) {
    const parts = partsByBlock.get(el);
    if (!parts) return;
    const { kind, sections, foot, svg, path } = parts;
    let width = el.offsetWidth;
    let height = el.offsetHeight;
    if (width === 0 || height === 0) return;
    let d;
    if (kind === 'loop') {
        width = Math.max(...sections.map(({ head }) => head.offsetWidth), SHAPE.minWidth + SHAPE.arm);
        const sizes = sections.map(({ head, mouth }) => ({ head: head.offsetHeight, mouth: mouth.offsetHeight }));
        d = loopPath(width, sizes, foot.offsetHeight);
    } else {
        d = kind === 'hat' ? hatPath(width, height) : stackPath(width, height);
    }
    svg.setAttribute('width', String(width));
    svg.setAttribute('height', String(height));
    path.setAttribute('d', d);
}

/** Оновлює контури всіх блоків усередині root (після вставки в DOM). */
export function syncShapes(root) {
    const list = [...root.querySelectorAll('.blk')];
    // Спершу вкладені, щоб розміри зовнішніх уже були остаточні.
    for (let i = list.length - 1; i >= 0; i -= 1) updateShape(list[i]);
}

/** @param sections [{ head, mouth? }] — шапки та їхні вкладені списки */
function attachShape(el, kind, sections, foot = null) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'blk-shape');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    const path = document.createElementNS(SVG_NS, 'path');
    svg.appendChild(path);
    el.insertBefore(svg, el.firstChild);
    partsByBlock.set(el, { kind, sections, foot, svg, path });
    resizeObserver ??= new ResizeObserver((entries) => {
        for (const entry of entries) updateShape(entry.target.closest('.blk') ?? entry.target);
    });
    resizeObserver.observe(el);
    for (const { head, mouth } of sections) {
        resizeObserver.observe(head);
        if (mouth) resizeObserver.observe(mouth);
    }
}

// ── Поля ────────────────────────────────────────────────────────────────────

function textSpan(text) {
    const span = document.createElement('span');
    span.className = 'blk-text';
    span.textContent = text;
    return span;
}

function fieldButton(text, label, popup, { canEdit }, onOpen) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'blk-field';
    button.setAttribute('aria-haspopup', popup);
    button.setAttribute('aria-label', `${label}: ${text}`);
    button.appendChild(textSpan(text));
    button.addEventListener('click', (event) => {
        event.stopPropagation();
        if (canEdit()) onOpen(button);
    });
    return button;
}

function editValue(anchor, block, key, field, { onChange, variablesFor, canEdit }, startKind) {
    if (!canEdit()) return;
    openValueEditor({
        anchor,
        field,
        value: block[key],
        variables: variablesFor(block.id),
        startKind,
        onSave: (value) => onChange(block.id, key, value, { refocus: true }),
    });
}

/** Вираз не вміщується в рядок введення, тому це кнопка, що відкриває вікно. */
function valueField(block, key, field, context) {
    const button = fieldButton(valueToCode(block[key]), field.label, 'dialog', context,
        (anchor) => editValue(anchor, block, key, field, context));
    button.classList.add('blk-field-value');
    return button;
}

function nameField(block, key, field, context) {
    const { onChange, variablesFor, functionNames } = context;
    const save = (name) => onChange(block.id, key, name, { refocus: true });
    if (field.declares) {
        return fieldButton(block[key], field.label, 'dialog', context,
            (anchor) => openNameEditor({ anchor, field, value: block[key], onSave: save }));
    }
    const button = fieldButton(block[key], field.label, 'listbox', context, (anchor) => {
        const names = [...new Set([block[key], ...(field.kind === 'function' ? functionNames() : variablesFor(block.id))])];
        openListPopover({
            anchor,
            label: field.label,
            items: names.map((name) => ({ label: name, selected: name === block[key], onSelect: () => save(name) })),
        });
    });
    button.append(textSpan('▾'));
    return button;
}

/** Назва й параметри функції — одна кнопка: торкнутися кожного параметра окремо на телефоні важко. */
function signatureField(block, key, field, context) {
    const button = fieldButton(signatureOf(block), field.label, 'dialog', context, (anchor) => openFunctionEditor({
        anchor,
        fn: block,
        check: (draft) => context.checkFunction(block.id, draft),
        onSave: (next) => context.onFunctionChange(block.id, next),
    }));
    button.classList.add('blk-field-value');
    return button;
}

/** Значення виклику: поле для кожного параметра, підписане його назвою. */
function argumentFields(block, key, field, context) {
    const params = context.paramsOf(block.name);
    const list = document.createElement('span');
    list.className = 'blk-args';
    list.append(...block.args.map((_, index) => {
        const fieldId = `${key}.${index}`;
        // Поле читає значення щоразу заново, тому дивиться у сам блок, а не в копію.
        const holder = { id: block.id, get value() { return block.args[index]; } };
        const label = params[index] ?? '';
        const input = numberField(holder, 'value', { ...ARGUMENT_FIELD, label: label || ARGUMENT_FIELD.label }, {
            ...context,
            onChange: (id, _key, value, options) => context.onChange(
                id, key, block.args.map((other, at) => (at === index ? value : other)), { ...options, fieldId },
            ),
        });
        input.dataset.field = fieldId;
        const item = document.createElement('span');
        item.className = 'blk-arg';
        item.append(...(label ? [textSpan(label)] : []), input);
        return item;
    }));
    return list;
}

function numberField(block, key, field, context) {
    if (isExpression(block[key])) return valueField(block, key, field, context);
    const { onChange } = context;
    const input = document.createElement('input');
    input.type = 'text';
    input.inputMode = field.decimals ? 'decimal' : 'numeric';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.className = 'blk-field blk-field-number';
    input.setAttribute('aria-label', field.label);
    if (!field.literal) {
        input.title = 'Alt+↓ — змінна, дія, випадково';
        input.setAttribute('aria-keyshortcuts', 'Alt+ArrowDown');
    }

    const show = () => {
        input.value = String(block[key]);
        input.style.width = `${Math.max(2, input.value.length) + 1.6}ch`;
    };
    const commit = (raw) => {
        // Поле з тим самим значенням не створює запис в історії скасування.
        const value = normalizeFieldValue(field, raw);
        if (value !== block[key]) onChange(block.id, key, value);
        show();
    };
    const current = () => (block[key] === RANDOM ? field.default : block[key]);
    const set = (value) => {
        commit(value);
        input.select();
    };
    show();

    const openEditor = (startKind) => {
        input.blur(); // спершу зберігає щойно введене число
        editValue(input, block, key, field, context, startKind);
    };

    input.addEventListener('focus', () => {
        input.select();
        const steps = [
            { text: '−', label: 'Менше', run: () => set(current() - field.step) },
            { text: '+', label: 'Більше', run: () => set(current() + field.step) },
        ];
        if (field.min < 0) steps.push({ text: '±', label: 'Змінити знак', run: () => set(-current()) });
        const quick = (field.quick ?? []).map((value) => (
            { text: `${value}°`, label: `${value} градусів`, run: () => set(value) }
        ));
        if (field.allowRandom) quick.push({ text: RANDOM, label: 'Випадкове значення', run: () => set(RANDOM) });
        const kind = (text, label, startKind) => ({
            text,
            label,
            run: () => openEditor(startKind),
        });
        const kinds = field.literal ? [] : [
            kind('змінна', 'Вставити змінну', 'var'),
            kind('дія', 'Вставити дію: додати, відняти, помножити, поділити', 'op'),
        ];
        if (!field.literal && !field.integer) {
            kinds.push(kind('випадково від…до', 'Випадкове число від і до', 'random'));
        }
        openNumberPopover({ anchor: input, label: field.label, steps, quick, kinds });
    });
    input.addEventListener('blur', () => {
        commit(input.value);
        closePopover();
    });
    input.addEventListener('keydown', (event) => {
        event.stopPropagation();
        if (event.key === 'Enter') {
            event.preventDefault();
            commit(input.value);
            input.closest('.blk').focus();
        } else if (event.key === 'Escape') {
            event.preventDefault();
            show();
            input.closest('.blk').focus();
        } else if (event.altKey && event.key === 'ArrowDown') {
            event.preventDefault();
            if (!field.literal) openEditor();
        } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
            event.preventDefault();
            set(current() + (event.key === 'ArrowUp' ? field.step : -field.step));
        }
    });
    return input;
}

function colorField(block, key, field, { onChange }) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'blk-field blk-field-color';
    button.setAttribute('aria-haspopup', 'listbox');
    button.setAttribute('aria-label', `${field.label}: ${block[key]}`);
    const background = colorDot(block[key]);
    if (background) {
        const dot = document.createElement('span');
        dot.className = 'blk-color-dot';
        dot.setAttribute('aria-hidden', 'true');
        dot.style.background = background;
        button.appendChild(dot);
    }
    button.append(textSpan(block[key]), textSpan('▾'));
    button.addEventListener('click', (event) => {
        event.stopPropagation();
        const names = field.allowRandom ? [RANDOM, ...field.options] : field.options;
        openListPopover({
            anchor: button,
            label: field.label,
            items: names.map((name) => ({
                label: name,
                dot: colorDot(name),
                selected: name === block[key],
                onSelect: () => onChange(block.id, key, name, { refocus: true }),
            })),
        });
    });
    return button;
}

function staticField(block, key, field) {
    const span = document.createElement('span');
    span.className = 'blk-field';
    const background = field.kind === 'color' ? colorDot(block[key]) : null;
    if (background) {
        const dot = document.createElement('span');
        dot.className = 'blk-color-dot';
        dot.style.background = background;
        span.appendChild(dot);
    }
    span.append(valueToCode(block[key]));
    return span;
}

const FIELD_BUILDERS = {
    number: numberField,
    condition: valueField,
    color: colorField,
    name: nameField,
    signature: signatureField,
    function: nameField,
    args: argumentFields,
};

function phrase(block, definition, context) {
    return definition.parts.map((part) => {
        if (typeof part === 'string') return textSpan(part);
        const field = definition.fields[part.field];
        if (!context) return field.kind === 'args' ? '' : staticField(block, part.field, field);
        const element = FIELD_BUILDERS[field.kind](block, part.field, field, context);
        element.dataset.field = part.field;
        return element;
    });
}

/** «вперед 50», «якщо край … інакше» — для читачів екрана й повідомлень. */
export function describeBlock(block) {
    const { parts, describe, lists = [] } = blockDefinitions[block.type];
    if (describe) return describe(block);
    return [
        ...parts.map((part) => (typeof part === 'string' ? part : valueToCode(block[part.field]))),
        ...lists.filter((list) => list.title).map((list) => `… ${list.title}`),
    ].join(' ');
}

// ── Блоки ───────────────────────────────────────────────────────────────────

/**
 * @param tag 'button' для палітри; інакше блок програми або «привид»
 * @param renderChildren (mouth, block, listKey) заповнює вкладений список
 * @param context дії та назви для полів програми (fieldContext у main.js); null — статичні поля
 */
export function buildBlock(block, { context = null, renderChildren = null, tag = 'div' } = {}) {
    const definition = blockDefinitions[block.type];
    const inner = tag === 'button' ? 'span' : 'div';
    const el = document.createElement(tag);
    el.className = `blk cat-${definition.category} type-${block.type}`;

    const head = document.createElement(inner);
    head.className = 'blk-head';
    head.append(...phrase(block, definition, context));
    el.appendChild(head);

    if (!definition.lists) {
        attachShape(el, 'stack', [{ head }]);
        return el;
    }
    el.classList.add('blk-loop');
    const sections = definition.lists.map(({ key, title }) => {
        const section = { head, mouth: document.createElement(inner) };
        if (title) {
            section.head = document.createElement(inner);
            section.head.className = 'blk-head blk-head-next';
            section.head.append(textSpan(title));
            el.appendChild(section.head);
        }
        const { mouth } = section;
        mouth.className = renderChildren ? 'blk-mouth blk-list' : 'blk-mouth blk-mouth-static';
        if (renderChildren) {
            mouth.dataset.parent = String(block.id);
            mouth.dataset.listKey = key;
            if (definition.lists.length > 1) {
                mouth.setAttribute('role', 'group');
                mouth.setAttribute('aria-label', title ?? definition.parts[0]);
            }
            renderChildren(mouth, block, key);
        }
        el.appendChild(mouth);
        return section;
    });
    const foot = document.createElement(inner);
    foot.className = 'blk-foot';
    el.append(foot);
    attachShape(el, 'loop', sections, foot);
    return el;
}

/** Початок програми: не видаляється й не перетягується. */
export function buildHat() {
    const el = document.createElement('div');
    el.className = 'blk blk-hat cat-start';
    el.dataset.hat = 'true';
    const head = document.createElement('div');
    head.className = 'blk-head';
    head.append(textSpan('коли натиснуто «Старт»'));
    el.appendChild(head);
    attachShape(el, 'hat', [{ head }]);
    return el;
}
