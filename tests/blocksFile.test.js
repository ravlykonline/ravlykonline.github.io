import assert from 'node:assert/strict';
import { MAX_CODE_LENGTH_CHARS, MAX_EXPRESSION_DEPTH, MAX_PARSE_DEPTH } from '../js/modules/constants.js';
import { RavlykParser } from '../js/modules/ravlykParser.js';
import { createBlock } from '../blocks/js/core/blockTree.js';
import { buildProgramCode } from '../blocks/js/core/codegen.js';
import { FILE_ERRORS, FILE_VERSION, MAX_FILE_BYTES, programLimitError, readProgram, serializeProgram } from '../blocks/js/core/programFile.js';
import { COMPARISONS, OPERATORS } from '../blocks/js/core/values.js';
import { BLOCK_TYPES, blockDefinitions } from '../blocks/js/data/blocks.js';
import { programFileName } from '../blocks/js/ui/files.js';
import { runTest } from './testUtils.js';

const codeOf = (program) => buildProgramCode(program).code;
const fileWith = (program, extra = {}) => JSON.stringify({ format: 'ravlyk-blocks', version: 1, program, ...extra });
const variable = (name) => ({ kind: 'var', name });
const nest = (depth, wrap, inner) => Array.from({ length: depth }).reduce(wrap, inner);

let nextId = 1;
const make = (type, values) => createBlock(type, nextId++, values);

runTest('blocks edits: check length and both branches even with an unfinished condition', () => {
    const draft = make('while', { condition: { kind: 'empty' } });
    const nested = nest(MAX_PARSE_DEPTH, (elseBlocks) => [make('if_else', { elseBlocks })], []);
    assert.equal(programLimitError([draft, ...nested]), '');
    assert.equal(programLimitError([draft, make('repeat', { blocks: nested })]), FILE_ERRORS.TOO_DEEP);
    const distance = nest(4, (value) => ({ kind: 'op', op: '+', left: value, right: value }), 10);
    const long = Array.from({ length: 120 }, () => make('forward', { distance }));
    assert.equal(programLimitError(long), FILE_ERRORS.TOO_LARGE);
    assert.equal(programLimitError([]), '');
});

const collectIds = (list) => list.flatMap((block) => [
    block.id, ...collectIds(block.blocks ?? []), ...collectIds(block.elseBlocks ?? []),
]);

/** Відкрита програма має той самий код і той самий текст файлу. */
function assertRoundTrip(program) {
    const text = serializeProgram(program);
    const opened = readProgram(text, 100);
    assert.equal(opened.error, undefined);
    assert.equal(opened.corrected, false);
    assert.equal(codeOf(opened.program), codeOf(program));
    assert.equal(serializeProgram(opened.program), text);
    const ids = collectIds(opened.program);
    assert.equal(new Set(ids).size, ids.length);
    assert.equal(Math.min(...ids), 100);
    assert.equal(Math.max(...ids) + 1, opened.nextId);
}

runTest('blocks file: every block survives saving, also inside every nested list', () => {
    for (const type of BLOCK_TYPES) assertRoundTrip([make(type)]);
    for (const outer of BLOCK_TYPES.filter((type) => blockDefinitions[type].lists)) {
        for (const { key } of blockDefinitions[outer].lists) {
            assertRoundTrip([make(outer, { [key]: BLOCK_TYPES.map((type) => make(type)) })]);
        }
    }
});

runTest('blocks file: every kind of value survives saving', () => {
    assertRoundTrip([
        make('while', { condition: { kind: 'not', condition: { kind: 'empty' } } }),
        make('change', { value: { kind: 'angle' } }),
        make('change', { name: '' }),
    ]);
    const random = { kind: 'random', from: -5, to: variable('крок') };
    for (const op of Object.keys(OPERATORS)) {
        const value = { kind: 'op', op, left: random, right: { kind: 'op', op: '-', left: 1.25, right: -3 } };
        assertRoundTrip([make('create', { name: 'моя_довжина2', value }), make('goto', { x: value, y: -20 })]);
    }
    for (const op of Object.keys(COMPARISONS)) {
        assertRoundTrip([make('while', { condition: { kind: 'compare', op, left: random, right: 0 } })]);
    }
    assertRoundTrip([make('forward', { distance: 'випадково' }), make('color', { color: 'випадково' })]);
});

runTest('blocks file: a version 1 file keeps opening', () => {
    const text = '{"format":"ravlyk-blocks","version":1,"program":['
        + '{"type":"create","name":"крок","value":10},'
        + '{"type":"while","condition":{"kind":"compare","op":"<","left":{"kind":"var","name":"крок"},"right":50},"blocks":['
        + '{"type":"forward","distance":{"kind":"var","name":"крок"}},'
        + '{"type":"if_else","condition":{"kind":"edge"},"blocks":[{"type":"stop"}],"elseBlocks":[{"type":"right","angle":90}]},'
        + '{"type":"assign","name":"крок","value":{"kind":"op","op":"+","left":{"kind":"var","name":"крок"},"right":10}}]}]}';
    const { program, corrected } = readProgram(text);
    assert.equal(corrected, false);
    assert.equal(codeOf(program), [
        'створити крок = 10', 'поки крок < 50 (', '  вперед крок', '  якщо край (', '    стоп',
        '  ) інакше (', '    праворуч 90', '  )', '  крок = крок + 10', ')',
    ].join('\n'));
});

runTest('blocks file: files that are not a program are refused with a clear reason', () => {
    const cases = [
        ['', 'NOT_A_PROGRAM'], ['вперед 50', 'NOT_A_PROGRAM'], ['null', 'NOT_A_PROGRAM'], ['[]', 'NOT_A_PROGRAM'],
        ['{"program":[]}', 'NOT_A_PROGRAM'],
        ['['.repeat(200000), 'NOT_A_PROGRAM'],
        [fileWith([], { version: FILE_VERSION + 1 }), 'NEWER'],
        [fileWith([], { version: '1' }), 'DAMAGED'], [fileWith([], { version: 0 }), 'DAMAGED'],
        [fileWith([]), 'EMPTY'],
        [fileWith(undefined), 'DAMAGED'], [fileWith({ length: 1 }), 'DAMAGED'],
        [fileWith([null]), 'DAMAGED'], [fileWith([[]]), 'DAMAGED'], [fileWith(['forward']), 'DAMAGED'],
        ...['невідомий', '__proto__', 'constructor', 'toString', 7, ['forward'], null]
            .map((type) => [fileWith([{ type: 'home' }, { type }]), 'DAMAGED']),
        [fileWith([{ type: 'repeat', count: 2, blocks: [{ type: 'eval' }] }]), 'DAMAGED'],
        [fileWith([{ type: 'repeat', count: 2, blocks: 'вперед' }]), 'DAMAGED'],
        [fileWith([{ type: 'if_else', condition: { kind: 'edge' }, blocks: [] }]), 'DAMAGED'],
    ];
    for (const [text, key] of cases) {
        assert.deepEqual(readProgram(text), { error: FILE_ERRORS[key] }, text.slice(0, 80));
    }
});

runTest('blocks file: unknown fields are dropped and wrong values replaced, never passed to the code', () => {
    const extra = readProgram('{"format":"ravlyk-blocks","version":1,"program":['
        + '{"type":"forward","distance":30,"id":7,"onclick":"x","__proto__":{"blocks":[1],"polluted":1}}]}');
    assert.deepEqual(extra, { program: [{ id: 1, type: 'forward', distance: 30 }], nextId: 2, corrected: false });
    assert.equal({}.polluted, undefined);

    const awkward = { toString: 1, valueOf: 1 };
    const bad = [
        { type: 'forward', distance: '50\nочистити' }, { type: 'forward', distance: 1e6 }, { type: 'forward' },
        { type: 'forward', distance: { kind: 'constructor' } }, { type: 'forward', distance: [] },
        { type: 'forward', distance: { kind: 'op', op: 'toString', left: 1, right: 2 } },
        { type: 'forward', distance: { kind: 'op', op: ['+'], left: 1, right: 2 } },
        { type: 'if', condition: { kind: 'compare', op: ['='], left: 1, right: 2 }, blocks: [] },
        { type: 'forward', distance: variable('а) вперед 1') }, { type: 'forward', distance: variable(awkward) },
        { type: 'color', color: awkward }, { type: 'color', color: 'red' },
        ...['повторити', '1а', 'а б', '', null, awkward, ['а']].map((name) => ({ type: 'create', name, value: 1 })),
        { type: 'thickness', size: variable('а') },
        { type: 'if', condition: awkward, blocks: [] }, { type: 'if', condition: 'край', blocks: [] },
    ];
    for (const data of bad) {
        const { program, corrected } = readProgram(fileWith([data]));
        assert.equal(corrected, true, JSON.stringify(data));
        assert.deepEqual(program, [createBlock(data.type, 1, { ...program[0] })]);
        assert.equal(codeOf(program).split('\n').length, blockDefinitions[data.type].lists ? 2 : 1);
    }
});

runTest('blocks file: nesting, size and length stop at the limits of the language', () => {
    const loops = (depth) => [nest(depth, (inner) => ({ type: 'repeat', count: 1, blocks: [inner] }), { type: 'home' })];
    const deepest = readProgram(fileWith(loops(MAX_PARSE_DEPTH)));
    assert.equal(deepest.error, undefined);
    new RavlykParser().parseCodeToAst(codeOf(deepest.program));
    assert.equal(readProgram(fileWith(loops(MAX_PARSE_DEPTH + 1))).error, FILE_ERRORS.TOO_DEEP);
    const hostile = (type, open, close) => `{"format":"ravlyk-blocks","version":1,"program":[{"type":"${type}",`
        + `${open.repeat(9000)}1${close.repeat(9000)}}]}`;
    assert.equal(readProgram(hostile('repeat', '"count":1,"blocks":[{"type":"repeat",', '}]').replace(',1}', '}')).error, FILE_ERRORS.TOO_DEEP);

    // Кожен рівень — дужки, а в кінці ще й від'ємне число: найгірший випадок для парсера.
    const deep = (depth) => [{
        type: 'forward', distance: nest(depth, (right) => ({ kind: 'op', op: '-', left: 1, right }), -1),
    }];
    const longest = readProgram(fileWith(deep(MAX_EXPRESSION_DEPTH - 2)));
    assert.equal(longest.error, undefined);
    new RavlykParser().parseCodeToAst(codeOf(longest.program));
    assert.equal(readProgram(fileWith(deep(MAX_EXPRESSION_DEPTH - 1))).error, FILE_ERRORS.VALUE_TOO_DEEP);
    assert.equal(readProgram(hostile('forward', '"distance":{', '}').replace('{1}', '{}')).error, FILE_ERRORS.VALUE_TOO_DEEP);

    // «додому» з відступом і новим рядком — 9 символів.
    const many = (count) => fileWith([{ type: 'while', condition: { kind: 'edge' }, blocks: Array(count).fill({ type: 'home' }) }]);
    const fits = Math.floor((MAX_CODE_LENGTH_CHARS - 20) / 9);
    assert.equal(readProgram(many(fits)).error, undefined);
    assert.equal(readProgram(many(fits + 10)).error, FILE_ERRORS.TOO_LARGE);

    // Найщільніша програма, що вміщується за довжиною, ще не перевищує й MAX_AST_NODES.
    const sum = nest(90, (left) => ({ kind: 'op', op: '+', left, right: 1 }), 1);
    const dense = (count) => Array(count).fill({ type: 'forward', distance: sum });
    assert.equal(readProgram(fileWith(dense(27))).error, undefined);
    assert.equal(readProgram(fileWith(dense(28))).error, FILE_ERRORS.TOO_LARGE);
});

runTest('blocks file: the largest allowed program is far below the file size limit', () => {
    const count = Math.floor(MAX_CODE_LENGTH_CHARS / 5);
    const text = serializeProgram(Array.from({ length: count }, () => make('stop')));
    const sums = nest(90, (left) => ({ kind: 'op', op: '+', left, right: 1 }), 1);
    const dense = serializeProgram(Array.from({ length: 27 }, () => make('forward', { distance: sums })));
    for (const file of [text, dense]) assert.ok(new TextEncoder().encode(file).length < MAX_FILE_BYTES / 2);
});

runTest('blocks file: an unfinished program opens, so that it can be fixed', () => {
    assertRoundTrip([make('stop'), make('assign', { name: 'невідома' }), make('create'), make('create')]);
});

runTest('blocks file: the name is Ukrainian and has the date', () => {
    assert.equal(programFileName(new Date(2027, 0, 5, 9, 7)), 'равлик-блоки-2027-01-05-09-07.json');
});
