/**
 * Чисті функції моделі блоків (без DOM).
 * Блок: { id, type, ...значення полів, ...вкладені списки (core/program.js) }.
 */
import { ARGUMENT_FIELD, RANDOM, VALUE_FIELD, blockDefinitions } from '../data/blocks.js';
import { COMPARISONS, OPERATORS, isExpression } from './values.js';
import { checkFunctionName, checkParamName } from './functions.js';
import { checkVariableName } from './variables.js';

function definitionOf(type) {
    const definition = blockDefinitions[type];
    if (!definition) throw new Error(`Невідомий тип блока: ${type}`);
    return definition;
}

/** Знак із таблиці. Масив ['+'] як ключ теж підійшов би, тому перевіряємо й тип. */
const isSign = (table, op) => typeof op === 'string' && Object.hasOwn(table, op);

/** Вкладене значення: відомі види вузлів, імена за правилами мови, решта — числа. */
function normalizeExpression(value) {
    if (!isExpression(value)) return normalizeFieldValue(VALUE_FIELD, value);
    if (value.kind === 'angle') return { kind: 'angle' };
    if (value.kind === 'var') {
        const { name, error } = checkVariableName(value.name);
        return error ? VALUE_FIELD.default : { kind: 'var', name };
    }
    if (value.kind === 'random') {
        return { kind: 'random', from: normalizeExpression(value.from), to: normalizeExpression(value.to) };
    }
    if (value.kind === 'op' && isSign(OPERATORS, value.op)) {
        const { op, left, right } = value;
        return { kind: 'op', op, left: normalizeExpression(left), right: normalizeExpression(right) };
    }
    return VALUE_FIELD.default;
}

function normalizeCondition(field, value) {
    if (value?.kind === 'edge') return { kind: 'edge' };
    if (value?.kind === 'empty') return { kind: 'empty' };
    if (value?.kind === 'not') {
        return { kind: 'not', condition: normalizeCondition({ default: { kind: 'empty' } }, value.condition) };
    }
    if (value?.kind !== 'compare' || !isSign(COMPARISONS, value.op)) return field.default;
    const { op, left, right } = value;
    return { kind: 'compare', op, left: normalizeExpression(left), right: normalizeExpression(right) };
}

/**
 * Зводить введене значення поля до допустимого. Усе незрозуміле стає
 * значенням за замовчуванням, тож у код не потрапляє довільний текст.
 */
export function normalizeFieldValue(field, raw) {
    if (field.kind === 'name') {
        if (field.allowEmpty && raw === '') return '';
        const { name, error } = checkVariableName(raw);
        return error ? field.default : name;
    }
    if (field.kind === 'signature' || field.kind === 'function') {
        const { name, error } = checkFunctionName(raw);
        return error ? field.default : name;
    }
    if (field.kind === 'params') {
        const names = (Array.isArray(raw) ? raw : []).map(checkParamName).filter(({ error }) => !error);
        return [...new Set(names.map(({ name }) => name))];
    }
    if (field.kind === 'args') {
        return (Array.isArray(raw) ? raw : []).map((value) => (
            isExpression(value) ? normalizeExpression(value) : normalizeFieldValue(ARGUMENT_FIELD, value)));
    }
    if (field.kind === 'condition') return normalizeCondition(field, raw);
    if (field.kind === 'number' && isExpression(raw)) {
        return field.literal ? field.default : normalizeExpression(raw);
    }
    const text = (isExpression(raw) ? '' : String(raw ?? '')).trim().toLowerCase();
    if (field.allowRandom && text === RANDOM) return RANDOM;
    if (field.kind === 'color') {
        return field.options.includes(text) ? text : field.default;
    }
    const parsed = Number(text.replace(',', '.'));
    if (text === '' || !Number.isFinite(parsed)) return field.default;
    const factor = 10 ** field.decimals;
    const rounded = Math.round(parsed * factor) / factor;
    const clamped = Math.max(field.min, Math.min(field.max, rounded));
    return clamped === 0 ? 0 : clamped; // без «-0»
}

/** Новий блок зі значеннями за замовчуванням, поверх яких накладено `values`. */
export function createBlock(type, id, values = {}) {
    const definition = definitionOf(type);
    const block = { id, type };
    for (const [key, field] of Object.entries(definition.fields)) {
        block[key] = normalizeFieldValue(field, values[key] ?? field.default);
    }
    for (const { key } of definition.lists ?? []) block[key] = values[key] ?? [];
    return block;
}
