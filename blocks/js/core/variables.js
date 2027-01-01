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
function blocksAbove(list, id, guaranteed = false) {
    const above = [];
    for (const block of list) {
        if (block.id === id) return { above, found: true };
        if (isFunction(block)) continue;
        above.push(block);
        const branches = childLists(block).map((child) => blocksAbove(child.list, id, guaranteed));
        const own = branches.find((branch) => branch.found);
        if (own) return { above: [...above, ...own.above], found: true };
        if (!guaranteed) branches.forEach((branch) => above.push(...branch.above));
        else if (block.type === 'if_else') {
            // Після розгалуження можна покластися лише на присвоєння в обох гілках.
            const names = new Set(branches[1].above.map(assignedName).filter(Boolean));
            above.push(...branches[0].above.filter((item) => names.has(assignedName(item))));
        }
    }
    return { above, found: false };
}

/**
 * Імена, які отримують значення вище від блока id (або в усій програмі поза функціями);
 * найближче — останнє. У функції це ще й її параметри та всі змінні програми: функцію
 * можна викликати й після тих, що створені нижче від неї.
 */
function availableNames(program, id, guaranteed) {
    const owner = functionAround(program, id);
    const outer = owner && !guaranteed ? variablesAbove(program) : [];
    const own = blocksAbove(owner ? owner.blocks : program, id, guaranteed).above;
    const names = new Set([...outer, ...(owner?.params ?? [])]);
    for (const block of own) {
        const name = assignedName(block);
        if (!name || (block.type === 'change' && !names.has(name))) continue;
        names.delete(name);
        names.add(name);
    }
    return [...names];
}

export const variablesAbove = (program, id = null) => availableNames(program, id, false);

/** Цикл може не початися, а функцію можуть викликати ще до створення зовнішньої змінної. */
export const guaranteedVariablesAbove = (program, id = null) => availableNames(program, id, true);

/** Підсвічування гнізд однієї змінної за один обхід, без пошуку від початку
 * для кожного поля. Гілки незалежні, після них ім’я можливе в обох випадках. */
export function variableTargets(program, name) {
    const targets = new Set();
    const global = variablesAbove(program).includes(name);
    function visit(list, available) {
        for (const block of list) {
            if (isFunction(block)) {
                visit(block.blocks, global || block.params.includes(name));
                continue;
            }
            if (available) targets.add(block.id);
            if (block.type !== 'change' && assignedName(block) === name) available = true;
            const branches = childLists(block).map((child) => visit(child.list, available));
            if (branches.some(Boolean)) available = true;
        }
        return available;
    }
    visit(program, false);
    return targets;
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
    if (!assignedName(block) && block.type !== 'while') return;
    const nearest = createsVariable(block) ? null : guaranteedVariablesAbove(program, block.id).at(-1);
    if (!nearest && block.type === 'while') {
        block.condition = { kind: 'empty' };
        return;
    }
    if (!nearest && block.type === 'change') {
        block.name = '';
        return;
    }
    renameInBlock(block, DEFAULT_VARIABLE, nearest ?? freeName(program, block, DEFAULT_VARIABLE));
}

// Середовище виклику має батьком середовище того, хто викликав функцію.
// Навіть проміжна функція може підмінити ім’я, якого сама не читає.
function callerConflict(functions, users, from, to, owner) {
    const callers = new Map();
    for (const fn of functions) {
        for (const block of fn.blocks) {
            if (block.type !== 'call') continue;
            if (!callers.has(block.name)) callers.set(block.name, new Set());
            callers.get(block.name).add(fn);
        }
    }
    const pending = new Set(users);
    for (const fn of pending) {
        for (const caller of callers.get(fn.name) ?? []) {
            if (owner) {
                if (caller.name === owner.name) return true;
            } else if (caller.params.includes(from) || caller.params.includes(to)
                || caller.blocks.some((item) => createsVariable(item) && [from, to].includes(item.name))) return true;
            pending.add(caller);
        }
    }
    return false;
}

const functionScopes = (program) => [...eachBlock(program)].filter(isFunction)
    .map(({ name, params, blocks }) => ({ name, params, blocks: [...scopeBlocks(blocks)] }));

const usesOuter = ({ params, blocks }, name) => !params.includes(name)
    && !blocks.some((other) => createsVariable(other) && assignedName(other) === name)
    && blocks.some((other) => mentionsVariable(other, name));

const CALLER_CONFLICT = 'Після перейменування функція може отримати інше значення. Передай число через параметр або обери іншу назву.';

/** Параметр функції fn бачать і функції, які вона викликає: нова назва може змінити їхній малюнок. */
export function paramRenameError(program, fn, from, to) {
    const functions = functionScopes(program);
    const users = functions.filter((other) => usesOuter(other, from) || usesOuter(other, to));
    return callerConflict(functions, users, from, to, fn) ? CALLER_CONFLICT : '';
}

/**
 * Нова назва в блоці «створити» переходить і в блоки, що користуються змінною, — якщо
 * зрозуміло, про яку змінну мова: її створено один раз і назва вільна. Змінною програми
 * користуються й функції, які не мають своєї з такою самою назвою.
 */
function planRename(program, block, to) {
    const key = nameKeyOf(block);
    const from = block[key];
    if (from === to) return { targets: [] };
    if ([...eachBlock(program)].some((other) => isFunction(other) && other.name === to)) {
        return { error: ERROR_MESSAGES.VARIABLE_NAME_CONFLICT_FUNCTION(to) };
    }
    const owner = functionAround(program, block.id);
    const own = [...scopeBlocks(owner ? owner.blocks : program)];
    const creates = (blocks, name) => blocks.filter((other) => createsVariable(other) && assignedName(other) === name);
    const functions = functionScopes(program);
    const users = functions.filter((fn) => usesOuter(fn, from) || (owner && usesOuter(fn, to)));
    const scopes = [{ params: owner?.params ?? [], blocks: own }, ...(owner ? [] : users)];
    const isOnly = creates(own, from).length === 1 && !owner?.params.includes(from);
    const isTaken = scopes.some(({ params, blocks }) => params.includes(to)
            || blocks.some((other) => assignedName(other) === to))
        // Локальна змінна не має перекрити змінну програми, якою функція вже користується.
        || (owner && variablesAbove(program).includes(to) && own.some((other) => mentionsVariable(other, to)))
        // Звичайне «б = 99» почне змінювати перейменовану зовнішню змінну.
        || (!owner && functions.some((fn) => usesOuter(fn, to)));
    if (isTaken) return { error: `Змінна «${to}» уже існує. Обери іншу назву.` };
    if (callerConflict(functions, users, from, to, owner)) {
        return { error: CALLER_CONFLICT };
    }
    // До «створити» та сама назва у функції означає змінну програми: її перейменовувати не можна.
    if (owner && isOnly && blocksAbove(owner.blocks, block.id).above.some((other) => mentionsVariable(other, from))) {
        return { error: `Вище в цій функції «${from}» — інша змінна. Спочатку зміни назву в тих блоках.` };
    }
    return { targets: isOnly ? scopes.flatMap((scope) => scope.blocks) : null };
}

export const variableRenameError = (program, block, to) => planRename(program, block, to).error ?? '';

export function renameVariable(program, block, to) {
    const { error, targets } = planRename(program, block, to);
    if (error) return;
    const from = block.name;
    if (targets) targets.forEach((other) => renameInBlock(other, from, to));
    else block.name = to; // Дубль у завантаженій програмі: виправляємо лише це оголошення.
}
