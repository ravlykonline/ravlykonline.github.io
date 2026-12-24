/**
 * Блоки редактора «РАВЛИК Блоки».
 *
 * Кольори й межі значень беруться з ядра мови (js/modules/constants.js), щоб
 * редактор не міг запропонувати те, чого не прийме парсер.
 *
 * Визначення блока:
 *   category — id з BLOCK_CATEGORIES
 *   parts    — фраза блока: рядки тексту й { field: 'назва' } для полів
 *   fields   — { назва: { kind: 'number' | 'color', label, default, ... } }
 *   container — блок із вкладеними командами (block.blocks)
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

/** Значення поля «випадково» (для руху й кольорів). */
export const RANDOM = 'випадково';
export const RAINBOW = 'веселка';

export const PEN_COLORS = COLOR_REGISTRY.map((color) => color.name);
export const BACKGROUND_COLORS = PEN_COLORS.filter((name) => name !== RAINBOW);

export const BLOCK_CATEGORIES = [
    { id: 'move', title: 'Рух' },
    { id: 'pen', title: 'Олівець' },
    { id: 'canvas', title: 'Полотно й Равлик', short: 'Полотно' },
    { id: 'control', title: 'Керування' },
];

const number = (label, defaultValue, min, max, extra = {}) => ({
    kind: 'number', label, default: defaultValue, min, max, step: 1, decimals: 0, allowRandom: false, ...extra,
});

const color = (label, defaultValue, options) => ({
    kind: 'color', label, default: defaultValue, options, allowRandom: true,
});

const distance = () => number('Кількість кроків', 50, 0, 1000, { step: 10, allowRandom: true });
const angle = () => number('Кут у градусах', 90, 0, 360, { step: 15, quick: [30, 45, 60, 90, 120, 180] });
const coordinate = (label) => number(label, 0, -1000, 1000, { step: 10 });

const command = (category, word) => ({
    category, parts: [word], fields: {}, code: () => word,
});

export const blockDefinitions = {
    forward: {
        category: 'move',
        parts: ['вперед', { field: 'distance' }],
        fields: { distance: distance() },
        code: (block) => `вперед ${block.distance}`,
    },
    backward: {
        category: 'move',
        parts: ['назад', { field: 'distance' }],
        fields: { distance: distance() },
        code: (block) => `назад ${block.distance}`,
    },
    right: {
        category: 'move',
        parts: ['праворуч', { field: 'angle' }, '°'],
        fields: { angle: angle() },
        code: (block) => `праворуч ${block.angle}`,
    },
    left: {
        category: 'move',
        parts: ['ліворуч', { field: 'angle' }, '°'],
        fields: { angle: angle() },
        code: (block) => `ліворуч ${block.angle}`,
    },
    goto: {
        category: 'move',
        parts: ['перейти в x', { field: 'x' }, 'y', { field: 'y' }],
        fields: { x: coordinate('Координата x'), y: coordinate('Координата y') },
        // Кома обов'язкова: без неї «-» перед y читався б неоднозначно у виразах.
        code: (block) => `перейти в ${block.x}, ${block.y}`,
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
        fields: { size: number('Товщина лінії', 5, MIN_PEN_SIZE, MAX_PEN_SIZE) },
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
        fields: { count: number('Кількість повторів', 4, 0, MAX_REPEATS_IN_LOOP) },
        container: true,
        code: (block) => `повторити ${block.count} (`,
    },
    wait: {
        category: 'control',
        parts: ['чекати', { field: 'seconds' }, 'с'],
        fields: {
            seconds: number('Секунди', 1, MIN_WAIT_SECONDS, MAX_WAIT_SECONDS, { step: 0.5, decimals: 1 }),
        },
        code: (block) => `чекати ${block.seconds}`,
    },
};

export const BLOCK_TYPES = Object.keys(blockDefinitions);
