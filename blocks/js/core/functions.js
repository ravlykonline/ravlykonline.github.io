/**
 * Функції програми з блоків (чисті функції, без DOM). Правила назв — ті самі, що в парсера
 * й валідатора. Виклик пов'язаний із функцією назвою, як і в коді, а значення — місцем:
 * call.args[i] належить параметру params[i].
 */
import { ERROR_MESSAGES } from '../../../js/modules/constants.js';
import { isValidParserIdentifier, normalizeParserIdentifier } from '../../../js/modules/parserCoreUtils.js';
import { RESERVED_NAMES } from '../../../js/modules/semanticValidator.js';
import { ARGUMENT_FIELD, DEFAULT_FUNCTION } from '../data/blocks.js';
import { childLists, functionAround } from './program.js';
import {
    createsVariable, eachBlock, freeName, mentionsVariable, nameNewBlock, paramRenameError, renameInBlock, scopeBlocks,
} from './variables.js';

const isCall = (block) => block.type === 'call';

/** Усі функції в порядку коду, зокрема оголошені всередині інших блоків: мова це дозволяє. */
export const listFunctions = (program) => [...eachBlock(program)].filter((block) => block.type === 'function');

export const functionNamed = (program, name) => listFunctions(program).find((block) => block.name === name) ?? null;

function checkName(raw, empty, invalidKey, reservedKey) {
    const name = normalizeParserIdentifier((typeof raw === 'string' ? raw : '').normalize('NFC').trim());
    let error = '';
    if (!name) error = empty;
    else if (!isValidParserIdentifier(name)) error = ERROR_MESSAGES[invalidKey](name);
    else if (RESERVED_NAMES.has(name)) error = ERROR_MESSAGES[reservedKey](name);
    return { name, error };
}

/** @returns {{ name: string, error: string }} error порожній, якщо назва підходить */
export const checkFunctionName = (raw) => checkName(
    raw, 'Напиши назву функції.', 'FUNCTION_NAME_INVALID', 'FUNCTION_NAME_RESERVED',
);
export const checkParamName = (raw) => checkName(
    raw, 'Напиши назву параметра або вилучи його.', 'FUNCTION_PARAM_INVALID', 'FUNCTION_PARAM_RESERVED',
);

/**
 * Чи зіткнеться назва функції зі змінною. Як у валідаторі: заважає «створити» вище
 * в тій самій області видимості або будь-де нижче від функції.
 */
function conflictsWithVariable(program, fn, name) {
    let declared = false;
    const visit = (list, vars) => list.some((block) => {
        if (block === fn) {
            if (vars.has(name)) return true;
            declared = true;
        }
        if (block.type === 'function') return visit(block.blocks, new Set(block.params));
        if (createsVariable(block)) {
            if (declared && block.name === name) return true;
            vars.add(block.name);
        }
        return childLists(block).some((child) => visit(child.list, vars));
    });
    return visit(program, new Set());
}

/**
 * Перевіряє нову назву й параметри функції.
 * @param draft {{ name: string, params: { name: string, from: number | null }[] }}
 *   from — номер параметра до зміни, null — параметр новий
 * @returns {{ name, params } | { error: string, at: 'name' | number }}
 */
export function checkFunction(program, fn, draft) {
    const { name, error } = checkFunctionName(draft.name);
    const fail = (message, at) => ({ error: message, at });
    if (error) return fail(error, 'name');
    if (name !== fn.name) {
        if (functionNamed(program, name)) return fail(ERROR_MESSAGES.FUNCTION_ALREADY_EXISTS(name), 'name');
        if (conflictsWithVariable(program, fn, name)) return fail(ERROR_MESSAGES.FUNCTION_NAME_CONFLICT_VARIABLE(name), 'name');
    }
    const params = [];
    const body = [...scopeBlocks(fn.blocks)];
    for (const [index, param] of draft.params.entries()) {
        const checked = checkParamName(param.name);
        if (checked.error) return fail(checked.error, index);
        if (params.some((other) => other.name === checked.name)) return fail(ERROR_MESSAGES.FUNCTION_PARAM_DUPLICATE(checked.name), index);
        // Перейменований параметр не має злитися з іншою змінною, якою користується тіло.
        // Назва вилученого параметра теж зайнята, поки він є в тілі; решта старих перейменовуються разом.
        const old = fn.params.indexOf(checked.name);
        const isOld = old !== -1 && (param.from === null || draft.params.some(({ from }) => from === old));
        const isMixed = !isOld && body.some((block) => (createsVariable(block) && block.name === checked.name)
            || (param.from !== null && mentionsVariable(block, checked.name)));
        if (isMixed) return fail(`У функції вже є змінна «${checked.name}». Обери іншу назву для параметра.`, index);
        const before = param.from === null ? checked.name : fn.params[param.from];
        const renameError = before === checked.name ? '' : paramRenameError(program, fn, before, checked.name);
        if (renameError) return fail(renameError, index);
        params.push({ name: checked.name, from: param.from });
    }
    return { name, params };
}

const callsOf = (program, name) => [...eachBlock(program)].filter((block) => isCall(block) && block.name === name);

/** Рівно стільки значень, скільки параметрів: зайві відпадають, нові — звичайні. */
const fitArguments = (args, count) => Array.from({ length: count }, (_, index) => args[index] ?? ARGUMENT_FIELD.default);

/**
 * Узгоджує кількість значень у викликах із параметрами функцій.
 * @returns чи довелося щось змінити
 */
export function fitCalls(program) {
    const counts = new Map(listFunctions(program).reverse().map((fn) => [fn.name, fn.params.length]));
    let changed = false;
    for (const block of eachBlock(program)) {
        const count = isCall(block) ? counts.get(block.name) : undefined;
        if (count === undefined || count === block.args.length) continue;
        block.args = fitArguments(block.args, count);
        changed = true;
    }
    return changed;
}

/** Застосовує перевірені назву й параметри (checkFunction) до функції та всіх її викликів. */
export function updateFunction(program, fn, { name, params }) {
    // Вилучений і доданий знову параметр із тією самою назвою — той самий параметр.
    const kept = new Set(params.map((param) => param.from));
    const origins = params.map(({ name: paramName, from }) => {
        const old = fn.params.indexOf(paramName);
        return from ?? (kept.has(old) ? -1 : old);
    });
    // Дві однакові функції бувають лише в програмі з помилкою: чий тоді виклик, невідомо.
    const isOnly = listFunctions(program).filter((other) => other.name === fn.name).length === 1;
    for (const call of isOnly ? callsOf(program, fn.name) : []) {
        call.args = origins.map((origin) => call.args[origin] ?? ARGUMENT_FIELD.default);
        call.name = name;
    }
    const renamed = params.map((param, index) => [fn.params[origins[index]], param.name])
        .filter(([from, to]) => from !== undefined && from !== to);
    // Через тимчасові назви, щоб параметри могли й помінятися назвами.
    for (const block of scopeBlocks(fn.blocks)) {
        renamed.forEach(([from], index) => renameInBlock(block, from, `#${index}`));
        renamed.forEach(([, to], index) => renameInBlock(block, `#${index}`, to));
    }
    fn.name = name;
    fn.params = params.map((param) => param.name);
    fitCalls(program);
}

/** Інша функція у блоці виклику; уже введені значення лишаються на своїх місцях. */
export function chooseFunction(program, call, name) {
    call.name = name;
    fitCalls(program);
}

/**
 * Щойно доданий блок: функція отримує вільну назву, виклик — функцію, у тілі якої він
 * не стоїть (виклик самої себе без умови не має кінця), решта — див. nameNewBlock.
 */
export function prepareNewBlock(program, block) {
    if (block.type === 'function') {
        // Нова функція ще не має параметрів, тож виклики вилученої функції втратили б свої значення.
        const orphans = [...eachBlock(program)].filter((other) => isCall(other) && other.args.length).map((other) => other.name);
        block.name = freeName(program, block, DEFAULT_FUNCTION, orphans);
        fitCalls(program);
    } else if (isCall(block)) {
        const functions = listFunctions(program);
        const around = functionAround(program, block.id);
        const fn = functions.findLast((other) => other !== around) ?? around;
        if (fn) chooseFunction(program, block, fn.name);
    } else {
        nameNewBlock(program, block);
    }
}
