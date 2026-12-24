/**
 * Чисті функції моделі блоків (без DOM).
 * Блок: { id, type, ...значення полів, blocks? }.
 */
import { RANDOM, blockDefinitions } from '../data/blocks.js';

function definitionOf(type) {
    const definition = blockDefinitions[type];
    if (!definition) throw new Error(`Невідомий тип блока: ${type}`);
    return definition;
}

/**
 * Зводить введене значення поля до допустимого. Усе незрозуміле стає
 * значенням за замовчуванням, тож у код не потрапляє довільний текст.
 */
export function normalizeFieldValue(field, raw) {
    const text = String(raw ?? '').trim().toLowerCase();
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
    if (definition.container) block.blocks = values.blocks ?? [];
    return block;
}
