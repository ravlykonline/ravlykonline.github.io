/**
 * Змінні програми з блоків. Правила імен — ті самі, що в парсера й валідатора;
 * повторне «створити» та невідому змінну перевіряє саме ядро під час запуску.
 */
import { ERROR_MESSAGES } from '../../../js/modules/constants.js';
import { isValidParserIdentifier, normalizeParserIdentifier } from '../../../js/modules/parserCoreUtils.js';
import { RESERVED_NAMES } from '../../../js/modules/semanticValidator.js';
import { DEFAULT_VARIABLE, blockDefinitions } from '../data/blocks.js';
import { childLists, functionAround } from './program.js';
import { mentionsName, renameInValue } from './values.js';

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
export function* eachBlock(list) {
    for (const block of list) {
        yield block;
        for (const child of childLists(block)) yield* eachBlock(child.list);
    }
}

const isFunction = (block) => block.type === 'function';

/**
 * Блоки однієї області видимості. Цикли й умови ділять її з програмою, а тіло функції
 * має власну, тож у вкладені функції не заходимо.
 */
export function* scopeBlocks(list) {
    for (const block of list) {
        yield block;
        if (isFunction(block)) continue;
        for (const child of childLists(block)) yield* scopeBlocks(child.list);
    }
}

const nameKeyOf = (block) => Object.entries(blockDefinitions[block.type].fields)
    .find(([, field]) => field.kind === 'name')?.[0];

/** Змінна, якій блок дає значення («створити» чи «=»), або undefined. */
const assignedName = (block) => block[nameKeyOf(block)];

export const createsVariable = (block) => Boolean(blockDefinitions[block.type].fields[nameKeyOf(block)]?.declares);

/**
 * Блоки тієї самої області видимості, що стоять вище від блока id. Гілка «якщо» не стоїть
 * вище від гілки «інакше»: виконується лише одна з них. Після умови видно блоки обох гілок,
 * як у валідаторі.
 */
function blocksAbove(list, id) {
    const above = [];
    for (const block of list) {
        if (block.id === id) return { above, found: true };
        if (isFunction(block)) continue;
        above.push(block);
        const branches = childLists(block).map((child) => blocksAbove(child.list, id));
        const own = branches.find((branch) => branch.found);
        if (own) return { above: [...above, ...own.above], found: true };
        branches.forEach((branch) => above.push(...branch.above));
    }
    return { above, found: false };
}

/**
 * Імена, які отримують значення вище від блока id (або в усій програмі поза функціями);
 * найближче — останнє. У функції це ще й її параметри та всі змінні програми: функцію
 * можна викликати й після тих, що створені нижче від неї.
 */
export function variablesAbove(program, id = null) {
    const owner = functionAround(program, id);
    const outer = owner ? [...variablesAbove(program), ...owner.params] : [];
    const own = blocksAbove(owner ? owner.blocks : program, id).above.map(assignedName).filter(Boolean);
    const all = [...outer, ...own];
    return all.filter((name, index) => all.lastIndexOf(name) === index);
}

const hasValue = (field) => field.kind === 'number' || field.kind === 'condition';

export function renameInBlock(block, from, to) {
    for (const [key, field] of Object.entries(blockDefinitions[block.type].fields)) {
        if (field.kind === 'name' && block[key] === from) block[key] = to;
        else if (hasValue(field)) block[key] = renameInValue(block[key], from, to);
        else if (field.kind === 'args') block[key] = block[key].map((value) => renameInValue(value, from, to));
    }
}

/** Чи блок читає або змінює змінну з такою назвою. */
export const mentionsVariable = (block, name) => assignedName(block) === name
    || Object.entries(blockDefinitions[block.type].fields).some(([key, field]) => (field.kind === 'args'
        ? block[key].some((value) => mentionsName(value, name))
        : hasValue(field) && mentionsName(block[key], name)));

/** base, base2, base3… — перша назва, якої ще немає серед змінних, функцій і параметрів. */
export function freeName(program, block, base, reserved = []) {
    const taken = new Set([...eachBlock(program)].filter((other) => other !== block)
        .flatMap((other) => (isFunction(other) ? [other.name, ...other.params] : [assignedName(other)])).concat(reserved));
    let name = base;
    for (let number = 2; taken.has(name); number += 1) name = `${base}${number}`;
    return name;
}

/** Щойно доданий блок: «створити» отримує вільну назву, «=» та умова — найближчу змінну вище. */
export function nameNewBlock(program, block) {
    const name = createsVariable(block)
        ? freeName(program, block, DEFAULT_VARIABLE)
        : variablesAbove(program, block.id).at(-1) ?? DEFAULT_VARIABLE;
    renameInBlock(block, DEFAULT_VARIABLE, name);
}

/**
 * Нова назва в блоці «створити» переходить і в блоки, що користуються змінною, — якщо
 * зрозуміло, про яку змінну мова: її створено один раз і назва вільна. Змінною програми
 * користуються й функції, які не мають своєї з такою самою назвою.
 */
export function renameVariable(program, block, to) {
    const key = nameKeyOf(block);
    const from = block[key];
    const owner = functionAround(program, block.id);
    const own = [...scopeBlocks(owner ? owner.blocks : program)];
    const creates = (blocks, name) => blocks.filter((other) => createsVariable(other) && assignedName(other) === name);
    const users = owner ? [] : [...eachBlock(program)].filter(isFunction)
        .map(({ params, blocks }) => ({ params, blocks: [...scopeBlocks(blocks)] }))
        .filter(({ params, blocks }) => !params.includes(from) && creates(blocks, from).length === 0
            && blocks.some((other) => mentionsVariable(other, from)));
    const scopes = [{ params: owner?.params ?? [], blocks: own }, ...users];
    const isOnly = creates(own, from).length === 1 && !owner?.params.includes(from);
    const isTaken = scopes.some(({ params, blocks }) => params.includes(to)
            || blocks.some((other) => assignedName(other) === to))
        // Локальна змінна не має перекрити змінну програми, якою функція вже користується.
        || (owner && variablesAbove(program).includes(to) && own.some((other) => mentionsVariable(other, to)));
    if (isOnly && !isTaken) scopes.forEach((scope) => scope.blocks.forEach((other) => renameInBlock(other, from, to)));
    else block[key] = to;
}
