/**
 * Файл програми: JSON { format, version, program }. Блок у файлі має ті самі назви полів
 * і вкладених списків, що й у редакторі, але без id: під час відкриття їх призначають заново.
 *
 * FILE_VERSION збільшуй, коли редактор починає зберігати те, чого старий не прочитає (новий
 * блок, поле чи вид значення). Файли попередніх версій мають відкриватися завжди.
 *
 * Файл — недовірений ввід: звідси беруться лише відомі поля, і кожне проходить createBlock.
 */
import {
    MAX_CODE_LENGTH_CHARS, MAX_EXPRESSION_DEPTH, MAX_PARSE_DEPTH,
} from '../../../js/modules/constants.js';
import { RavlykParser } from '../../../js/modules/ravlykParser.js';
import { blockDefinitions } from '../data/blocks.js';
import { createBlock } from './blockTree.js';
import { buildProgramCode } from './codegen.js';
import { fitCalls } from './functions.js';
import { childLists } from './program.js';

const FILE_FORMAT = 'ravlyk-blocks';
export const FILE_VERSION = 3; // 3 — «змінити на», кут, заперечення й порожня умова

/** Найдовша дозволена програма (MAX_CODE_LENGTH_CHARS) займає в кілька разів менше. */
export const MAX_FILE_BYTES = 512 * 1024;

export const FILE_ERRORS = Object.freeze({
    NOT_A_PROGRAM: 'Це не програма з блоків. Обери файл .json, збережений у редакторі «РАВЛИК Блоки».',
    DAMAGED: 'Файл пошкоджено, тому відкрити його не вдалося.',
    NEWER: 'Цей файл збережено в новішій версії редактора. Онови сторінку й спробуй ще раз.',
    EMPTY: 'У файлі немає жодного блока.',
    TOO_LARGE: 'Програма завелика. Зроби її коротшою, наприклад за допомогою «повторити».',
    TOO_DEEP: `Забагато блоків один в одному. Можна не більше ніж ${MAX_PARSE_DEPTH} рівнів.`,
    VALUE_TOO_DEEP: 'У блоці надто довгий вираз. Розбий його на кілька змінних.',
});

/** Обмеження самої мови, які видно лише після розбору коду. */
const LIMIT_ERRORS = {
    AST_TOO_LARGE: FILE_ERRORS.TOO_LARGE,
    EXPRESSION_NESTING_TOO_DEEP: FILE_ERRORS.VALUE_TOO_DEEP,
    NESTING_TOO_DEEP: FILE_ERRORS.TOO_DEEP,
};

class FileError extends Error {}

const isObject = (value) => typeof value === 'object' && value !== null;

function blockToData(block) {
    const { fields, lists = [] } = blockDefinitions[block.type];
    const data = { type: block.type };
    for (const key of Object.keys(fields)) data[key] = block[key];
    for (const { key } of lists) data[key] = block[key].map(blockToData);
    return data;
}

/** Текст файлу. Однакові програми дають однаковий текст, тож за ним видно незбережені зміни. */
export function serializeProgram(program) {
    return JSON.stringify({ format: FILE_FORMAT, version: FILE_VERSION, program: program.map(blockToData) });
}

function checkValueDepth(value, depth = 1) {
    if (depth >= MAX_EXPRESSION_DEPTH) throw new FileError(FILE_ERRORS.VALUE_TOO_DEEP);
    if (isObject(value)) Object.values(value).forEach((child) => checkValueDepth(child, depth + 1));
}

/** Чи збереглося у файлі те саме значення, яке прийняв редактор. */
const isSame = (accepted, raw) => (isObject(accepted)
    ? isObject(raw) && accepted.length === raw.length && Object.keys(accepted).every((key) => isSame(accepted[key], raw[key]))
    : accepted === raw);

function readBlocks(list, state, depth = 0) {
    if (!Array.isArray(list)) throw new FileError(FILE_ERRORS.DAMAGED);
    if (depth > MAX_PARSE_DEPTH) throw new FileError(FILE_ERRORS.TOO_DEEP);
    return list.map((data) => {
        if (typeof data?.type !== 'string' || !Object.hasOwn(blockDefinitions, data.type)) throw new FileError(FILE_ERRORS.DAMAGED);
        const { fields, lists = [] } = blockDefinitions[data.type];
        const id = state.nextId;
        state.nextId += 1;
        const values = {};
        for (const key of Object.keys(fields)) {
            checkValueDepth(data[key]);
            values[key] = data[key];
        }
        for (const { key } of lists) values[key] = readBlocks(data[key], state, depth + 1);
        const block = createBlock(data.type, id, values);
        if (Object.keys(fields).some((key) => !isSame(block[key], data[key]))) state.corrected = true;
        return block;
    });
}

function checkLanguageLimits(program) {
    const { code } = buildProgramCode(program);
    if (code.length > MAX_CODE_LENGTH_CHARS) throw new FileError(FILE_ERRORS.TOO_LARGE);
    try {
        new RavlykParser().parseCodeToAst(code);
    } catch (error) {
        // Недописану програму (скажімо, без «створити») відкриваємо: її можна виправити.
        if (Object.hasOwn(LIMIT_ERRORS, error.messageKey)) throw new FileError(LIMIT_ERRORS[error.messageKey]);
    }
}

// Порожня умова може зупинити парсер до найглибшої гілки. Перевіряємо
// структуру незалежно від того, чи можна вже виконати програму.
export function programLimitError(program) {
    function tooDeep(list, depth) {
        return depth > MAX_PARSE_DEPTH || list.some((block) =>
            childLists(block).some((child) => tooDeep(child.list, depth + 1)));
    }
    if (tooDeep(program, 0)) return FILE_ERRORS.TOO_DEEP;
    try {
        checkLanguageLimits(program);
        return '';
    } catch (error) {
        if (error instanceof FileError) return error.message;
        throw error;
    }
}

function parseFile(text) {
    let file;
    try {
        file = JSON.parse(text);
    } catch {
        throw new FileError(FILE_ERRORS.NOT_A_PROGRAM);
    }
    if (!isObject(file) || file.format !== FILE_FORMAT) throw new FileError(FILE_ERRORS.NOT_A_PROGRAM);
    if (!Number.isInteger(file.version) || file.version < 1) throw new FileError(FILE_ERRORS.DAMAGED);
    if (file.version > FILE_VERSION) throw new FileError(FILE_ERRORS.NEWER);
    return file.program;
}

/**
 * Читає текст файлу. Блоки отримують id від firstId.
 * @returns {{ program: object[], nextId: number, corrected: boolean } | { error: string }}
 *   corrected — частину непридатних значень замінено на звичайні.
 */
export function readProgram(text, firstId = 1) {
    try {
        const state = { nextId: firstId, corrected: false };
        const program = readBlocks(parseFile(text), state);
        if (program.length === 0) throw new FileError(FILE_ERRORS.EMPTY);
        checkLanguageLimits(program);
        // Лише після перевірки довжини: інакше ворожий файл міг би змусити додати мільйони значень.
        if (fitCalls(program)) {
            state.corrected = true;
            checkLanguageLimits(program);
        }
        return { program, ...state };
    } catch (error) {
        return { error: error instanceof FileError ? error.message : FILE_ERRORS.DAMAGED };
    }
}
