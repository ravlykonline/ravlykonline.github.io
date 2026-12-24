import assert from 'node:assert/strict';
import { COLOR_MAP, MAX_REPEATS_IN_LOOP, MAX_COMMAND_QUEUE_LENGTH, MAX_CODE_LENGTH_CHARS, GRID_ALIGN_OFFSET_X, GRID_ALIGN_OFFSET_Y } from '../js/modules/constants.js';
import { createInterpreter } from './parserTestUtils.js';
import { collectAstRuntimePrimitives } from './astRuntimeTestUtils.js';
import { runTest, runAsyncTest } from './testUtils.js';

runTest('builds Program AST for basic commands', () => {
    const interpreter = createInterpreter();
    const ast = interpreter.parseTokensToAst(['forward', '10', 'right', '90']);
    assert.equal(ast.type, 'Program');
    assert.equal(ast.body.length, 2);
    assert.equal(ast.body[0].type, 'MoveStmt');
    assert.equal(ast.body[0].direction, 'forward');
    assert.equal(ast.body[0].distance.type, 'NumberLiteral');
    assert.equal(ast.body[0].distance.value, 10);
    assert.equal(ast.body[1].type, 'TurnStmt');
    assert.equal(ast.body[1].direction, 'right');
    assert.equal(ast.body[1].angle.value, 90);
});

runTest('prepareProgram enforces the public code-length boundary', () => {
    const interpreter = createInterpreter();
    assert.throws(
        () => interpreter.prepareProgram('x'.repeat(MAX_CODE_LENGTH_CHARS + 1)),
        (error) => error?.name === 'RavlykError' && error.messageKey === 'CODE_TOO_LONG'
    );
});

runTest('builds explicit color/background argument objects in AST', () => {
    const interpreter = createInterpreter();
    const ast = interpreter.parseTokensToAst(['колір', 'синій', 'фон', 'бежевий']);

    assert.equal(ast.body[0].type, 'ColorStmt');
    assert.deepEqual(ast.body[0].colorArg, { kind: 'named', value: 'синій' });
    assert.equal(ast.body[1].type, 'BackgroundStmt');
    assert.deepEqual(ast.body[1].colorArg, { kind: 'named', value: 'бежевий' });
});

runTest('builds thickness statement in AST', () => {
    const interpreter = createInterpreter();
    const ast = interpreter.parseTokensToAst(['товщина', '7']);

    assert.equal(ast.body[0].type, 'ThicknessStmt');
    assert.equal(ast.body[0].thickness, 7);
});

runTest('builds random color/background arguments in AST', () => {
    const interpreter = createInterpreter();
    const ast = interpreter.parseTokensToAst(['колір', 'випадково', 'фон', 'random']);

    assert.equal(ast.body[0].type, 'ColorStmt');
    assert.deepEqual(ast.body[0].colorArg, { kind: 'random' });
    assert.equal(ast.body[1].type, 'BackgroundStmt');
    assert.deepEqual(ast.body[1].colorArg, { kind: 'random' });
});

runTest('builds random move and goto arguments in AST', () => {
    const interpreter = createInterpreter();
    const ast = interpreter.parseTokensToAst(['вперед', 'випадково', 'назад', 'random', 'перейти', 'в', 'випадково']);

    assert.equal(ast.body[0].type, 'MoveStmt');
    assert.deepEqual(ast.body[0].distance, { kind: 'random' });
    assert.equal(ast.body[0].direction, 'forward');

    assert.equal(ast.body[1].type, 'MoveStmt');
    assert.deepEqual(ast.body[1].distance, { kind: 'random' });
    assert.equal(ast.body[1].direction, 'backward');

    assert.equal(ast.body[2].type, 'GotoStmt');
    assert.deepEqual(ast.body[2].target, { kind: 'random' });
});

await runAsyncTest('executeCommands rejects rainbow background as unsupported background color', async () => {
    const interpreter = createInterpreter();
    interpreter.setAnimationEnabled(false);

    const oldRAF = globalThis.requestAnimationFrame;
    const oldCAF = globalThis.cancelAnimationFrame;
    globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(performance.now()), 0);
    globalThis.cancelAnimationFrame = (id) => clearTimeout(id);

    try {
        await assert.rejects(
            interpreter.executeCommands('фон веселка'),
            (error) => error && error.name === 'RavlykError' && error.messageKey === 'BACKGROUND_RAINBOW'
        );
    } finally {
        globalThis.requestAnimationFrame = oldRAF;
        globalThis.cancelAnimationFrame = oldCAF;
    }
});

await runAsyncTest('executeCommands applies random pen color using injected rng', async () => {
    const interpreter = createInterpreter({ rng: () => 0 });
    interpreter.setAnimationEnabled(false);

    const oldRAF = globalThis.requestAnimationFrame;
    const oldCAF = globalThis.cancelAnimationFrame;
    globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(performance.now()), 0);
    globalThis.cancelAnimationFrame = (id) => clearTimeout(id);

    try {
        await interpreter.executeCommands('колір випадково');
        assert.equal(String(interpreter.state.color).toLowerCase(), String(COLOR_MAP['білий']).toLowerCase());
        assert.equal(interpreter.state.isRainbow, false);
    } finally {
        globalThis.requestAnimationFrame = oldRAF;
        globalThis.cancelAnimationFrame = oldCAF;
    }
});

await runAsyncTest('executeCommands applies random background color using injected rng', async () => {
    const interpreter = createInterpreter({ rng: () => 0 });
    interpreter.setAnimationEnabled(false);

    const oldRAF = globalThis.requestAnimationFrame;
    const oldCAF = globalThis.cancelAnimationFrame;
    globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(performance.now()), 0);
    globalThis.cancelAnimationFrame = (id) => clearTimeout(id);

    try {
        await interpreter.executeCommands('фон випадково');
        assert.equal(String(interpreter.state.backgroundColor).toLowerCase(), String(COLOR_MAP['білий']).toLowerCase());
        assert.equal(String(interpreter.backgroundCanvas.style.backgroundColor).toLowerCase(), String(COLOR_MAP['білий']).toLowerCase());
    } finally {
        globalThis.requestAnimationFrame = oldRAF;
        globalThis.cancelAnimationFrame = oldCAF;
    }
});

await runAsyncTest('executeCommands defers GIF capture for instantaneous background commands', async () => {
    const interpreter = createInterpreter();
    const captureOptions = [];
    interpreter.setAnimationEnabled(false);
    interpreter.gifCapture = {
        captureFrame(_ms, options) {
            captureOptions.push(options);
        },
    };

    const oldRAF = globalThis.requestAnimationFrame;
    const oldCAF = globalThis.cancelAnimationFrame;
    globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(performance.now()), 0);
    globalThis.cancelAnimationFrame = (id) => clearTimeout(id);

    try {
        await interpreter.executeCommands('фон синій\nвперед 1');
        assert.equal(captureOptions[0].defer, true);
        assert.equal(captureOptions.at(-1).defer, false);
    } finally {
        interpreter.gifCapture = null;
        globalThis.requestAnimationFrame = oldRAF;
        globalThis.cancelAnimationFrame = oldCAF;
    }
});

await runAsyncTest('executeCommands applies random move distance using injected rng', async () => {
    const interpreter = createInterpreter({ rng: () => 0.5 });
    interpreter.setAnimationEnabled(false);

    const oldRAF = globalThis.requestAnimationFrame;
    const oldCAF = globalThis.cancelAnimationFrame;
    globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(performance.now()), 0);
    globalThis.cancelAnimationFrame = (id) => clearTimeout(id);

    try {
        const startX = interpreter.state.x;
        const startY = interpreter.state.y;
        await interpreter.executeCommands('вперед випадково');
        assert.equal(interpreter.state.x, startX);
        assert.notEqual(interpreter.state.y, startY);
        assert.equal(interpreter.wasBoundaryWarningShown(), false);
    } finally {
        globalThis.requestAnimationFrame = oldRAF;
        globalThis.cancelAnimationFrame = oldCAF;
    }
});

await runAsyncTest('executeCommands evaluates випадково range once per command', async () => {
    const rngValues = [0, 1];
    const interpreter = createInterpreter({ rng: () => rngValues.shift() ?? 1 });
    interpreter.setAnimationEnabled(false);

    const oldRAF = globalThis.requestAnimationFrame;
    const oldCAF = globalThis.cancelAnimationFrame;
    globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(performance.now()), 0);
    globalThis.cancelAnimationFrame = (id) => clearTimeout(id);

    try {
        const startY = interpreter.state.y;
        await interpreter.executeCommands('вперед випадково(10, 20)');
        assert.equal(Math.round(interpreter.state.y), Math.round(startY - 10));
        assert.equal(rngValues.length, 1, 'one rng value should remain if range is evaluated once');
    } finally {
        globalThis.requestAnimationFrame = oldRAF;
        globalThis.cancelAnimationFrame = oldCAF;
    }
});

await runAsyncTest('executeCommands reads кут live after turns', async () => {
    const interpreter = createInterpreter();
    interpreter.setAnimationEnabled(false);

    const oldRAF = globalThis.requestAnimationFrame;
    const oldCAF = globalThis.cancelAnimationFrame;
    globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(performance.now()), 0);
    globalThis.cancelAnimationFrame = (id) => clearTimeout(id);

    try {
        const startX = interpreter.state.x;
        await interpreter.executeCommands('праворуч 90\nвперед кут');
        assert.equal(Math.round(interpreter.state.x), Math.round(startX + 90));
    } finally {
        globalThis.requestAnimationFrame = oldRAF;
        globalThis.cancelAnimationFrame = oldCAF;
    }
});

await runAsyncTest('executeCommands normalizes кут from the initial upward direction', async () => {
    const interpreter = createInterpreter();
    interpreter.setAnimationEnabled(false);

    const oldRAF = globalThis.requestAnimationFrame;
    const oldCAF = globalThis.cancelAnimationFrame;
    globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(performance.now()), 0);
    globalThis.cancelAnimationFrame = (id) => clearTimeout(id);

    try {
        const startX = interpreter.state.x;
        await interpreter.executeCommands('ліворуч 90\nвперед кут');
        assert.equal(Math.round(interpreter.state.x), Math.round(startX - 270));
    } finally {
        globalThis.requestAnimationFrame = oldRAF;
        globalThis.cancelAnimationFrame = oldCAF;
    }
});

await runAsyncTest('executeCommands applies random goto target using injected rng', async () => {
    const interpreter = createInterpreter({ rng: () => 0.25 });
    interpreter.setAnimationEnabled(false);

    const oldRAF = globalThis.requestAnimationFrame;
    const oldCAF = globalThis.cancelAnimationFrame;
    globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(performance.now()), 0);
    globalThis.cancelAnimationFrame = (id) => clearTimeout(id);

    try {
        const startX = interpreter.state.x;
        const startY = interpreter.state.y;
        await interpreter.executeCommands('перейти в випадково');
        assert.notEqual(interpreter.state.x, startX);
        assert.notEqual(interpreter.state.y, startY);
        assert.equal(interpreter.wasBoundaryWarningShown(), false);
    } finally {
        globalThis.requestAnimationFrame = oldRAF;
        globalThis.cancelAnimationFrame = oldCAF;
    }
});

await runAsyncTest('executeCommands applies thickness and resets it on clear', async () => {
    const interpreter = createInterpreter();
    interpreter.setAnimationEnabled(false);

    const oldRAF = globalThis.requestAnimationFrame;
    const oldCAF = globalThis.cancelAnimationFrame;
    globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(performance.now()), 0);
    globalThis.cancelAnimationFrame = (id) => clearTimeout(id);

    try {
        await interpreter.executeCommands('товщина 7');
        assert.equal(interpreter.state.penSize, 7);
        assert.equal(interpreter.ctx.lineWidth, 7);

        await interpreter.executeCommands('очистити');
        assert.equal(interpreter.state.penSize, 1);
        assert.equal(interpreter.ctx.lineWidth, 1);
    } finally {
        globalThis.requestAnimationFrame = oldRAF;
        globalThis.cancelAnimationFrame = oldCAF;
    }
});

await runAsyncTest('executeCommands uses thickness when clamping to canvas bounds', async () => {
    const interpreter = createInterpreter();
    interpreter.setAnimationEnabled(false);

    const oldRAF = globalThis.requestAnimationFrame;
    const oldCAF = globalThis.cancelAnimationFrame;
    globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(performance.now()), 0);
    globalThis.cancelAnimationFrame = (id) => clearTimeout(id);

    try {
        await interpreter.executeCommands('товщина 50\nперейти в 10000 10000');
        assert.equal(interpreter.state.x, interpreter.canvas.width - 25);
        assert.equal(interpreter.state.y, 25);
    } finally {
        globalThis.requestAnimationFrame = oldRAF;
        globalThis.cancelAnimationFrame = oldCAF;
    }
});

runTest('reset restores default background color after custom background', () => {
    const interpreter = createInterpreter();
    interpreter.setBackgroundColor('бежевий');
    interpreter.state.penSize = 9;
    interpreter.applyContextSettings();
    assert.equal(String(interpreter.state.backgroundColor).toLowerCase(), String(COLOR_MAP['бежевий']).toLowerCase());
    assert.equal(String(interpreter.backgroundCanvas.style.backgroundColor).toLowerCase(), String(COLOR_MAP['бежевий']).toLowerCase());
    assert.equal(interpreter.state.penSize, 9);

    interpreter.reset();
    assert.equal(String(interpreter.state.backgroundColor).toLowerCase(), '#ffffff');
    assert.equal(String(interpreter.backgroundCanvas.style.backgroundColor).toLowerCase(), '#ffffff');
    assert.equal(interpreter.state.penSize, 1);
    assert.equal(interpreter.ctx.lineWidth, 1);
});

runTest('reset and goto use the same calibrated drawing origin as the grid overlay', () => {
    const interpreter = createInterpreter();

    assert.equal(interpreter.state.x, (interpreter.canvas.width / 2) + GRID_ALIGN_OFFSET_X);
    assert.equal(interpreter.state.y, (interpreter.canvas.height / 2) + GRID_ALIGN_OFFSET_Y);

    interpreter.performGoto(0, 0);
    assert.equal(interpreter.state.x, (interpreter.canvas.width / 2) + GRID_ALIGN_OFFSET_X);
    assert.equal(interpreter.state.y, (interpreter.canvas.height / 2) + GRID_ALIGN_OFFSET_Y);
});

runTest('custom background survives technical resize redraw until clear or reset', () => {
    const interpreter = createInterpreter();
    interpreter.setBackgroundColor('синій');

    interpreter.handleCanvasResize({
        deltaX: 20,
        deltaY: -10,
        oldWidth: 800,
        oldHeight: 600,
        newWidth: 840,
        newHeight: 620,
    });

    assert.equal(String(interpreter.state.backgroundColor).toLowerCase(), String(COLOR_MAP['синій']).toLowerCase());
    assert.equal(String(interpreter.backgroundCanvas.style.backgroundColor).toLowerCase(), String(COLOR_MAP['синій']).toLowerCase());
});

runTest('sequential background commands keep only the final background color in state', () => {
    const interpreter = createInterpreter();
    interpreter.setBackgroundColor('червоний');
    interpreter.setBackgroundColor('зелений');
    interpreter.setBackgroundColor('білий');

    assert.equal(String(interpreter.state.backgroundColor).toLowerCase(), String(COLOR_MAP['білий']).toLowerCase());
    assert.equal(String(interpreter.backgroundCanvas.style.backgroundColor).toLowerCase(), String(COLOR_MAP['білий']).toLowerCase());
});

runTest('clearToDefaultSheet resets custom background to white immediately', () => {
    const interpreter = createInterpreter();
    interpreter.setBackgroundColor('фіолетовий');

    interpreter.clearToDefaultSheet();

    assert.equal(String(interpreter.state.backgroundColor).toLowerCase(), '#ffffff');
    assert.equal(String(interpreter.backgroundCanvas.style.backgroundColor).toLowerCase(), '#ffffff');
});

runTest('builds Program AST for repeat and if', () => {
    const interpreter = createInterpreter();
    const ast = interpreter.parseTokensToAst([
        'repeat', '2', '(', 'forward', '5', ')',
        'if', '1', '=', '1', '(', 'left', '30', ')',
    ]);
    assert.equal(ast.type, 'Program');
    assert.equal(ast.body.length, 2);
    assert.equal(ast.body[0].type, 'RepeatStmt');
    assert.equal(ast.body[0].count.value, 2);
    assert.equal(ast.body[0].body.length, 1);
    assert.equal(ast.body[0].body[0].type, 'MoveStmt');
    assert.equal(ast.body[1].type, 'IfStmt');
    assert.equal(ast.body[1].condition.type, 'CompareCondition');
    assert.equal(ast.body[1].thenBody[0].type, 'TurnStmt');
});

runTest('AST runtime selects the else branch for a false comparison', () => {
    const interpreter = createInterpreter();
    const ast = interpreter.parseTokensToAst([
        'if', '1', '=', '2',
        '(', 'forward', '10', ')',
        'else', '(', 'backward', '10', ')',
    ]);
    const primitives = collectAstRuntimePrimitives(interpreter, ast);
    assert.deepEqual(primitives, [{ type: 'MoveStmt', direction: 'backward', value: 10 }]);
});

runTest('AST runtime evaluates identifier expressions in if conditions', () => {
    const interpreter = createInterpreter();
    const ast = interpreter.parseTokensToAst([
        'create', 'n', '=', '0',
        'if', 'n', '=', '0',
        '(', 'forward', '1', ')',
    ]);
    const primitives = collectAstRuntimePrimitives(interpreter, ast);
    assert.deepEqual(primitives, [{ type: 'MoveStmt', direction: 'forward', value: 1 }]);
});

runTest('builds AST for assignment and function definition/call', () => {
    const interpreter = createInterpreter();
    const ast = interpreter.parseTokensToAst([
        'create', 'step', '=', '5',
        'create', 'line', '(', 'n', ')', '(', 'forward', 'n', ')',
        'line', '(', 'step', '+', '2', ')',
    ]);
    assert.equal(ast.type, 'Program');
    assert.equal(ast.body.length, 3);
    assert.equal(ast.body[0].type, 'AssignmentStmt');
    assert.equal(ast.body[1].type, 'FunctionDefStmt');
    assert.deepEqual(ast.body[1].params, ['n']);
    assert.equal(ast.body[2].type, 'FunctionCallStmt');
    assert.equal(ast.body[2].args.length, 1);
});

runTest('AST runtime resolves function and later assignment values lazily', () => {
    const interpreter = createInterpreter();
    const ast = interpreter.parseTokensToAst([
        'create', 'step', '=', '5',
        'create', 'line', '(', 'n', ')', '(', 'forward', 'n', ')',
        'line', '(', 'step', '+', '2', ')',
        'step', '=', 'step', '+', '3',
        'forward', 'step',
    ]);
    const primitives = collectAstRuntimePrimitives(interpreter, ast);
    assert.deepEqual(primitives, [
        { type: 'MoveStmt', direction: 'forward', value: 7 },
        { type: 'MoveStmt', direction: 'forward', value: 8 },
    ]);
});

runTest('parseCodeToAst keeps span metadata', () => {
    const interpreter = createInterpreter();
    const ast = interpreter.parser.parseCodeToAst('forward 10\nright 90');
    assert.equal(ast.type, 'Program');
    assert.ok(ast.span);
    assert.equal(ast.body[0].type, 'MoveStmt');
    assert.ok(ast.body[0].span);
    assert.equal(ast.body[0].span.start.line, 1);
    assert.equal(ast.body[1].span.start.line, 2);
});

runTest('parses game statement into AST', () => {
    const interpreter = createInterpreter();
    const ast = interpreter.parseTokensToAst(['game', '(', 'forward', '1', ')']);
    assert.equal(ast.type, 'Program');
    assert.equal(ast.body.length, 1);
    assert.equal(ast.body[0].type, 'GameStmt');
    assert.equal(ast.body[0].body.length, 1);
    assert.equal(ast.body[0].body[0].type, 'MoveStmt');
});

await runAsyncTest('game loop starts and stops via stopExecution', async () => {
    const interpreter = createInterpreter();
    const runPromise = interpreter.executeCommands('game ( forward 1 )');
    setTimeout(() => interpreter.stopExecution(), 120);
    await assert.rejects(
        runPromise,
        (error) => error && error.name === 'RavlykError' && error.messageKey === 'EXECUTION_STOPPED_BY_USER'
    );
});

runTest('ast runtime error keeps line and column from span', () => {
    const interpreter = createInterpreter();
    const ast = interpreter.parser.parseCodeToAst('create x = 1\nforward missing');
    assert.throws(
        () => collectAstRuntimePrimitives(interpreter, ast),
        (error) => error
            && error.name === 'RavlykError'
            && error.messageKey === 'UNDEFINED_VARIABLE'
            && error.line === 2
            && typeof error.column === 'number'
    );
});

runTest('ast runtime undefined variable location points to identifier inside expression', () => {
    const interpreter = createInterpreter();
    const ast = interpreter.parser.parseCodeToAst('forward 1 + missing');
    assert.throws(
        () => collectAstRuntimePrimitives(interpreter, ast),
        (error) => error
            && error.name === 'RavlykError'
            && error.messageKey === 'UNDEFINED_VARIABLE'
            && error.line === 1
            && error.column === 13
            && error.token === 'missing'
    );
});

runTest('nested repeats that overflow MAX_COMMAND_QUEUE_LENGTH throw friendly error', () => {
    const interpreter = createInterpreter();
    // Two nested loops: 300 * 300 = 90000 > MAX_COMMAND_QUEUE_LENGTH (50000)
    const ast = interpreter.parser.parseCodeToAst('повторити 300 ( повторити 300 ( вперед 1 ) )');
    assert.throws(
        () => collectAstRuntimePrimitives(interpreter, ast),
        (error) => error && error.name === 'RavlykError' && error.messageKey === 'COMMAND_QUEUE_OVERFLOW'
    );
});

runTest('ast repeat above MAX_REPEATS_IN_LOOP throws friendly error', () => {
    const interpreter = createInterpreter();
    const ast = interpreter.parser.parseCodeToAst(`repeat ${MAX_REPEATS_IN_LOOP + 1} ( forward 1 )`);
    assert.throws(
        () => collectAstRuntimePrimitives(interpreter, ast),
        (error) => error && error.name === 'RavlykError' && error.messageKey === 'TOO_MANY_REPEATS_IN_LOOP'
    );
});

await runAsyncTest('stopExecution clears game loop timer immediately', async () => {
    const interpreter = createInterpreter();
    const runPromise = interpreter.executeCommands('game ( forward 1 )');
    await new Promise((resolve) => setTimeout(resolve, 20));
    interpreter.stopExecution();
    assert.equal(interpreter.gameLoopTimerId, null);
    await assert.rejects(
        runPromise,
        (error) => error && error.name === 'RavlykError' && error.messageKey === 'EXECUTION_STOPPED_BY_USER'
    );
});

await runAsyncTest('game loop keeps environment state between ticks', async () => {
    const interpreter = createInterpreter();
    const initialY = interpreter.state.y;
    const runPromise = interpreter.executeCommands('create step = 1 game ( forward step step = step + 1 )');

    const waitForAccumulatedMovement = async (minimumDelta, timeoutMs = 400) => {
        const startedAt = Date.now();
        while ((Date.now() - startedAt) < timeoutMs) {
            const deltaNow = initialY - interpreter.state.y;
            if (deltaNow >= minimumDelta) {
                return deltaNow;
            }
            await new Promise((resolve) => setTimeout(resolve, 10));
        }
        return initialY - interpreter.state.y;
    };

    const deltaBeforeStop = await waitForAccumulatedMovement(3);
    interpreter.stopExecution();
    await assert.rejects(
        runPromise,
        (error) => error && error.name === 'RavlykError' && error.messageKey === 'EXECUTION_STOPPED_BY_USER'
    );
    assert.ok(deltaBeforeStop >= 3, `expected accumulated movement >= 3, got ${deltaBeforeStop}`);
});

await runAsyncTest('game contract rejects top-level drawing command when game block exists', async () => {
    const interpreter = createInterpreter();
    await assert.rejects(
        interpreter.executeCommands('forward 5 game ( forward 1 )'),
        (error) => error
            && error.name === 'RavlykError'
            && error.message.includes('поза всіма дужками можна писати лише')
    );
});

runTest('lesson baseline snippets still parse and surface AST primitives', () => {
    const interpreter = createInterpreter();
    const samples = [
        'repeat 4 ( forward 100 right 90 )',
        'repeat 36 ( forward 10 right 10 )',
        'create square(side) ( repeat 4 ( forward side right 90 ) ) square(80)',
    ];
    for (const code of samples) {
        const ast = interpreter.parser.parseCodeToAst(code);
        const primitives = collectAstRuntimePrimitives(interpreter, ast);
        assert.ok(primitives.length > 0);
    }
});

await runAsyncTest('if inside repeat executes sequentially without getting stuck on IF command', async () => {
    const interpreter = createInterpreter();
    interpreter.setAnimationEnabled(false);

    const oldRAF = globalThis.requestAnimationFrame;
    const oldCAF = globalThis.cancelAnimationFrame;
    globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(performance.now()), 0);
    globalThis.cancelAnimationFrame = (id) => clearTimeout(id);

    try {
        await interpreter.executeCommands(
            'створити n = 0 повторити 8 ( n = n + 1 якщо n % 2 = 0 ( колір синій ) інакше ( колір червоний ) вперед 20 праворуч 45 )'
        );
    } finally {
        globalThis.requestAnimationFrame = oldRAF;
        globalThis.cancelAnimationFrame = oldCAF;
    }

    assert.equal(interpreter.isExecuting, false);
    assert.equal(String(interpreter.state.color).toLowerCase(), String(COLOR_MAP['синій']).toLowerCase());
});

await runAsyncTest('executeCommands uses variable value set inside if body (regression: ARCHITECTURE.md §7.1)', async () => {
    const interpreter = createInterpreter();
    interpreter.setAnimationEnabled(false);

    const oldRAF = globalThis.requestAnimationFrame;
    const oldCAF = globalThis.cancelAnimationFrame;
    globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(performance.now()), 0);
    globalThis.cancelAnimationFrame = (id) => clearTimeout(id);

    try {
        await interpreter.executeCommands(
            'створити x = 1\nякщо 1 = 1 (\n  x = 5\n)\nвперед x'
        );
    } finally {
        globalThis.requestAnimationFrame = oldRAF;
        globalThis.cancelAnimationFrame = oldCAF;
    }

    // Ravlyk should have moved forward 5 (x updated inside if body), not 1.
    // The starting x is canvas.width/2 ≈ 400. After moving forward 5 at angle -90°
    // (pointing up), y decreases by 5.
    assert.equal(Math.round(interpreter.state.y), Math.round(interpreter.canvas.height / 2 - 5 - 3));
});

await runAsyncTest('executeCommands evaluates compare-if against runtime assignment state', async () => {
    const interpreter = createInterpreter();
    interpreter.setAnimationEnabled(false);

    const oldRAF = globalThis.requestAnimationFrame;
    const oldCAF = globalThis.cancelAnimationFrame;
    globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(performance.now()), 0);
    globalThis.cancelAnimationFrame = (id) => clearTimeout(id);

    try {
        await interpreter.executeCommands(
            'створити n = 0 n = n + 2 якщо n = 2 ( колір синій ) інакше ( колір червоний )'
        );
    } finally {
        globalThis.requestAnimationFrame = oldRAF;
        globalThis.cancelAnimationFrame = oldCAF;
    }

    assert.equal(String(interpreter.state.color).toLowerCase(), String(COLOR_MAP['синій']).toLowerCase());
});

await runAsyncTest('executeCommands evaluates не condition against live state', async () => {
    const interpreter = createInterpreter();
    interpreter.setAnimationEnabled(false);

    const oldRAF = globalThis.requestAnimationFrame;
    const oldCAF = globalThis.cancelAnimationFrame;
    globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(performance.now()), 0);
    globalThis.cancelAnimationFrame = (id) => clearTimeout(id);

    try {
        await interpreter.executeCommands(
            'якщо не кут = 90 ( колір синій )\nправоруч 90\nякщо не кут = 90 ( колір червоний )'
        );
    } finally {
        globalThis.requestAnimationFrame = oldRAF;
        globalThis.cancelAnimationFrame = oldCAF;
    }

    assert.equal(String(interpreter.state.color).toLowerCase(), String(COLOR_MAP['синій']).toLowerCase());
});

await runAsyncTest('executeCommands restores default white sheet after clear command', async () => {
    const interpreter = createInterpreter();
    interpreter.setAnimationEnabled(false);

    const oldRAF = globalThis.requestAnimationFrame;
    const oldCAF = globalThis.cancelAnimationFrame;
    globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(performance.now()), 0);
    globalThis.cancelAnimationFrame = (id) => clearTimeout(id);

    try {
        await interpreter.executeCommands('фон золотий вперед 10 очистити');
    } finally {
        globalThis.requestAnimationFrame = oldRAF;
        globalThis.cancelAnimationFrame = oldCAF;
    }

    assert.equal(String(interpreter.state.backgroundColor).toLowerCase(), '#ffffff');
    assert.equal(String(interpreter.backgroundCanvas.style.backgroundColor).toLowerCase(), '#ffffff');
});
