// Turns typical typing mistakes into advice a child can follow.
// Used only when the code is already wrong: correct programs never get here.
import { RESERVED_NAMES } from './semanticValidator.js';
import { isKnownKeyName } from './keyNames.js';
import { findWrongAlphabet, stripQuotes, suggestCommand } from './wordHints.js';

const NUMBER_TOKEN = /^(?:\d+\.?\d*|\.\d+)$/;
const NUMBER_NAMES = new Set(['модуль', 'abs', 'корінь', 'sqrt', 'випадково', 'random', 'кут']);
const NOT_STATEMENTS = new Set([...NUMBER_NAMES, 'не', 'клавіша', 'key', 'край', 'edge', 'в', 'to']);
const COMMANDS = [...RESERVED_NAMES].filter((name) => !NOT_STATEMENTS.has(name));
const COMMANDS_WITH_NUMBER = new Set([
    'вперед', 'forward', 'назад', 'backward', 'праворуч', 'right', 'ліворуч', 'left', 'товщина', 'thickness',
    'повторити', 'повтори', 'repeat', 'чекати', 'пауза', 'wait', 'перейти', 'goto',
]);
const NUMBER_WORDS = new Map(Object.entries({
    'нуль': 0, 'один': 1, 'два': 2, 'три': 3, 'чотири': 4, "п'ять": 5, 'п’ять': 5, 'шість': 6, 'сім': 7,
    'вісім': 8, "дев'ять": 9, 'дев’ять': 9, 'десять': 10, 'двадцять': 20, 'тридцять': 30, 'сорок': 40,
    "п'ятдесят": 50, 'п’ятдесят': 50, 'сто': 100, 'двісті': 200, 'триста': 300, 'тисяча': 1000,
}));

export function isCommandWord(token) {
    const word = String(token ?? '').toLowerCase();
    return RESERVED_NAMES.has(word) && !NUMBER_NAMES.has(word);
}

// True when a value or condition is missing and the commands start right away.
export function isValueMissing(tokens, index) {
    let next = index;
    while (tokens[next] === '(') next++;
    return next >= tokens.length || tokens[next] === ')' || isCommandWord(tokens[next]);
}

export function collectDeclaredNames(tokens) {
    const functions = new Map();
    const values = new Set();
    for (let i = 0; i < tokens.length; i++) {
        const word = tokens[i].toLowerCase();
        if (tokens[i + 1] === '=') values.add(word);
        if ((word === 'створити' || word === 'create') && tokens[i + 2] === '(') {
            const params = [];
            for (let j = i + 3; j < tokens.length && tokens[j] !== ')' && tokens[j] !== '('; j++) {
                if (tokens[j] !== ',') params.push(tokens[j].toLowerCase());
            }
            params.forEach((param) => values.add(param));
            functions.set(tokens[i + 1].toLowerCase(), params);
        }
    }
    return { functions, values };
}

export function createParserHints({ createError, getDeclaredNames }) {
    const errorAt = (tokenMeta, index, messageKey, ...params) => {
        const error = createError(messageKey, ...params);
        const place = tokenMeta?.[index];
        if (place) {
            error.line = place.line;
            error.column = place.column;
            error.token = place.token;
        }
        return error;
    };

    const describeWord = (tokens, tokenMeta, index) => {
        const token = tokens[index];
        const word = token.toLowerCase();
        const { functions } = getDeclaredNames();

        if (functions.has(word)) {
            if (tokens[index + 1] === '(') return null;
            const args = functions.get(word).map((param, position) => {
                const value = tokens[index + 1 + position];
                return NUMBER_TOKEN.test(value ?? '') ? value : param;
            });
            return errorAt(tokenMeta, index, 'FUNCTION_CALL_NEEDS_PARENS', `${token}(${args.join(', ')})`);
        }

        const glued = /^(\p{L}+)(\d+)$/u.exec(token);
        if (glued && COMMANDS_WITH_NUMBER.has(glued[1].toLowerCase())) {
            return errorAt(tokenMeta, index, 'SPACE_EXPECTED', `${glued[1]} ${glued[2]}`);
        }

        const alphabet = findWrongAlphabet(token, (name) => COMMANDS.includes(name) || functions.has(name));
        if (alphabet) {
            return errorAt(tokenMeta, index, 'WRONG_ALPHABET', alphabet.fixed, alphabet.letter, alphabet.isLatin);
        }

        const suggestion = suggestCommand(word, [...COMMANDS, ...functions.keys()]);
        return suggestion && suggestion !== word
            ? errorAt(tokenMeta, index, 'UNKNOWN_COMMAND', token, suggestion)
            : null;
    };

    return {
        describeWord,

        // The statement at `index` cannot be a command.
        describeStatement(tokens, tokenMeta, index) {
            const token = tokens[index];
            const previous = tokenMeta?.[index - 1];
            const here = tokenMeta?.[index];
            const next = tokenMeta?.[index + 1];
            if (
                token === ',' && NUMBER_TOKEN.test(tokens[index - 1] ?? '') && NUMBER_TOKEN.test(tokens[index + 1] ?? '')
                && previous && next && previous.line === here.line && next.line === here.line
                && previous.column + previous.token.length === here.column && next.column === here.column + 1
            ) {
                return errorAt(tokenMeta, index, 'DECIMAL_COMMA', `${tokens[index - 1]}.${tokens[index + 1]}`);
            }
            if (!/^[\p{L}_]/u.test(token)) return errorAt(tokenMeta, index, 'EXTRA_SYMBOL', token);
            return describeWord(tokens, tokenMeta, index)
                || errorAt(tokenMeta, index, 'UNKNOWN_COMMAND', token);
        },

        // A number was expected at `index`. Returns null when the token may be a variable.
        describeNumberProblem(tokens, tokenMeta, index) {
            const token = tokens[index];
            if (token === undefined) return null;
            if (isCommandWord(token)) return errorAt(tokenMeta, index - 1, 'NUMBER_EXPECTED', tokens[index - 1]);

            const word = token.toLowerCase();
            if (NUMBER_WORDS.has(word) && !getDeclaredNames().values.has(word)) {
                return errorAt(tokenMeta, index, 'NUMBER_IN_DIGITS', NUMBER_WORDS.get(word));
            }
            if (/^\d/.test(token)) {
                const zeros = token.replace(/[oо]/giu, '0');
                const digits = NUMBER_TOKEN.test(zeros) ? zeros : /^\d+(?:\.\d+)?/.exec(token)[0];
                return errorAt(tokenMeta, index, 'NUMBER_MALFORMED', token, digits);
            }
            return null;
        },

        describeKeyProblem(tokens, tokenMeta, index) {
            const token = tokens[index];
            if (/^".*"$/.test(token ?? '')) {
                const name = token.slice(1, -1);
                return isKnownKeyName(name) ? null : errorAt(tokenMeta, index, 'UNKNOWN_KEY', name);
            }
            const name = /^[()]?$/.test(token ?? '') ? '' : stripQuotes(token);
            return errorAt(tokenMeta, Math.min(index, tokens.length - 1), 'KEY_NEEDS_QUOTES', name || 'вгору');
        },

        describeComparisonProblem(tokens, tokenMeta, operatorIndex) {
            if (['=', '!='].includes(tokens[operatorIndex])) {
                return tokens[operatorIndex + 1] === '='
                    ? errorAt(tokenMeta, operatorIndex, 'DOUBLE_EQUALS', tokens[operatorIndex])
                    : null;
            }
            return createError('CONDITION_EXPECT_COMPARISON');
        },
    };
}
