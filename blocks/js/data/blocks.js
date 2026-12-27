/**
 * Блоки редактора «РАВЛИК Блоки».
 *
 * Кольори й межі значень беруться з ядра мови (js/modules/constants.js), щоб
 * редактор не міг запропонувати те, чого не прийме парсер.
 *
 * Визначення блока:
 *   category — id з BLOCK_CATEGORIES
 *   parts    — фраза блока: рядки тексту й { field: 'назва' } для полів
 *   fields   — { назва: { kind: 'number' | 'condition' | 'color' | 'name', label, default, ... } }
 *              у числове поле можна вставити вираз (core/values.js), крім полів literal;
 *              для функцій: 'signature' (назва) і 'params', для викликів: 'function' і 'args'
 *   lists    — вкладені списки команд: [{ key, title? }]; key — з LIST_KEYS (core/program.js),
 *              title — слово між списками («інакше»)
 *   describe(block) — фраза для читача екрана, якщо її не можна скласти з parts
 *   code(block) — рядок коду РАВЛИК (для контейнера — заголовок, «)» додає codegen)
 */
import {
    COLOR_REGISTRY,
    MAX_PEN_SIZE,
    MAX_REPEATS_IN_LOOP,
    MAX_WAIT_SECONDS,
    MIN_PEN_SIZE,
    MIN_WAIT_SECONDS,
} from '../../../js/modules/constants.js';
import { valueToCode } from '../core/values.js';

/** Значення поля «випадково» (для руху й кольорів). */
export const RANDOM = 'випадково';
export const RAINBOW = 'веселка';
/** Назва першої змінної: кирилиця, щоб не плутати латинську «x» з українською «х». */
export const DEFAULT_VARIABLE = 'крок';

/** Назви першої функції та першого параметра. */
export const DEFAULT_FUNCTION = 'фігура';
export const DEFAULT_PARAMETER = 'розмір';

export const PEN_COLORS = COLOR_REGISTRY.map((color) => color.name);
export const BACKGROUND_COLORS = PEN_COLORS.filter((name) => name !== RAINBOW);

export const BLOCK_CATEGORIES = [
    { id: 'move', title: 'Рух' },
    { id: 'pen', title: 'Олівець' },
    { id: 'canvas', title: 'Полотно й Равлик', short: 'Полотно' },
    { id: 'control', title: 'Керування' },
    { id: 'operators', title: 'Оператори' },
    { id: 'data', title: 'Змінні' },
    { id: 'sensors', title: 'Датчики' },
    { id: 'functions', title: 'Функції' },
];

const number = (label, defaultValue, min, max, extra = {}) => ({
    kind: 'number', label, default: defaultValue, min, max, step: 1, decimals: 0, allowRandom: false, range: [10, 100], ...extra,
});

const color = (label, defaultValue, options) => ({
    kind: 'color', label, default: defaultValue, options, allowRandom: true,
});

/** Число всередині виразу та значення змінної: межі команди тут ще не відомі. */
export const VALUE_FIELD = number('Число', 10, -10000, 10000, { decimals: 2 });

/** Значення параметра у виклику функції. */
export const ARGUMENT_FIELD = { ...VALUE_FIELD, label: 'Значення параметра', default: 50 };

/** «фігура(розмір)» — так функцію видно і в блоці, і в коді. */
export const signatureOf = ({ name, params }) => `${name}(${params.join(', ')})`;
const callCode = (block) => `${block.name}(${block.args.map(valueToCode).join(', ')})`;

/** Те, що стоїть після «якщо» й «поки». */
export const COMPARE_DEFAULT = { kind: 'compare', op: '<', left: { kind: 'var', name: DEFAULT_VARIABLE }, right: 100 };
const condition = (defaultValue) => ({ kind: 'condition', label: 'Умова', default: defaultValue });
const conditionCode = (word) => (block) => `${word} ${valueToCode(block.condition)} (`;

const variableName = (label, declares) => ({ kind: 'name', label, default: DEFAULT_VARIABLE, declares });

const distance = () => number('Кількість кроків', 50, 0, 1000, { step: 10, allowRandom: true });
const angle = () => number('Кут у градусах', 90, 0, 360, { step: 15, quick: [30, 45, 60, 90, 120, 180], range: [30, 120] });
const coordinate = (label) => number(label, 0, -1000, 1000, { step: 10, range: [-100, 100] });

const command = (category, word) => ({
    category, parts: [word], fields: {}, code: () => word,
});

export const blockDefinitions = {
    forward: {
        category: 'move',
        parts: ['вперед', { field: 'distance' }],
        fields: { distance: distance() },
        code: (block) => `вперед ${valueToCode(block.distance)}`,
    },
    backward: {
        category: 'move',
        parts: ['назад', { field: 'distance' }],
        fields: { distance: distance() },
        code: (block) => `назад ${valueToCode(block.distance)}`,
    },
    right: {
        category: 'move',
        parts: ['праворуч', { field: 'angle' }, '°'],
        fields: { angle: angle() },
        code: (block) => `праворуч ${valueToCode(block.angle)}`,
    },
    left: {
        category: 'move',
        parts: ['ліворуч', { field: 'angle' }, '°'],
        fields: { angle: angle() },
        code: (block) => `ліворуч ${valueToCode(block.angle)}`,
    },
    goto: {
        category: 'move',
        parts: ['перейти в x', { field: 'x' }, 'y', { field: 'y' }],
        fields: { x: coordinate('Координата x'), y: coordinate('Координата y') },
        // Кома обов'язкова: без неї «-» перед y читався б неоднозначно у виразах.
        code: (block) => `перейти в ${valueToCode(block.x)}, ${valueToCode(block.y)}`,
    },
    goto_random: {
        category: 'move',
        parts: ['перейти випадково'],
        fields: {},
        code: () => 'перейти випадково',
    },
    home: command('move', 'додому'),

    pen_up: command('pen', 'підняти'),
    pen_down: command('pen', 'опустити'),
    color: {
        category: 'pen',
        parts: ['колір', { field: 'color' }],
        fields: { color: color('Колір олівця', 'червоний', PEN_COLORS) },
        code: (block) => `колір ${block.color}`,
    },
    thickness: {
        category: 'pen',
        parts: ['товщина', { field: 'size' }],
        // Парсер приймає тут лише записане число.
        fields: { size: number('Товщина лінії', 5, MIN_PEN_SIZE, MAX_PEN_SIZE, { literal: true }) },
        code: (block) => `товщина ${block.size}`,
    },
    embroidery_on: command('pen', 'вишиванка'),
    embroidery_off: command('pen', 'звичайний'),

    background: {
        category: 'canvas',
        parts: ['фон', { field: 'color' }],
        fields: { color: color('Колір фону', 'блакитний', BACKGROUND_COLORS) },
        code: (block) => `фон ${block.color}`,
    },
    clear: command('canvas', 'очистити'),
    hide: command('canvas', 'сховати'),
    show: command('canvas', 'показати'),

    repeat: {
        category: 'control',
        parts: ['повторити', { field: 'count' }, 'разів'],
        // «випадково(від, до)» дає дробові числа, а кількість повторів має бути цілою.
        fields: { count: number('Кількість повторів', 4, 0, MAX_REPEATS_IN_LOOP, { integer: true }) },
        lists: [{ key: 'blocks' }],
        code: (block) => `повторити ${valueToCode(block.count)} (`,
    },
    if: {
        category: 'control',
        parts: ['якщо', { field: 'condition' }],
        fields: { condition: condition({ kind: 'edge' }) },
        lists: [{ key: 'blocks' }],
        code: conditionCode('якщо'),
    },
    if_else: {
        category: 'control',
        parts: ['якщо', { field: 'condition' }],
        fields: { condition: condition({ kind: 'edge' }) },
        lists: [{ key: 'blocks' }, { key: 'elseBlocks', title: 'інакше' }],
        code: conditionCode('якщо'),
    },
    while: {
        category: 'control',
        parts: ['поки', { field: 'condition' }],
        fields: { condition: condition(COMPARE_DEFAULT) },
        lists: [{ key: 'blocks' }],
        code: conditionCode('поки'),
    },
    stop: command('control', 'стоп'),
    wait: {
        category: 'control',
        parts: ['чекати', { field: 'seconds' }, 'с'],
        fields: {
            seconds: number('Секунди', 1, MIN_WAIT_SECONDS, MAX_WAIT_SECONDS, { step: 0.5, decimals: 1, range: [1, 3] }),
        },
        code: (block) => `чекати ${valueToCode(block.seconds)}`,
    },

    create: {
        category: 'data',
        parts: ['створити', { field: 'name' }, '=', { field: 'value' }],
        fields: { name: variableName('Назва змінної', true), value: { ...VALUE_FIELD, label: 'Значення змінної' } },
        code: (block) => `створити ${block.name} = ${valueToCode(block.value)}`,
    },
    assign: {
        category: 'data',
        parts: ['надати', { field: 'name' }, 'значення', { field: 'value' }],
        fields: {
            name: variableName('Змінна', false),
            value: { ...VALUE_FIELD, label: 'Нове значення змінної', default: 0 },
        },
        code: (block) => `${block.name} = ${valueToCode(block.value)}`,
    },
    change: {
        category: 'data',
        parts: ['змінити', { field: 'name' }, 'на', { field: 'value' }],
        fields: {
            name: { ...variableName('Змінна', false), allowEmpty: true },
            value: { ...VALUE_FIELD, label: 'На скільки змінити', default: 1 },
        },
        code: ({ name, value }) => {
            const target = name || '…';
            const sum = { kind: 'op', op: '+', left: { kind: 'var', name: target }, right: value };
            return `${target} = ${valueToCode(sum)}`;
        },
    },

    function: {
        category: 'functions',
        parts: ['функція', { field: 'name' }],
        // Поле назви відкриває вікно, у якому змінюють і параметри.
        fields: {
            name: { kind: 'signature', label: 'Назва й параметри', default: DEFAULT_FUNCTION },
            params: { kind: 'params', label: 'Параметри', default: [] },
        },
        lists: [{ key: 'blocks' }],
        describe: (block) => `функція ${signatureOf(block)}`,
        code: (block) => `створити ${signatureOf(block)} (`,
    },
    call: {
        category: 'functions',
        parts: ['викликати', { field: 'name' }, { field: 'args' }],
        fields: {
            name: { kind: 'function', label: 'Функція', default: DEFAULT_FUNCTION },
            args: { kind: 'args', label: 'Значення', default: [] },
        },
        describe: (block) => `викликати ${callCode(block)}`,
        code: callCode,
    },
};

export const BLOCK_TYPES = Object.keys(blockDefinitions);
