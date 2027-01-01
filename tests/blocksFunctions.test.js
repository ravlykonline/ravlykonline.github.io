import assert from 'node:assert/strict';
import { RavlykError, RavlykParser } from '../js/modules/ravlykParser.js';
import { createAstRuntime } from '../js/modules/interpreterAstRuntime.js';
import { attachAstErrorLocation, evalAstNumberExpression } from '../js/modules/interpreterAstEval.js';
import { evaluateAstCondition } from '../js/modules/interpreterConditions.js';
import { Environment } from '../js/modules/environment.js';
import {
    MAX_CODE_LENGTH_CHARS, MAX_COMMAND_QUEUE_LENGTH, MAX_RECURSION_DEPTH, MAX_REPEATS_IN_LOOP,
} from '../js/modules/constants.js';
import { createBlock } from '../blocks/js/core/blockTree.js';
import { buildProgramCode } from '../blocks/js/core/codegen.js';
import {
    checkFunction, chooseFunction, prepareNewBlock, updateFunction,
} from '../blocks/js/core/functions.js';
import * as tree from '../blocks/js/core/program.js';
import { FILE_ERRORS, FILE_VERSION, readProgram, serializeProgram } from '../blocks/js/core/programFile.js';
import { guaranteedVariablesAbove, renameVariable, variableRenameError, variablesAbove } from '../blocks/js/core/variables.js';
import { runTest } from './testUtils.js';

const parse = (code) => new RavlykParser().parseCodeToAst(code);
const codeOf = (program) => buildProgramCode(program).code;
const variable = (name) => ({ kind: 'var', name });
const op = (left, sign, right) => ({ kind: 'op', op: sign, left, right });
const compare = (left, sign, right) => ({ kind: 'compare', op: sign, left, right });

let nextId = 1;
const make = (type, values) => createBlock(type, nextId++, values);
const forward = (distance) => make('forward', { distance });
const create = (name, value = 1) => make('create', { name, value });
const assign = (name, value) => make('assign', { name, value });
const fn = (name, params, ...blocks) => make('function', { name, params, blocks });
const call = (name, ...args) => make('call', { name, args });

/** Виконує блоки справжнім парсером, валідатором і runtime; повертає довжини «вперед». */
function run(program) {
    const distances = [];
    const runtime = createAstRuntime({
        programAst: parse(codeOf(program)),
        EnvironmentCtor: Environment,
        RavlykErrorCtor: RavlykError,
        maxRecursionDepth: MAX_RECURSION_DEPTH,
        maxRepeatsInLoop: MAX_REPEATS_IN_LOOP,
        maxCommandQueueLength: MAX_COMMAND_QUEUE_LENGTH,
        maxAstSteps: MAX_COMMAND_QUEUE_LENGTH,
        evalAstNumberExpression,
        evaluateCondition: (condition, env) => evaluateAstCondition(condition, {
            evalAstNumberExpression, env, isAtCanvasEdge: () => false, pressedKeys: new Set(),
        }),
        attachAstErrorLocation,
    });
    for (let step = runtime.step(); step; step = runtime.step()) {
        distances.push(evalAstNumberExpression(step.stmt.distance, step.env));
    }
    return distances;
}

/** Блок, на який вказує помилка ядра. */
function blockOfError(program, messageKey) {
    try {
        run(program);
    } catch (error) {
        assert.equal(error.messageKey, messageKey, error.message);
        return buildProgramCode(program).blockIdByLine.get(error.line);
    }
    return assert.fail('no error');
}

/** Зміна у вікні функції: перевірка й застосування. params — [назва, номер до зміни | null]. */
function edit(program, block, name, params) {
    const result = checkFunction(program, block, { name, params: params.map(([param, from]) => ({ name: param, from })) });
    if (!result.error) updateFunction(program, block, result);
    return result;
}

runTest('blocks functions: several parameters, every kind of value, a call above the declaration', () => {
    const program = [
        create('а', 7),
        call('пара', op(variable('а'), '*', 2), -5),
        fn('пара', ['ширина', 'висота'], forward(variable('ширина')), forward(variable('висота'))),
        call('пара', { kind: 'random', from: 3, to: 3 }, op(1, '-', op(2, '-', 3))),
        fn('без', [], call('пара', 1, 2)),
        call('без'),
    ];
    assert.match(codeOf(program), /^створити пара\(ширина, висота\) \($/m);
    assert.match(codeOf(program), /^пара\(випадково\(3, 3\), 1 - \(2 - 3\)\)$/m);
    assert.deepEqual(run(program), [14, -5, 3, 2, 1, 2]);
});

runTest('blocks functions: recursion ends with a condition and is explained without one', () => {
    const next = call('спіраль', op(variable('крок'), '-', 10));
    const program = [
        fn('спіраль', ['крок'], make('if', { condition: compare(variable('крок'), '>', 0), blocks: [forward(variable('крок')), next] })),
        call('спіраль', 30),
    ];
    assert.deepEqual(run(program), [30, 20, 10]);

    const inner = call('а');
    assert.equal(blockOfError([call('а'), fn('а', [], inner)], 'TOO_MANY_NESTED_REPEATS'), inner.id);
});

runTest('blocks functions: a mistake points at its own block', () => {
    const lost = call('зникла', 5);
    assert.equal(blockOfError([make('home'), fn('а', [], lost)], 'UNKNOWN_COMMAND'), lost.id);
    const empty = fn('порожня', []);
    assert.equal(blockOfError([make('home'), empty], 'FUNCTION_BODY_EMPTY'), empty.id);
    const unknown = forward(variable('невідома'));
    assert.equal(blockOfError([fn('а', [], forward(1), unknown), call('а')], 'UNDEFINED_VARIABLE'), unknown.id);
    const stop = make('stop');
    assert.equal(blockOfError([fn('а', [], stop), make('repeat', { blocks: [call('а')] })], 'BREAK_OUTSIDE_LOOP'), stop.id);
    const endless = make('while', { condition: compare(1, '<', 2), blocks: [assign('б', 1)] });
    const id = blockOfError([fn('а', [], endless), call('а')], 'COMMAND_QUEUE_OVERFLOW');
    assert.equal(tree.whileAround([fn('а', [], endless)], id).id, endless.id);
});

runTest('blocks functions: the loop around a function is not the loop of its body', () => {
    const inside = forward(1);
    const body = fn('а', [], make('repeat', { blocks: [inside] }));
    const loop = make('while', { blocks: [body] });
    assert.equal(tree.whileAround([loop], inside.id), null);
    assert.equal(tree.whileAround([loop], body.id), null);
    assert.equal(tree.functionAround([loop], inside.id), body);
    assert.equal(tree.functionAround([loop], body.id), null);
    assert.equal(tree.whileAround([loop], undefined), null);
});

runTest('blocks functions: the body sees parameters and program variables, the program sees neither', () => {
    const first = forward(1);
    const last = forward(1);
    const after = forward(1);
    const program = [
        create('верх'),
        fn('а', ['п', 'к'], first, make('repeat', { blocks: [create('локальна')] }), last),
        after,
        create('низ'),
        fn('б', ['інший'], create('чужа')),
    ];
    assert.deepEqual(variablesAbove(program, first.id), ['верх', 'низ', 'п', 'к']);
    assert.deepEqual(guaranteedVariablesAbove(program, first.id), ['п', 'к']);
    assert.deepEqual(variablesAbove(program, last.id), ['верх', 'низ', 'п', 'к', 'локальна']);
    assert.deepEqual(variablesAbove(program, after.id), ['верх']);
    assert.deepEqual(variablesAbove(program), ['верх', 'низ']);
});

runTest('blocks functions: scopes agree with the validator and runtime', () => {
    // Однакові локальні назви в різних функціях і в програмі — не помилка.
    const program = [
        create('н', 1),
        fn('а', ['п'], create('н', 2), assign('н', op(variable('н'), '+', variable('п'))), forward(variable('н'))),
        fn('б', ['н'], forward(variable('н'))),
        fn('д', [], assign('н', 100)),
        call('а', 5), call('б', 9), forward(variable('н')), call('д'), forward(variable('н')),
    ];
    assert.deepEqual(run(program), [7, 9, 1, 100]);
    const again = create('п');
    assert.equal(blockOfError([fn('а', ['п'], again)], 'VARIABLE_ALREADY_DECLARED'), again.id);
    assert.throws(() => run([fn('а', [], create('л'), forward(1)), call('а'), forward(variable('л'))]), { messageKey: 'UNDEFINED_VARIABLE' });
});

runTest('blocks functions: renaming a variable stays in its scope', () => {
    const outer = create('н', 1);
    const local = create('н', 2);
    const build = () => [
        outer,
        fn('своя', [], local, forward(variable('н'))),
        fn('параметр', ['н'], forward(variable('н'))),
        fn('спільна', [], forward(variable('н'))),
        call('своя'), call('параметр', variable('н')), call('спільна'),
    ];
    const program = build();
    const expected = run(program);
    renameVariable(program, outer, 'довжина');
    assert.equal(codeOf(program), [
        'створити довжина = 1',
        'створити своя() (', '  створити н = 2', '  вперед н', ')',
        'створити параметр(н) (', '  вперед н', ')',
        'створити спільна() (', '  вперед довжина', ')',
        'своя()', 'параметр(довжина)', 'спільна()',
    ].join('\n'));
    assert.deepEqual(run(program), expected);
    renameVariable(program, local, 'л');
    assert.match(codeOf(program), /створити л = 2\n {2}вперед л\n/);
    assert.deepEqual(run(program), expected);
});

runTest('blocks functions: a renamed variable is never mixed with a parameter or a program variable', () => {
    const outer = create('а', 1);
    const captured = [outer, fn('ф', ['б'], forward(variable('а')))];
    renameVariable(captured, outer, 'б');
    assert.equal(outer.name, 'а');
    assert.match(codeOf(captured), /вперед а/);

    const local = create('л', 2);
    const shadowed = [create('а', 1), fn('ф', [], local, forward(variable('л')), forward(variable('а')))];
    renameVariable(shadowed, local, 'а');
    assert.equal(local.name, 'л');
    assert.match(codeOf(shadowed), /вперед л\n {2}вперед а/);
});

runTest('blocks functions: renaming cannot capture a write or a caller parameter', () => {
    for (const program of [
        [create('а', 10), fn('ф', [], assign('б', 99)), call('ф'), forward(variable('а'))],
        [create('а', 10), fn('ф', [], forward(variable('а'))), fn('коло', ['б'], call('ф')), call('коло', 70)],
    ]) {
        const before = codeOf(program);
        assert.deepEqual(run(program), [10]);
        assert.ok(variableRenameError(program, program[0], 'б'));
        renameVariable(program, program[0], 'б');
        assert.equal(codeOf(program), before);
        renameVariable(program, program[0], 'відстань');
        assert.equal(program[0].name, 'відстань');
        assert.deepEqual(run(program), [10]);
    }
});

runTest('blocks functions: explicit local declarations shadow outer variables, assignments follow the call chain', () => {
    const program = [create('а', 10), fn('зміна', [], assign('а', 30)),
        fn('своя', [], create('а', 20), call('зміна'), forward(variable('а'))),
        call('своя'), forward(variable('а'))];
    assert.deepEqual(run(program), [30, 10]);
    const local = program[2].blocks[0];
    assert.match(variableRenameError(program, local, 'б'), /параметр/);
    renameVariable(program, local, 'б');
    assert.deepEqual(run(program), [30, 10]);
});

runTest('blocks functions: renaming a function and its parameters updates every call', () => {
    const recursive = call('стара', variable('а'), 2);
    const block = fn('стара', ['а', 'б'], forward(op(variable('а'), '+', variable('б'))), make('if', { blocks: [recursive] }));
    const other = fn('інша', ['а'], forward(variable('а')), call('стара', variable('а'), 4));
    const program = [create('х', 1), call('стара', variable('х'), 20), block, other, call('інша', 3)];
    const expected = run(program);

    // Параметри міняються назвами, але не місцями.
    assert.equal(edit(program, block, ' Нова ', [['б', 0], ['а', 1]]).error, undefined);
    assert.equal(codeOf([block]).split('\n').slice(0, 2).join('\n'), 'створити нова(б, а) (\n  вперед б + а');
    assert.match(codeOf(program), /^нова\(х, 20\)$/m);
    assert.match(codeOf([other]), /створити інша\(а\) \(\n {2}вперед а\n {2}нова\(а, 4\)/);
    assert.deepEqual(recursive.args, [variable('б'), 2]);
    assert.deepEqual(run(program), expected);
});

runTest('blocks functions: values stay with their parameter when the list changes', () => {
    const block = fn('ф', ['а', 'б', 'г'], forward(variable('г')));
    const user = call('ф', 1, variable('х'), 3);
    const program = [block, user];
    edit(program, block, 'ф', [['а', 0], ['г', 2], ['новий', null]]);
    assert.deepEqual(user.args, [1, 3, 50]);
    // Вилучили й додали знову з тією самою назвою — значення не губиться.
    edit(program, block, 'ф', [['новий', 2], ['г', null]]);
    assert.deepEqual(user.args, [50, 3]);
    edit(program, block, 'ф', []);
    assert.deepEqual(user.args, []);
    // Перейменований параметр не зливається з вилученим, яким тіло ще користується.
    const pair = fn('пара', ['а', 'б'], forward(variable('а')), forward(variable('б')));
    assert.equal(edit([pair], pair, 'пара', [['а', 1]]).at, 0);
    assert.deepEqual(pair.params, ['а', 'б']);
});

runTest('blocks functions: a wrong name is explained by the rules of the language', () => {
    const block = fn('ф', ['а', 'б'], create('л'), forward(variable('зовнішня')));
    const program = [create('вище'), block, fn('друга', [], create('далі')), create('нижче')];
    const cases = [
        ['', [], 'name', /Напиши назву функції/], ['повторити', [], 'name', /зайнята командою/],
        ['а б', [], 'name', /не підходить/], ['друга', [], 'name', /вже існує/],
        ...['вище', 'нижче', 'далі', 'л'].map((name) => [name, [], 'name', /як змінна/]),
        ['ф', [['', 0]], 0, /параметра/], ['ф', [['а', 0], ['край', 1]], 1, /вбудованої команди/],
        ['ф', [['а', 0], ['А', 1]], 1, /двічі/], ['ф', [['1', 0]], 0, /не підходить/],
        ['ф', [['л', 0]], 0, /вже є змінна/], ['ф', [['л', null]], 0, /вже є змінна/],
        ['ф', [['зовнішня', 0]], 0, /вже є змінна/],
    ];
    const before = codeOf(program);
    for (const [name, params, at, message] of cases) {
        const result = edit(program, block, name, params);
        assert.equal(result.at, at, `${name} ${JSON.stringify(params)}`);
        assert.match(result.error, message);
    }
    assert.equal(codeOf(program), before);
    // Перевірка назви збігається з валідатором: локальна змінна функції, що стоїть вище, не заважає.
    const free = [fn('перша', ['п'], create('н'), forward(1)), fn('ф', [], forward(1))];
    assert.equal(edit(free, free[1], 'н', []).error, undefined);
    assert.equal(edit(free, free[1], 'п', []).error, undefined);
    parse(codeOf(free));
});

runTest('blocks functions: a new block is ready to use', () => {
    const program = [];
    const add = (type, slot) => {
        const block = make(type);
        tree.insertAt(program, [block], slot);
        prepareNewBlock(program, block);
        return block;
    };
    const orphan = add('call');
    assert.equal(orphan.name, 'фігура');
    const first = add('function');
    assert.equal(first.name, 'фігура');
    edit(program, first, 'фігура', [['розмір', null]]);
    assert.deepEqual(orphan.args, [50]);
    const second = add('function');
    assert.equal(second.name, 'фігура2');
    // У тілі функції виклик бере іншу функцію, а не саму себе.
    assert.equal(add('call', { parentId: second.id }).name, 'фігура');
    assert.equal(add('call', { parentId: first.id }).name, 'фігура2');
    // Нова команда зі змінною в тілі бере параметр.
    const loop = add('while', { parentId: first.id });
    assert.deepEqual(loop.condition.left, variable('розмір'));
    // Виклик вилученої функції не втрачає значень через нову функцію.
    const kept = call('фігура3', 7);
    program.push(kept);
    assert.equal(add('function').name, 'фігура4');
    assert.deepEqual(kept.args, [7]);
    chooseFunction(program, orphan, 'фігура2');
    assert.deepEqual(orphan.args, []);
});

runTest('blocks file: a version 2 file keeps opening', () => {
    const text = '{"format":"ravlyk-blocks","version":2,"program":['
        + '{"type":"function","name":"квадрат","params":["сторона"],"blocks":['
        + '{"type":"repeat","count":4,"blocks":[{"type":"forward","distance":{"kind":"var","name":"сторона"}},{"type":"right","angle":90}]}]},'
        + '{"type":"call","name":"квадрат","args":[{"kind":"op","op":"+","left":10,"right":5}]},'
        + '{"type":"call","name":"квадрат","args":[-2.5]}]}';
    const { program, corrected } = readProgram(text);
    assert.equal(corrected, false);
    assert.equal(codeOf(program), [
        'створити квадрат(сторона) (', '  повторити 4 (', '    вперед сторона', '    праворуч 90', '  )', ')',
        'квадрат(10 + 5)', 'квадрат(-2.5)',
    ].join('\n'));
    assert.deepEqual(JSON.parse(serializeProgram(program)), { ...JSON.parse(text), version: FILE_VERSION });
});

runTest('blocks file: hostile functions and calls are corrected or refused', () => {
    const open = (...program) => readProgram(JSON.stringify({ format: 'ravlyk-blocks', version: 2, program }));
    const fnData = (extra) => ({ type: 'function', name: 'ф', params: [], blocks: [{ type: 'home' }], ...extra });
    const callData = (args, name = 'ф') => ({ type: 'call', name, args });
    const corrected = [
        [[fnData({ name: 'а() (\nочистити' })], 'створити фігура() ('],
        [[fnData({ name: 'повторити' })], 'створити фігура() ('], [[fnData({ name: { toString: 1 } })], 'створити фігура() ('],
        [[fnData({ params: 'аб' })], 'створити ф() ('], [[fnData({ params: undefined })], 'створити ф() ('],
        [[fnData({ params: { 0: 'а', length: 1 } })], 'створити ф() ('],
        [[fnData({ params: ['а', 'А', 'край', 'б) (', null, ['в'], 'г'] })], 'створити ф(а, г) ('],
        [[callData([], 'x(1)\nх')], 'фігура()'], [[callData('1, 2')], 'ф()'],
        [[callData(['1)\nочистити', 1e9, { kind: 'var', name: 'а)' }, null])], 'ф(50, 10000, 10, 50)'],
        [[callData([1, 2, 3]), fnData({ params: ['а'] })], 'ф(1)'], [[callData([1]), fnData({ params: ['а', 'б'] })], 'ф(1, 50)'],
    ];
    for (const [program, line] of corrected) {
        const opened = open(...program);
        assert.equal(opened.corrected, true, JSON.stringify(program));
        assert.equal(codeOf(opened.program).split('\n')[0], line);
    }
    // Виклик без функції та дві однакові функції — недописана програма: її відкриваємо як є.
    for (const program of [[callData([1, 2])], [fnData({}), fnData({})]]) assert.equal(open(...program).corrected, false);
    assert.deepEqual(open(fnData({ blocks: undefined })), { error: FILE_ERRORS.DAMAGED });
    // Мова дозволяє оголошувати функцію всередині інших блоків.
    const nested = open({ type: 'repeat', count: 2, blocks: [fnData({}), callData([])] });
    assert.equal(nested.corrected, false);
    parse(codeOf(nested.program));

    // Багато параметрів і багато порожніх викликів разом не розростаються.
    const letters = [...'абвгдежзийклмнопрстуфхцчшщ'];
    const names = letters.flatMap((a) => letters.map((b) => `_${a}${b}`));
    const started = Date.now();
    assert.deepEqual(open(fnData({ params: names }), ...Array(1500).fill(callData([]))), { error: FILE_ERRORS.TOO_LARGE });
    assert.deepEqual(open(fnData({ params: Array(60000).fill('а') }), callData(Array(MAX_CODE_LENGTH_CHARS).fill(1))), { error: FILE_ERRORS.TOO_LARGE });
    assert.ok(Date.now() - started < 3000);
});

runTest('blocks functions: a parameter cannot be renamed when a called function would see it', () => {
    let id = 9000;
    const block = (type, values) => createBlock(type, id++, values);
    const variable = (name) => ({ kind: 'var', name });
    const line = block('function', { name: 'лінія', params: [], blocks: [block('forward', { distance: variable('крок') })] });
    const figure = block('function', {
        name: 'фігура', params: ['розмір'],
        blocks: [block('call', { name: 'лінія', args: [] }), block('forward', { distance: variable('розмір') })],
    });
    const program = [block('create', { name: 'крок', value: 10 }), line, figure, block('call', { name: 'фігура', args: [90] })];
    const rename = (name) => checkFunction(program, figure, { name: 'фігура', params: [{ name, from: 0 }] });
    assert.match(rename('крок').error, /інше значення/);
    assert.equal(rename('крок').at, 0);
    assert.equal(rename('довжина').error, undefined);
});

runTest('blocks variables: a local rename does not touch the outer variable read above it', () => {
    let id = 9100;
    const block = (type, values) => createBlock(type, id++, values);
    const read = () => block('forward', { distance: { kind: 'var', name: 'крок' } });
    const local = block('create', { name: 'крок', value: 5 });
    const figure = block('function', { name: 'фігура', params: [], blocks: [read(), local, read()] });
    const program = [block('create', { name: 'крок', value: 100 }), figure, block('call', { name: 'фігура', args: [] })];
    assert.match(variableRenameError(program, local, 'довжина'), /інша змінна/);
    figure.blocks.shift();
    assert.equal(variableRenameError(program, local, 'довжина'), '');
});
