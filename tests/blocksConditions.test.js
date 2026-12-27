import assert from 'node:assert/strict';
import { RavlykError, RavlykParser } from '../js/modules/ravlykParser.js';
import { createAstRuntime } from '../js/modules/interpreterAstRuntime.js';
import { attachAstErrorLocation, evalAstNumberExpression } from '../js/modules/interpreterAstEval.js';
import { evaluateAstCondition } from '../js/modules/interpreterConditions.js';
import { Environment } from '../js/modules/environment.js';
import { MAX_COMMAND_QUEUE_LENGTH, MAX_RECURSION_DEPTH, MAX_REPEATS_IN_LOOP } from '../js/modules/constants.js';
import { createBlock } from '../blocks/js/core/blockTree.js';
import { loopPath } from '../blocks/js/core/blockShape.js';
import { buildProgramCode } from '../blocks/js/core/codegen.js';
import * as tree from '../blocks/js/core/program.js';
import { connectionPointsFromLists, snapKey } from '../blocks/js/core/snap.js';
import { COMPARISONS, hasEmptyCondition, renameInValue, valueToCode } from '../blocks/js/core/values.js';
import { guaranteedVariablesAbove, nameNewBlock, renameVariable, variablesAbove } from '../blocks/js/core/variables.js';
import { runTest } from './testUtils.js';

const parse = (code) => new RavlykParser().parseCodeToAst(code);
const variable = (name) => ({ kind: 'var', name });
const op = (left, sign, right) => ({ kind: 'op', op: sign, left, right });
const compare = (left, sign, right) => ({ kind: 'compare', op: sign, left, right });
const edge = { kind: 'edge' };

/** Блок із наступним вільним номером. */
let nextId = 1;
const make = (type, values) => createBlock(type, nextId++, values);
const forward = (distance) => make('forward', { distance });
const create = (name, value) => make('create', { name, value });
const assign = (name, value) => make('assign', { name, value });

/** Виконує блоки справжнім парсером, валідатором і runtime; повертає довжини «вперед». */
function run(program, { edgeAfter = Infinity } = {}) {
    const distances = [];
    const runtime = createAstRuntime({
        programAst: parse(buildProgramCode(program).code),
        EnvironmentCtor: Environment,
        RavlykErrorCtor: RavlykError,
        maxRecursionDepth: MAX_RECURSION_DEPTH,
        maxRepeatsInLoop: MAX_REPEATS_IN_LOOP,
        maxCommandQueueLength: MAX_COMMAND_QUEUE_LENGTH,
        maxAstSteps: MAX_COMMAND_QUEUE_LENGTH,
        evalAstNumberExpression,
        evaluateCondition: (condition, env) => evaluateAstCondition(condition, {
            evalAstNumberExpression, env, isAtCanvasEdge: () => distances.length >= edgeAfter, pressedKeys: new Set(),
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
        assert.equal(error.messageKey, messageKey);
        return buildProgramCode(program).blockIdByLine.get(error.line);
    }
    return assert.fail('no error');
}

runTest('blocks conditions: every sign and kind of value is parsed back as written', () => {
    const values = [-3, 0.5, variable('а'), { kind: 'angle' }, op(op(variable('а'), '+', 1), '*', -2), { kind: 'random', from: 1, to: variable('а') }];
    for (const sign of Object.keys(COMPARISONS)) {
        values.forEach((left, index) => {
            const right = values[(index + 1) % values.length];
            const block = make('while', { condition: compare(left, sign, right) });
            const { code } = buildProgramCode([block]);
            const { condition } = parse(code).body[0];
            assert.equal(condition.op, sign, code);
            // Обидва боки мають читатися так само, як окремі значення.
            const alone = (value) => JSON.stringify(parse(`створити я = ${valueToCode(value)}`).body[0].expr, (key, item) => (key === 'span' ? undefined : item));
            const plain = (node) => JSON.stringify(node, (key, item) => (key === 'span' ? undefined : item));
            assert.deepEqual([plain(condition.left), plain(condition.right)], [alone(left), alone(right)], code);
        });
    }
    assert.equal(parse(buildProgramCode([make('if', { condition: edge })]).code).body[0].condition.type, 'EdgeCondition');
});

runTest('blocks conditions: a broken condition falls back and its text never reaches the code', () => {
    const conditionOf = (condition) => valueToCode(make('while', { condition }).condition);
    for (const broken of [undefined, 5, 'край', { kind: 'key' }, compare(1, '= 1 ) грати (', 2), op(1, '+', 2), variable('а')]) {
        assert.equal(conditionOf(broken), 'крок < 100');
    }
    assert.equal(conditionOf(compare('x ) (', '>', compare(1, '<', 2))), '10 > 10');
    assert.equal(createBlock('forward', 1, { distance: compare(1, '<', 2) }).distance, 10);
});

runTest('blocks conditions: both branches are written, run and mapped to their blocks', () => {
    const branch = make('if_else', {
        condition: compare(variable('а'), '=', 2), blocks: [forward(20)], elseBlocks: [forward(10)],
    });
    const program = [
        create('а', 1),
        make('repeat', { count: 3, blocks: [branch, assign('а', op(variable('а'), '+', 1))] }),
    ];
    const { code, blockIdByLine, lineByBlockId } = buildProgramCode(program);
    assert.equal(code, [
        'створити а = 1',
        'повторити 3 (',
        '  якщо а = 2 (',
        '    вперед 20',
        '  ) інакше (',
        '    вперед 10',
        '  )',
        '  а = а + 1',
        ')',
    ].join('\n'));
    assert.deepEqual([3, 5, 7].map((line) => blockIdByLine.get(line)), [branch.id, branch.id, branch.id]);
    assert.equal(lineByBlockId.get(branch.id), 3);
    assert.equal(lineByBlockId.get(branch.elseBlocks[0].id), 6);
    assert.deepEqual(run(program), [10, 20, 10]);
    assert.deepEqual(run([make('if_else'), make('if')]), []);
});

runTest('blocks conditions: «поки» repeats and «стоп» leaves only the nearest loop', () => {
    const count = () => assign('а', op(variable('а'), '+', 1));
    assert.deepEqual(run([
        create('а', 0),
        make('while', { condition: compare(variable('а'), '<', 3), blocks: [count(), forward(variable('а'))] }),
    ]), [1, 2, 3]);
    assert.deepEqual(run([
        make('repeat', {
            count: 2,
            blocks: [
                make('while', {
                    condition: compare(1, '=', 1),
                    blocks: [make('if_else', { condition: compare(1, '>', 2), elseBlocks: [forward(5), make('stop')] })],
                }),
                forward(7),
            ],
        }),
        forward(9),
    ]), [5, 7, 5, 7, 9]);
    assert.deepEqual(run([
        make('repeat', { count: 100, blocks: [make('if', { blocks: [make('stop')] }), forward(1)] }),
    ], { edgeAfter: 4 }), [1, 1, 1, 1]);
});

runTest('blocks conditions: negated edge, nested references and empty drafts', () => {
    const not = (condition) => ({ kind: 'not', condition });
    assert.deepEqual(run([make('while', { condition: not(edge), blocks: [forward(5)] })], { edgeAfter: 2 }), [5, 5]);
    const condition = not(compare(variable('а'), '=', { kind: 'angle' }));
    assert.equal(valueToCode(renameInValue(condition, 'а', 'б')), 'не б = кут');
    assert.equal(hasEmptyCondition(condition), false);
    const loop = make('while');
    nameNewBlock([loop], loop);
    assert.equal(valueToCode(loop.condition), '…');
    assert.equal(hasEmptyCondition(not(loop.condition)), true);
});

runTest('blocks conditions: automatic suggestions skip names from uncertain branches', () => {
    const loop = make('while');
    const branch = make('if', { blocks: [create('а', 10)] });
    const program = [branch, loop];
    nameNewBlock(program, loop);
    assert.equal(hasEmptyCondition(loop.condition), true);
    const change = make('change');
    nameNewBlock([branch, change], change);
    assert.equal(change.name, '');
    program.unshift(create('б', 10));
    assert.deepEqual(guaranteedVariablesAbove(program, loop.id), ['б']);
    const both = make('if_else', { blocks: [assign('лічильник', 1)], elseBlocks: [assign('лічильник', 2)] });
    assert.deepEqual(guaranteedVariablesAbove([both]), ['лічильник']);
});

runTest('blocks conditions: variable scopes match the validator', () => {
    const user = () => forward(variable('б'));
    const inThen = user();
    const inElse = user();
    const after = user();
    const branch = make('if_else', {
        condition: compare(1, '=', 1), blocks: [create('б', 1), inThen], elseBlocks: [inElse],
    });
    const program = [create('а', 1), branch, after];
    assert.deepEqual(variablesAbove(program, branch.id), ['а']);
    assert.deepEqual(variablesAbove(program, inThen.id), ['а', 'б']);
    assert.deepEqual(variablesAbove(program, inElse.id), ['а']);
    assert.deepEqual(variablesAbove(program, after.id), ['а', 'б']);
    assert.deepEqual(guaranteedVariablesAbove(program, inThen.id), ['а', 'б']);
    assert.deepEqual(guaranteedVariablesAbove(program, after.id), ['а']);

    const inLoop = user();
    const loop = make('while', { blocks: [create('в2', 1), inLoop] });
    assert.deepEqual(variablesAbove([loop, after], loop.id), []);
    assert.deepEqual(variablesAbove([loop, after], inLoop.id), ['в2']);
    assert.deepEqual(variablesAbove([loop, after], after.id), ['в2']);
    assert.deepEqual(guaranteedVariablesAbove([loop, after], after.id), []);

    // Та сама назва в обох гілках і після них: валідатор відмовляє, редактор дає вільну.
    const again = create('б', 2);
    assert.equal(blockOfError([make('if_else', { blocks: [create('б', 1)], elseBlocks: [again] })],
        'VARIABLE_DECLARED_IN_BOTH_BRANCHES'), again.id);
    assert.equal(blockOfError([branch, again], 'VARIABLE_ALREADY_DECLARED'), again.id);
    const fresh = make('create');
    const inBranches = [make('if_else', { blocks: [make('create')], elseBlocks: [fresh] })];
    nameNewBlock(inBranches, fresh);
    assert.equal(fresh.name, 'крок2');
    assert.doesNotThrow(() => run(inBranches));
});

runTest('blocks conditions: names in conditions follow the variable', () => {
    const loop = make('while', { blocks: [make('if', { condition: compare(variable('бік'), '>', variable('бік')) })] });
    const program = [create('бік', 1), loop];
    nameNewBlock(program, loop);
    assert.equal(valueToCode(loop.condition), 'бік < 100');
    renameVariable(program, program[0], 'сторона');
    assert.match(buildProgramCode(program).code, /поки сторона < 100[^]*якщо сторона > сторона/u);
    assert.equal(renameInValue(edge, 'а', 'б').kind, 'edge');
});

runTest('blocks conditions: core errors point at the block that caused them', () => {
    const stop = make('stop');
    assert.equal(blockOfError([make('if_else', { elseBlocks: [stop] })], 'BREAK_OUTSIDE_LOOP'), stop.id);
    const unknown = make('while');
    assert.equal(blockOfError([forward(1), unknown], 'UNDEFINED_VARIABLE'), unknown.id);
    const division = make('if', { condition: compare(op(1, '/', 0), '=', 1) });
    assert.equal(blockOfError([make('repeat', { blocks: [division] })], 'CONDITION_VALUE_INVALID'), division.id);
    // Помилка при повторній перевірці умови теж належить циклу.
    const later = make('while', {
        condition: compare(op(1, '/', variable('а')), '>', 0), blocks: [assign('а', op(variable('а'), '-', 1))],
    });
    assert.equal(blockOfError([create('а', 1), later], 'CONDITION_VALUE_INVALID'), later.id);
});

runTest('blocks conditions: an endless «поки» without drawing ends by itself and is found', () => {
    for (const blocks of [[], [assign('а', 1)], [make('if_else', { elseBlocks: [assign('а', 1)] })]]) {
        const loop = make('while', { condition: compare(variable('а'), '<', 5), blocks });
        const program = [create('а', 0), make('repeat', { blocks: [loop] })];
        const id = blockOfError(program, 'COMMAND_QUEUE_OVERFLOW');
        assert.equal(tree.whileAround(program, id), loop);
    }
    const outside = [make('while'), forward(1)];
    assert.equal(tree.whileAround(outside, outside[1].id), null);
    assert.equal(tree.whileAround(outside, undefined), null);
});

runTest('blocks conditions: editing works in the «інакше» branch', () => {
    const [a, b, c] = [forward(1), forward(2), forward(3)];
    const branch = make('if_else', { blocks: [a], elseBlocks: [b] });
    const program = [branch];
    const ids = (list) => list.map((block) => block.id);
    assert.equal(tree.insertAt(program, [c], { parentId: branch.id, listKey: 'elseBlocks', index: 0 }), true);
    assert.deepEqual(ids(branch.elseBlocks), [c.id, b.id]);
    assert.equal(tree.locate(program, b.id).listKey, 'elseBlocks');
    assert.equal(tree.shiftBlock(program, b.id, -1), true);
    assert.equal(tree.shiftBlock(program, b.id, -1), false);
    assert.deepEqual(ids(tree.liftTail(program, b.id)), [b.id, c.id]);
    assert.equal(tree.insertAt(program, [b, c], { parentId: branch.id }), true);
    assert.deepEqual(ids(branch.blocks), [a.id, b.id, c.id]);
    assert.equal(tree.insertAt(program, [c], { parentId: a.id, listKey: 'elseBlocks' }), false);
    branch.elseBlocks.push(...branch.blocks.splice(1));
    assert.equal(tree.maxId(program), branch.id);
    assert.equal(tree.moveOut(program, c.id), true);
    assert.deepEqual(ids(program), [branch.id, c.id]);
    assert.equal(tree.removeBlock(program, b.id), true);
    assert.deepEqual(branch.elseBlocks, []);
});

runTest('blocks conditions: snap points and the outline tell the branches apart', () => {
    const rect = { left: 0, top: 0 };
    const points = connectionPointsFromLists(['blocks', 'elseBlocks']
        .map((listKey) => ({ owner: 'main', parentId: 1, listKey, rect, kids: [] })));
    assert.deepEqual(points.map((point) => point.listKey), ['blocks', 'elseBlocks']);
    assert.notEqual(snapKey(points[0]), snapKey(points[1]));
    const section = { head: 40, mouth: 24 };
    assert.match(loopPath(120, [section], 24), /V84 /);
    assert.match(loopPath(120, [section, section], 24), /V148 /);
});
