/**
 * Змінні програми з блоків. Правила імен — ті самі, що в парсера й валідатора;
 * повторне «створити» та невідому змінну перевіряє саме ядро під час запуску.
 */
import { ERROR_MESSAGES } from '../../../js/modules/constants.js';
import { isValidParserIdentifier, normalizeParserIdentifier } from '../../../js/modules/parserCoreUtils.js';
import { RESERVED_NAMES } from '../../../js/modules/semanticValidator.js';
import { DEFAULT_VARIABLE, blockDefinitions } from '../data/blocks.js';
import { childLists } from './program.js';
import { renameInValue } from './values.js';

/** @returns {{ name: string, error: string }} error порожній, якщо назва підходить */
export function checkVariableName(raw) {
    const name = normalizeParserIdentifier((typeof raw === 'string' ? raw : '').normalize('NFC').trim());
    let error = '';
    if (!name) error = 'Напиши назву змінної.';
    else if (!isValidParserIdentifier(name)) error = ERROR_MESSAGES.VARIABLE_NAME_INVALID(name);
    else if (RESERVED_NAMES.has(name)) error = ERROR_MESSAGES.VARIABLE_NAME_RESERVED(name);
    return { name, error };
}

/** Усі блоки в порядку рядків коду. */
function* eachBlock(list) {
    for (const block of list) {
        yield block;
        for (const child of childLists(block)) yield* eachBlock(child.list);
    }
}

const nameKeyOf = (block) => Object.entries(blockDefinitions[block.type].fields)
    .find(([, field]) => field.kind === 'name')?.[0];

/**
 * Блоки, що стоять вище від блока id. Гілка «якщо» не стоїть вище від гілки «інакше»:
 * виконується лише одна з них. Після умови видно блоки обох гілок, як у валідаторі.
 */
function blocksAbove(list, id) {
    const above = [];
    for (const block of list) {
        if (block.id === id) return { above, found: true };
        above.push(block);
        const branches = childLists(block).map((child) => blocksAbove(child.list, id));
        const own = branches.find((branch) => branch.found);
        if (own) return { above: [...above, ...own.above], found: true };
        branches.forEach((branch) => above.push(...branch.above));
    }
    return { above, found: false };
}

/** Імена, які отримують значення вище від блока id (або в усій програмі); найближче — останнє. */
export function variablesAbove(program, id = null) {
    const names = new Set();
    for (const block of blocksAbove(program, id).above) {
        const key = nameKeyOf(block);
        if (!key) continue;
        names.delete(block[key]);
        names.add(block[key]);
    }
    return [...names];
}

function rename(block, from, to) {
    for (const [key, field] of Object.entries(blockDefinitions[block.type].fields)) {
        if (field.kind === 'name' && block[key] === from) block[key] = to;
        else if (field.kind === 'number' || field.kind === 'condition') block[key] = renameInValue(block[key], from, to);
    }
}

/** Щойно доданий блок: «створити» отримує вільну назву, «=» та умова — найближчу змінну вище. */
export function nameNewBlock(program, block) {
    const key = nameKeyOf(block);
    let name = variablesAbove(program, block.id).at(-1) ?? DEFAULT_VARIABLE;
    if (blockDefinitions[block.type].fields[key]?.declares) {
        const taken = new Set([...eachBlock(program)].filter((other) => other !== block).map((other) => other[nameKeyOf(other)]));
        name = DEFAULT_VARIABLE;
        for (let number = 2; taken.has(name); number += 1) name = `${DEFAULT_VARIABLE}${number}`;
    }
    rename(block, DEFAULT_VARIABLE, name);
}

/**
 * Нова назва в блоці «створити» переходить і в блоки, що користуються змінною,
 * — якщо зрозуміло, про яку змінну мова: її створено один раз і назва вільна.
 */
export function renameVariable(program, block, to) {
    const key = nameKeyOf(block);
    const from = block[key];
    const blocks = [...eachBlock(program)];
    const creators = blocks.filter((other) => blockDefinitions[other.type].fields[nameKeyOf(other)]?.declares
        && other[nameKeyOf(other)] === from);
    const isFree = !variablesAbove(program).includes(to);
    if (creators.length === 1 && isFree) blocks.forEach((other) => rename(other, from, to));
    else block[key] = to;
}
