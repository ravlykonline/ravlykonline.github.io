import assert from 'node:assert/strict';
import { RavlykError, RavlykParser } from '../js/modules/ravlykParser.js';
import { createAstRuntime } from '../js/modules/interpreterAstRuntime.js';
import { attachAstErrorLocation, evalAstNumberExpression } from '../js/modules/interpreterAstEval.js';
import { Environment } from '../js/modules/environment.js';
import { MAX_RECURSION_DEPTH, MAX_REPEATS_IN_LOOP } from '../js/modules/constants.js';
import { BLOCK_TYPES, blockDefinitions } from '../blocks/js/data/blocks.js';
import { createBlock } from '../blocks/js/core/blockTree.js';
import { buildProgramCode } from '../blocks/js/core/codegen.js';
import {
    MAX_VALUE_DEPTH, OPERATORS, replaceAt, valueAt, valueDepth, valueParts, valueToCode,
} from '../blocks/js/core/values.js';
import { checkVariableName, nameNewBlock, renameVariable, variableRenameError, variablesAbove, variableTargets } from '../blocks/js/core/variables.js';
import { runTest } from './testUtils.js';

const parse = (code) => new RavlykParser().parseCodeToAst(code);
const variable = (name) => ({ kind: 'var', name });
const op = (left, sign, right) => ({ kind: 'op', op: sign, left, right });
const random = (from, to) => ({ kind: 'random', from, to });

/** AST парсера → модель редактора; несхожий вузол дає інше значення й провалить порівняння. */
function fromAst(node) {
    if (node.type === 'NumberLiteral') return node.value;
    if (node.type === 'UnaryExpr' && node.op === '-') return -fromAst(node.expr);
    if (node.type === 'Identifier') return variable(node.name);
    if (node.type === 'BinaryExpr') return op(fromAst(node.left), node.op, fromAst(node.right));
    if (node.type === 'BuiltinCallExpr' && node.fn === 'randomRange') return random(...node.args.map(fromAst));
    return node.type;
}

/** Виконує код справжнім runtime і повертає довжини команд «вперед». */
function run(code) {
    const runtime = createAstRuntime({
        programAst: parse(code),
        EnvironmentCtor: Environment,
        RavlykErrorCtor: RavlykError,
        maxRecursionDepth: MAX_RECURSION_DEPTH,
        maxRepeatsInLoop: MAX_REPEATS_IN_LOOP,
        evalAstNumberExpression,
        attachAstErrorLocation,
    });
    const distances = [];
    for (let step = runtime.step(); step; step = runtime.step()) {
        distances.push(evalAstNumberExpression(step.stmt.distance, step.env));
    }
    return distances;
}

runTest('blocks values: the parser groups every nesting exactly like the blocks', () => {
    const signs = Object.keys(OPERATORS);
    const leaves = [7, -3, 0.5, variable('крок'), random(-5, op(1, '+', 2))];
    const pairs = signs.flatMap((sign, index) => [
        op(leaves[index % 5], sign, leaves[(index + 1) % 5]),
        op(leaves[(index + 2) % 5], sign, leaves[(index + 3) % 5]),
        op(leaves[(index + 4) % 5], sign, -8),
    ]);
    const nested = signs.flatMap((sign) => pairs.flatMap((left) => [
        op(left, sign, 4), op(-4, sign, left), ...pairs.map((right) => op(left, sign, right)),
    ]));
    const deeper = signs.flatMap((sign) => nested.filter((_, index) => index % 7 === 0)
        .flatMap((value) => [op(value, sign, 2), op(2, sign, value), random(value, 9)]));
    const values = [...leaves, ...pairs, ...nested, ...deeper];
    assert.ok(values.length > 700);
    for (const value of values) {
        const code = `створити а = ${valueToCode(value)}`;
        assert.deepEqual(fromAst(parse(code).body[0].expr), value, code);
    }
});

runTest('blocks values: brackets appear only where they change the meaning', () => {
    const a = variable('а');
    assert.equal(valueToCode(op(op(a, '+', 2), '*', 3)), '(а + 2) * 3');
    assert.equal(valueToCode(op(op(a, '*', 2), '+', 3)), 'а * 2 + 3');
    assert.equal(valueToCode(op(a, '-', op(2, '-', 3))), 'а - (2 - 3)');
    assert.equal(valueToCode(op(op(a, '-', 2), '-', 3)), 'а - 2 - 3');
    assert.equal(valueToCode(op(a, '-', -3)), 'а - (-3)');
    assert.equal(valueToCode(random(op(1, '+', 2), a)), 'випадково(1 + 2, а)');
});

runTest('blocks values: every numeric field takes an expression, literal fields do not', () => {
    const value = op(op(variable('а'), '+', -1), '/', random(2, 4));
    for (const type of BLOCK_TYPES) {
        for (const [key, field] of Object.entries(blockDefinitions[type].fields)) {
            if (field.kind !== 'number') continue;
            const block = createBlock(type, 1, { [key]: value });
            assert.deepEqual(block[key], field.literal ? field.default : value, `${type}.${key}`);
            const next = createBlock('assign', 2, { name: 'б' });
            const { code } = buildProgramCode([block, next]);
            assert.equal(parse(code).body.length, 2, code);
        }
    }
    const goto = parse(buildProgramCode([createBlock('goto', 1, { x: value, y: op(-5, '-', 2) })]).code).body[0];
    assert.deepEqual([fromAst(goto.x), fromAst(goto.y)], [value, op(-5, '-', 2)]);
});

runTest('blocks values: broken nested values never reach the code', () => {
    const field = (distance) => createBlock('forward', 1, { distance }).distance;
    assert.deepEqual(field(op('5 ) грати (', '+', 1e9)), op(10, '+', 10000));
    assert.equal(field({ kind: 'op', op: '%', left: 1, right: 2 }), 10);
    assert.equal(field({ kind: 'toString' }), 10);
    assert.equal(field(variable('кут')), 10);
    assert.equal(createBlock('create', 1, { name: 'a b' }).name, 'крок');
});

runTest('blocks values: parts can be selected and replaced by path', () => {
    const value = op(op(variable('а'), '+', 2), '*', random(3, 4));
    for (const { path, text } of valueParts(value).filter((part) => part.path)) {
        const node = valueAt(value, path);
        assert.equal(text, node.op ?? node.name ?? (node.kind === 'random' ? 'випадково' : String(node)));
    }
    assert.equal(valueToCode(replaceAt(value, ['right', 'to'], variable('б'))), '(а + 2) * випадково(3, б)');
    assert.equal(valueToCode(value), '(а + 2) * випадково(3, 4)');
    assert.equal(valueDepth(value), 3);
    assert.ok(MAX_VALUE_DEPTH > 3);
});

runTest('blocks variables: names follow the language rules with friendly errors', () => {
    assert.deepEqual(checkVariableName(' Мій_Крок2 '), { name: 'мій_крок2', error: '' });
    for (const name of ['', 'мій крок', '2крок', 'крок-2', 'кут', 'повторити', 'random', 'x = 1']) {
        assert.match(checkVariableName(name).error, /^[А-ЯІЇЄҐ][^]*\.$/u, name);
    }
});

runTest('blocks variables: new blocks get a free or the nearest name', () => {
    const add = (list, program, type, id) => {
        const block = createBlock(type, id);
        list.push(block);
        nameNewBlock(program, block);
        return block;
    };
    const program = [];
    add(program, program, 'create', 1);
    const loop = add(program, program, 'repeat', 2);
    assert.equal(add(loop.blocks, program, 'create', 3).name, 'крок2');
    const change = add(loop.blocks, program, 'change', 4);
    assert.equal(blockDefinitions.change.code(change), 'крок2 = крок2 + 1');
    assert.equal(blockDefinitions.assign.code(createBlock('assign', 10)), 'крок = 0');
    assert.deepEqual(variablesAbove(program, 3), ['крок']);
    assert.deepEqual(variablesAbove(program, 1), []);
    assert.deepEqual(variablesAbove(program), ['крок', 'крок2']);

    // «Найближча» — та, якій значення дали останньою, а не ту, що створили останньою.
    program.push(createBlock('assign', 5, { name: 'крок' }));
    assert.equal(add(program, program, 'assign', 6).name, 'крок');
});

runTest('blocks variables: renaming follows a variable only when it is unambiguous', () => {
    const make = () => [
        createBlock('create', 1, { name: 'а' }),
        createBlock('repeat', 2, {
            blocks: [
                createBlock('forward', 3, { distance: op(variable('а'), '*', random(1, variable('а'))) }),
                createBlock('assign', 4, { name: 'а', value: op(variable('а'), '+', 1) }),
            ],
        }),
        createBlock('create', 5, { name: 'б' }),
    ];
    const program = make();
    renameVariable(program, program[0], 'бік');
    assert.deepEqual(buildProgramCode(program).code.split('\n').slice(0, 4), [
        'створити бік = 10', 'повторити 4 (', '  вперед бік * випадково(1, бік)', '  бік = бік + 1',
    ]);

    // Конфлікт не змінює ані саме оголошення, ані посилання.
    const clash = make();
    assert.match(variableRenameError(clash, clash[0], 'б'), /уже існує/);
    renameVariable(clash, clash[0], 'б');
    assert.deepEqual(clash, make());
    clash.push(createBlock('function', 6));
    assert.match(variableRenameError(clash, clash[0], 'фігура'), /функц/);
});

runTest('change uses its selected variable on both sides and groups its amount', () => {
    const change = createBlock('change', 1, { value: op(10, '-', 3) });
    change.name = 'довжина';
    assert.equal(blockDefinitions.change.code(change), 'довжина = довжина + (10 - 3)');
    change.value = -2;
    assert.equal(blockDefinitions.change.code(change), 'довжина = довжина + (-2)');
});

runTest('blocks variables: a program with a variable runs in the real runtime', () => {
    const { code } = buildProgramCode([
        createBlock('create', 1, { name: 'крок', value: 10 }),
        createBlock('repeat', 2, {
            count: op(1, '+', 2),
            blocks: [
                createBlock('forward', 3, { distance: op(op(variable('крок'), '+', 1), '*', 2) }),
                createBlock('change', 4, { name: 'крок', value: 10 }),
            ],
        }),
    ]);
    assert.deepEqual(run(code), [22, 42, 62]);
});

runTest('blocks variables: core errors point at the block that caused them', () => {
    const blockOfError = (program, messageKey) => {
        const { code, blockIdByLine } = buildProgramCode(program);
        try {
            run(code);
        } catch (error) {
            assert.equal(error.messageKey, messageKey);
            return blockIdByLine.get(error.line);
        }
        return assert.fail(`no error in: ${code}`);
    };
    const create = (id, value = 10) => createBlock('create', id, { name: 'а', value });
    assert.equal(blockOfError([create(1), create(2)], 'VARIABLE_ALREADY_DECLARED'), 2);
    assert.equal(blockOfError([
        create(1),
        createBlock('repeat', 2, { blocks: [createBlock('forward', 3, { distance: op(1, '+', variable('ні')) })] }),
    ], 'UNDEFINED_VARIABLE'), 3);
    assert.equal(blockOfError([create(1, 0), createBlock('assign', 2, {
        name: 'б', value: op(5, '/', variable('а')),
    })], 'DIVISION_BY_ZERO'), 2);
    assert.equal(blockOfError([createBlock('repeat', 1, { count: op(1, '/', 2) })], 'INVALID_REPEAT_COUNT'), 1);
});

runTest('blocks variables: palette highlights exactly the fields in scope', () => {
    const program = [
        createBlock('if_else', 1, {
            blocks: [createBlock('create', 2), createBlock('forward', 3)],
            elseBlocks: [createBlock('forward', 4)],
        }),
        createBlock('forward', 5),
        createBlock('function', 6, { params: ['бік'], blocks: [createBlock('forward', 7)] }),
    ];
    for (const name of ['крок', 'бік', 'кут']) {
        const targets = variableTargets(program, name);
        for (const id of [1, 2, 3, 4, 5, 7]) {
            assert.equal(targets.has(id), variablesAbove(program, id).includes(name));
        }
    }
});
