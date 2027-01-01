import assert from 'node:assert/strict';
import { createInterpreter } from './parserTestUtils.js';
import { runTest, runAsyncTest } from './testUtils.js';
import { collectAstRuntimePrimitives } from './astRuntimeTestUtils.js';
import { animateTurn } from '../js/modules/interpreterAnimation.js';
import { performTurn } from '../js/modules/interpreterDrawingOps.js';

function failure(code) {
    const interpreter = createInterpreter();
    try {
        collectAstRuntimePrimitives(interpreter, interpreter.parser.parseCodeToAst(code));
    } catch (error) {
        assert.equal(error.name, 'RavlykError', `${code}: ${error.stack}`);
        return error;
    }
    return assert.fail(`no error for: ${code}`);
}

// [code, expected text, line]
const MISTAKES = [
    // A forgotten number is reported where it was forgotten.
    ['вперед\nправоруч 90', /Після "вперед" бракує числа/, 1],
    ['вперед 10\nправоруч\nвперед 10', /Після "праворуч" бракує числа/, 2],
    ['створити x =\nвперед 10', /Після "=" бракує числа/, 1],
    ['повторити 2 (\n  вперед\n  праворуч 90\n)', /Після "вперед" бракує числа/, 2],
    ['повторити (\n  вперед 10\n)', /скільки разів/, 1],
    ['перейти 50\nвперед 10', /Y-координати/, 1],
    ['перейти\nвперед 10', /X-координати/, 1],
    ['колір\nвперед 100', /назву кольору/, 1],
    ['фон\nвперед 100', /назву кольору/, 1],
    // A missing space.
    ['вперед100', /Постав пробіл: вперед 100/, 1],
    ['повторити4 (\n  вперед 10\n)', /Постав пробіл: повторити 4/, 1],
    // Numbers written another way.
    ['вперед 1,5', /з крапкою: 1\.5/, 1],
    ['вперед сто', /цифрами: 100/, 1],
    ['вперед 1OO', /"1OO".*: 100/, 1],
    ['праворуч 90°', /"90°".*: 90/, 1],
    ['вперед 100px', /"100px".*: 100/, 1],
    ['вперед 100;', /"100;".*: 100/, 1],
    ['вперед 100 ;', /зайве ";"/, 1],
    ['вперед 100 50', /зайве "50"/, 1],
    ['праворуч випадково', /випадково\(10, 90\)/, 1],
    // Wrong alphabet and look-alike words.
    ['впeред 100', /"вперед" є англійська літера "e"/, 1],
    ['fоrward 100', /"forward" є українська літера "о"/, 1],
    ['направо 90', /Може, "праворуч"\?/, 1],
    ['направо(90)', /Може, "праворуч"\?/, 1],
    ['наліво 90', /Може, "ліворуч"\?/, 1],
    ['вперёд 90', /Може, "вперед"\?/, 1],
    ['повторить 4 (вперед 10)', /Може, "повторити"\?/, 1],
    ['впред 90', /Може, "вперед"\?/, 1],
    ['створити квадрат(а) (вперед а)\nквадарт(5)', /Може, "квадрат"\?/, 2],
    // Conditions.
    ['створити x = 5\nякщо x == 5 (вперед 1)', /один знак "="/, 2],
    ['створити x = 5\nякщо x (вперед 1)', /порівняння/, 2],
    ['якщо клавіша w (вперед 1)', /клавіша "w"/, 1],
    ["якщо клавіша 'w' (вперед 1)", /клавіша "w"/, 1],
    ['якщо клавіша “w” (вперед 1)', /клавіша "w"/, 1],
    ['якщо клавіша «w» (вперед 1)', /клавіша "w"/, 1],
    ['якщо клавіша (вперед 1)', /клавіша "вгору"/, 1],
    ['якщо клавіша "абвг" (вперед 1)', /Я не знаю клавіші "абвг"/, 1],
    ['грати (\n  поки клавіша "w" (вперед 1)\n)', /замість "поки" пиши "якщо"/, 2],
    // Functions, variables, brackets, colours.
    ['створити квадрат(а) (вперед а)\nквадрат 100', /дужки: квадрат\(100\)/, 2],
    ['створити хата() (вперед 5)\nхата', /дужки: хата\(\)/, 2],
    ['створити x 100', /створити x = 100/, 1],
    ['вперед 100)', /зайва дужка "\)"/, 1],
    ['clear()', /зайва дужка "\("/, 1],
    ['колір синий', /Може, "синій"\?/, 1],
    ['колір "синій"', /"синій"\? Лапки не потрібні/, 1],
    ['фон красный', /Може, "червоний"\?/, 1],
];

for (const [code, text, line] of MISTAKES) {
    runTest(`hint: ${JSON.stringify(code)}`, () => {
        const error = failure(code);
        assert.match(error.message, text);
        assert.equal(error.line, line, error.message);
    });
}

runTest('hints never guess when the word is not close to anything', () => {
    for (const word of ['абракадабра', 'x', 'дім']) {
        assert.doesNotMatch(failure(`${word} 5`).message, /Може/);
    }
    assert.doesNotMatch(failure('колір абракадабра').message, /Може/);
});

runTest('names chosen by the child win over hints', () => {
    for (const code of [
        'створити сто = 5\nвперед сто',
        'створити вперед2() (вперед 5)\nвперед2()',
        'створити направо(а) (праворуч а)\nправоруч 5\nнаправо(5)',
        'створити ф(сто) (вперед сто)\nф(5)',
    ]) {
        const interpreter = createInterpreter();
        assert.ok(collectAstRuntimePrimitives(interpreter, interpreter.parser.parseCodeToAst(code)).length, code);
    }
});

runTest('a hint also works inside nested blocks', () => {
    const error = failure('створити квадрат(а) (вперед а)\nповторити 2 (\n  якщо 1 = 1 (\n    квадрат 100\n  )\n)');
    assert.match(error.message, /квадрат\(100\)/);
    assert.equal(error.line, 4);
});

runTest('the angle is exact after an animated turn', () => {
    for (const [angle, expected] of [[90, 90], [-90, 270], [360, 0], [45, 45], [359.5, 359.5]]) {
        for (const deltaTime of [0.016, 0.0167, 1 / 60, 0.0071]) {
            const interpreter = createInterpreter();
            const command = {};
            for (let frame = 0; frame < 1000; frame++) {
                const done = animateTurn({
                    commandObject: command, totalAngle: angle, deltaTime, animationEnabled: true, turnSpeed: 360,
                    performTurn: (part) => performTurn({ angle: part, state: interpreter.state }),
                });
                if (done) break;
            }
            assert.equal(interpreter.getCurrentAngle(), expected, `${angle} at ${deltaTime}`);
        }
    }
});

function keyIsDown(interpreter, name) {
    return interpreter.pressedKeys.has(interpreter.normalizeConditionKey(name));
}

runTest('letter keys work on any keyboard layout', () => {
    const interpreter = createInterpreter();
    interpreter.onKeyDown({ key: 'ц', code: 'KeyW' });
    assert.ok(keyIsDown(interpreter, 'w'));
    assert.ok(keyIsDown(interpreter, 'ц'));
    interpreter.onKeyUp({ key: 'ц', code: 'KeyW' });
    assert.equal(interpreter.pressedKeys.size, 0);
    interpreter.onKeyDown({ key: 'w', code: 'KeyW' });
    assert.ok(keyIsDown(interpreter, 'ц'));
    interpreter.onKeyUp({ key: 'w', code: 'KeyW' });
    // On a French keyboard the key says "a": it must not also count as "q".
    interpreter.onKeyDown({ key: 'a', code: 'KeyQ' });
    assert.ok(keyIsDown(interpreter, 'a'));
    assert.ok(!keyIsDown(interpreter, 'q'));
});

runTest('a key does not stick when Shift or the layout changes while it is held', () => {
    const interpreter = createInterpreter();
    interpreter.onKeyDown({ key: '!', code: 'Digit1' });
    assert.ok(keyIsDown(interpreter, '1'));
    interpreter.onKeyUp({ key: '1', code: 'Digit1' });
    assert.equal(interpreter.pressedKeys.size, 0);
    interpreter.onKeyDown({ key: 'w', code: 'KeyW' });
    interpreter.onKeyUp({ key: 'ц', code: 'KeyW' });
    assert.equal(interpreter.pressedKeys.size, 0);
    // Two physical keys with one name: releasing one keeps the other.
    interpreter.onKeyDown({ key: 'Enter', code: 'Enter' });
    interpreter.onKeyDown({ key: 'Enter', code: 'NumpadEnter' });
    interpreter.onKeyUp({ key: 'Enter', code: 'Enter' });
    assert.ok(keyIsDown(interpreter, 'enter'));
});

runTest('natural key names are understood', () => {
    const interpreter = createInterpreter();
    for (const [name, key] of [
        ['стрілка вгору', 'arrowup'], ['arrow up', 'arrowup'], ['вліво', 'arrowleft'], ['вправо', 'arrowright'],
        ['пробел', ' '], ['Enter', 'enter'], ['w', 'w'], ['ц', 'ц'], ['5', '5'], [' ', ' '], ['F1', 'f1'],
    ]) {
        assert.equal(interpreter.normalizeConditionKey(name), key);
        interpreter.parser.parseCodeToAst(`якщо клавіша "${name}" (вперед 1)`);
    }
});

async function gameNotices(code) {
    const interpreter = createInterpreter();
    const notices = [];
    interpreter.infoNotifier = (message) => notices.push(message);
    const run = interpreter.executeCommands(code);
    interpreter.stopGameLoop(new Error('stop'));
    await run.catch(() => {});
    interpreter.destroy?.();
    return notices.join('\n');
}

await runAsyncTest('a counter created inside "грати" gets an explanation, not silence', async () => {
    assert.match(await gameNotices('грати (\n  створити x = 0\n  x = x + 1\n  вперед x\n)'), /"x".*перед "грати"/);
    assert.equal(await gameNotices('створити x = 0\nграти (\n  x = x + 1\n  вперед x\n)'), '');
    assert.equal(await gameNotices('грати (\n  створити крок = 5\n  вперед крок\n)'), '');
    assert.equal(await gameNotices('грати (\n  створити i = 0\n  поки i < 3 (\n    i = i + 1\n    вперед i\n  )\n)'), '');
});

for (const [code, key] of [
    ['якщо (5 > 3) ( вперед 10 )', 'CONDITION_WITHOUT_PARENS'],
    ['якщо не (5 = 3) ( вперед 10 )', 'CONDITION_WITHOUT_PARENS'],
    ['вперед (10 + 5', 'EXPRESSION_EXPECT_CLOSE_PAREN'],
    ['вперед (10 + 5\nправоруч 90', 'EXPRESSION_EXPECT_CLOSE_PAREN'],
    ['вперед модуль(5', 'EXPRESSION_EXPECT_CLOSE_PAREN'],
    ['вперед модуль(5\nправоруч 90', 'EXPRESSION_EXPECT_CLOSE_PAREN'],
    ['поки', 'CONDITION_EXPECT_COMPARISON'],
    ['якщо', 'CONDITION_EXPECT_COMPARISON'],
    ['якщо не', 'CONDITION_EXPECT_COMPARISON'],
]) {
    runTest(`unfinished brackets and conditions are explained: ${JSON.stringify(code)}`, () => {
        assert.throws(() => createInterpreter().parser.parseCodeToAst(code), (error) => {
            assert.equal(error.messageKey, key, error.message);
            assert.equal(error.line, 1);
            return true;
        });
    });
}
