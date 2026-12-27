import assert from 'node:assert/strict';
import fs from 'node:fs';
import { RavlykParser } from '../js/modules/ravlykParser.js';
import { RESERVED_NAMES } from '../js/modules/semanticValidator.js';
import { blockDefinitions, BLOCK_CATEGORIES, BLOCK_TYPES, RANDOM } from '../blocks/js/data/blocks.js';
import { createBlock, normalizeFieldValue } from '../blocks/js/core/blockTree.js';
import { buildProgramCode } from '../blocks/js/core/codegen.js';
import { runTest } from './testUtils.js';

const parse = (code) => new RavlykParser().parseCodeToAst(code);

const EXPECTED_AST_TYPE = {
    forward: 'MoveStmt', backward: 'MoveStmt', right: 'TurnStmt', left: 'TurnStmt',
    goto: 'GotoStmt', goto_random: 'GotoStmt', home: 'HomeStmt',
    pen_up: 'PenStmt', pen_down: 'PenStmt', color: 'ColorStmt', thickness: 'ThicknessStmt',
    embroidery_on: 'EmbroideryStmt', embroidery_off: 'EmbroideryStmt',
    background: 'BackgroundStmt', clear: 'ClearStmt', hide: 'VisibilityStmt', show: 'VisibilityStmt',
    repeat: 'RepeatStmt', wait: 'WaitStmt', create: 'AssignmentStmt', assign: 'AssignmentStmt', change: 'AssignmentStmt',
    if: 'IfStmt', if_else: 'IfStmt', while: 'WhileStmt', stop: 'BreakStmt',
    function: 'FunctionDefStmt',
    call: 'FunctionCallStmt',
};

// Українські слова мови, для яких блоків ще немає (наступні черги).
const DEFERRED_WORDS = [
    'грати', 'клавіша', 'модуль', 'корінь',
];
// Не окрема команда: службове слово, синонім «повторити» і «чекати».
const ALIAS_WORDS = ['повтори', 'пауза'];

runTest('every block produces code accepted by the parser and validator', () => {
    assert.deepEqual(Object.keys(EXPECTED_AST_TYPE).sort(), [...BLOCK_TYPES].sort());
    for (const type of BLOCK_TYPES) {
        // У циклі, бо «стоп» поза ним — помилка.
        // Порожня функція й виклик без функції — теж помилки, тож є і тіло, і сама функція.
        const values = type === 'function' ? { blocks: [createBlock('home', 3)] } : {};
        const others = type === 'call' ? [createBlock('function', 4, { blocks: [createBlock('home', 5)] })] : [];
        const { code } = buildProgramCode([createBlock('repeat', 1, { blocks: [createBlock(type, 2, values)] }), ...others]);
        const { body } = parse(code).body[0];
        assert.equal(body.length, 1, `${type}: ${code}`);
        assert.equal(body[0].type, EXPECTED_AST_TYPE[type], `${type}: ${code}`);
    }
});

runTest('every field accepts its limits, colours and random in generated code', () => {
    for (const type of BLOCK_TYPES) {
        for (const [key, field] of Object.entries(blockDefinitions[type].fields)) {
            if (field.kind !== 'number' && field.kind !== 'color') continue;
            const values = field.kind === 'color' ? [...field.options] : [field.min, field.max];
            if (field.allowRandom) values.push(RANDOM);
            for (const value of values) {
                const block = createBlock(type, 1, { [key]: value });
                assert.equal(block[key], value, `${type}.${key}`);
                const { code } = buildProgramCode([block]);
                assert.doesNotThrow(() => parse(code), code);
            }
        }
    }
});

runTest('each block type belongs to a palette category', () => {
    const categories = new Set(BLOCK_CATEGORIES.map((category) => category.id));
    for (const type of BLOCK_TYPES) {
        assert.ok(categories.has(blockDefinitions[type].category), type);
    }
});

runTest('every Ukrainian language word has a block or is listed as deferred', () => {
    const generated = BLOCK_TYPES.map((type) => {
        const random = Object.fromEntries(Object.entries(blockDefinitions[type].fields)
            .filter(([, field]) => field.allowRandom)
            .map(([key]) => [key, RANDOM]));
        return buildProgramCode([createBlock(type, 1, random)]).code;
    }).join(' ');
    const reporters = buildProgramCode([createBlock('if', 1, {
        condition: { kind: 'not', condition: { kind: 'compare', op: '=', left: { kind: 'angle' }, right: 0 } },
    })]).code;
    const used = new Set(`${generated} ${reporters}`.match(/\p{L}+/gu));
    const words = [...RESERVED_NAMES].filter((word) => /^[а-щьюяєіїґ]+$/u.test(word) && word !== 'в');
    const missing = words.filter((word) => !used.has(word) && !ALIAS_WORDS.includes(word));
    assert.deepEqual(missing.sort(), [...DEFERRED_WORDS].sort());
});

runTest('nested repeat is indented and lines map back to blocks', () => {
    const program = [
        createBlock('color', 1, { color: 'темно-синій' }),
        createBlock('repeat', 2, {
            count: 4,
            blocks: [
                createBlock('forward', 3, { distance: 100 }),
                createBlock('repeat', 4, { count: 2, blocks: [createBlock('right', 5)] }),
            ],
        }),
        createBlock('goto', 6, { x: 50, y: -200 }),
    ];
    const { code, lineByBlockId, blockIdByLine } = buildProgramCode(program);
    assert.equal(code, [
        'колір темно-синій',
        'повторити 4 (',
        '  вперед 100',
        '  повторити 2 (',
        '    праворуч 90',
        '  )',
        ')',
        'перейти в 50, -200',
    ].join('\n'));
    assert.deepEqual([...lineByBlockId], [[1, 1], [2, 2], [3, 3], [4, 4], [5, 5], [6, 8]]);
    assert.equal(blockIdByLine.get(6), 4);
    assert.equal(blockIdByLine.get(7), 2);

    const ast = parse(code);
    assert.equal(ast.body[1].body[1].body[0].span.start.line, lineByBlockId.get(5));
    assert.equal(ast.body[2].y.type, 'UnaryExpr');
});

runTest('an empty loop and an empty program are valid', () => {
    assert.equal(buildProgramCode([]).code, '');
    assert.doesNotThrow(() => parse(buildProgramCode([createBlock('repeat', 1)]).code));
});

runTest('field values are clamped and arbitrary text never reaches the code', () => {
    const { thickness } = blockDefinitions;
    const size = thickness.fields.size;
    assert.equal(normalizeFieldValue(size, '999'), size.max);
    assert.equal(normalizeFieldValue(size, '2.6'), 3);
    assert.equal(normalizeFieldValue(size, RANDOM), size.default);
    assert.equal(normalizeFieldValue(size, '5 ) грати ('), size.default);
    assert.equal(normalizeFieldValue(blockDefinitions.wait.fields.seconds, '0,5'), 0.5);
    assert.equal(normalizeFieldValue(blockDefinitions.background.fields.color, 'веселка'), 'блакитний');
    assert.equal(normalizeFieldValue(blockDefinitions.goto.fields.x, '-0'), 0);
    assert.throws(() => createBlock('nope', 1));
});

runTest('the block examples in the manual are exactly what the editor generates', () => {
    const html = fs.readFileSync('manual.html', 'utf8').replaceAll('\r\n', '\n');
    const example = (id) => html.match(new RegExp(`data-example-id="manual-blocks-${id}"[^>]*>([^]*?)</pre>`))[1].replaceAll('&lt;', '<');
    let id = 0;
    const block = (type, values) => createBlock(type, id += 1, values);
    const variable = (name) => ({ kind: 'var', name });
    const spiral = () => [block('forward', { distance: variable('крок') }), block('right'), block('change', { value: 10 })];
    const programs = {
        square: [block('repeat', { blocks: [block('forward'), block('right')] })],
        spiral: [block('create'), block('repeat', { count: 12, blocks: spiral() })],
        while: [block('create'), block('while', { blocks: spiral() })],
        edge: [block('while', { condition: { kind: 'not', condition: { kind: 'edge' } }, blocks: [block('forward', { distance: 5 })] })],
        function: [
            block('function', {
                params: ['розмір'],
                blocks: [block('repeat', { blocks: [block('forward', { distance: variable('розмір') }), block('right')] })],
            }),
            block('call', { args: [50] }),
            block('call', { args: [100] }),
        ],
    };
    for (const [name, program] of Object.entries(programs)) {
        assert.equal(example(name), buildProgramCode(program).code, name);
    }
});
