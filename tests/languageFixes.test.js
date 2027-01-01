import assert from 'node:assert/strict';
import { createInterpreter } from './parserTestUtils.js';
import { collectAstRuntimePrimitives } from './astRuntimeTestUtils.js';
import { runTest, runAsyncTest } from './testUtils.js';
import { animateMove, animateTurn } from '../js/modules/interpreterAnimation.js';
import { performMove } from '../js/modules/interpreterDrawingOps.js';
import { drawEmbroideryStroke } from '../js/modules/interpreterEmbroidery.js';
import { createGifCapture } from '../js/modules/gifCapture.js';
import { createExecutionController } from '../js/modules/executionController.js';

const parse = (code) => createInterpreter().parser.parseCodeToAst(code);

function run(code) {
    const interpreter = createInterpreter();
    const ast = interpreter.parser.parseCodeToAst(code);
    return collectAstRuntimePrimitives(interpreter, ast);
}

const friendly = (key, text) => (error) => {
    assert.equal(error.name, 'RavlykError');
    if (key) assert.equal(error.messageKey, key, error.message);
    assert.ok(error.line > 0, `no line: ${error.message}`);
    assert.ok(!/NaN|Infinity|expression/.test(error.message), error.message);
    if (text) assert.match(error.message, text);
    return true;
};

runTest('C1 hyphenated colours work and subtraction stays subtraction', () => {
    const ast = parse('колір темно-синій\nфон Світло-Сірий\ncolor dark-blue');
    assert.deepEqual(ast.body.map((s) => s.colorArg.value), ['темно-синій', 'світло-сірий', 'dark-blue']);
    const moves = run('створити x = 10\nвперед x-1');
    assert.equal(moves[0].value, 9);
});

runTest('C2 the snail moves back after hitting the edge, same as in game mode', () => {
    const state = { x: 100, y: 100, angle: -90, isPenDown: false };
    const clamp = (x, y) => ({ boundedX: Math.max(5, Math.min(x, 195)), boundedY: Math.max(5, Math.min(y, 195)) });
    const move = (distance) => {
        const command = {};
        for (let frame = 0; frame < 2000; frame++) {
            const done = animateMove({
                commandObject: command, totalDistance: distance, deltaTime: 0.016, animationEnabled: true,
                moveSpeed: 200, state,
                performMove: (d) => performMove({ distance: d, state, ctx: {}, clampToCanvasBounds: clamp, applyContextSettings() {} }),
                infoNotifier: null, boundaryWarningShown: false, setBoundaryWarningShown() {}, outOfBoundsMessage: '',
            });
            if (done) return;
        }
        assert.fail('move never finished');
    };
    move(1000);
    assert.equal(state.y, 5);
    move(-100);
    assert.ok(Math.abs(state.y - 105) < 1e-6, String(state.y));
    // Diagonal into a wall ends where the instant (game) move ends.
    Object.assign(state, { x: 100, y: 100, angle: -45 });
    move(150);
    assert.ok(Math.abs(state.x - clamp(100 + 150 * Math.SQRT1_2, 0).boundedX) < 1e-6);
    assert.equal(state.y, 5);
});

runTest('C3 non-finite numbers give a friendly error with a line', () => {
    for (const code of [
        'вперед 1/0', 'праворуч випадково(1,5)/0', 'вперед випадково(1,5)/0', 'створити x = 5 % 0',
        'перейти 1/0 5', 'чекати 1/0', 'повторити 1/0 ( вперед 1 )',
    ]) {
        assert.throws(() => run(code), friendly('DIVISION_BY_ZERO'), code);
    }
    assert.throws(() => run('вперед 1e308 * 10'), friendly('NUMBER_NOT_FINITE'));
});

runTest('C3 a huge finite turn still finishes', () => {
    const command = {};
    let done = false;
    for (let frame = 0; frame < 2000 && !done; frame++) {
        done = animateTurn({ commandObject: command, totalAngle: 1e12, deltaTime: 0.016, animationEnabled: true, turnSpeed: 360, performTurn() {} });
    }
    assert.ok(done);
});

runTest('C4 a missing number is explained without "expression"', () => {
    for (const code of ['вперед', 'праворуч', 'створити x =', 'вперед 1 +', 'вперед )', 'повторити']) {
        assert.throws(() => parse(code), friendly('NUMBER_EXPECTED', /бракує числа/), code);
    }
});

runTest('C5 bracket errors name the right command', () => {
    for (const [code, name] of [
        ['якщо край вперед 1', 'якщо'], ['якщо край ( вперед 1', 'якщо'], ['грати вперед', 'грати'],
        ['грати ( вперед 1', 'грати'], ['якщо край ( вперед 1 ) інакше вперед 1', 'інакше'],
    ]) {
        assert.throws(() => parse(code), (error) => error.message.includes(`"${name}"`)
            && !error.message.includes('повторити') && error.line > 0, code);
    }
});

runTest('C7 colour errors carry a line and a sensible text', () => {
    assert.throws(() => run('вперед 1\nколір абракадабра'), friendly('UNKNOWN_COLOR'));
    assert.throws(() => run('фон веселка'), friendly('BACKGROUND_RAINBOW', /олівця/));
});

runTest('C13 object prototype names are not colours', () => {
    assert.throws(() => run('колір constructor'), friendly('UNKNOWN_COLOR'));
    assert.throws(() => createInterpreter().setColor('constructor'), { messageKey: 'UNKNOWN_COLOR' });
});

runTest('C8 blur and hidden page release pressed keys', () => {
    const interpreter = createInterpreter();
    interpreter.pressedKeys.add('arrowup');
    interpreter.onBlur();
    assert.equal(interpreter.pressedKeys.size, 0);
    interpreter.pressedKeys.add('arrowup');
    interpreter.onVisibilityChange();
    assert.equal(interpreter.pressedKeys.size, 0);
});

runTest('C8 focused buttons keep Space/Home/End unless the game uses the key', () => {
    const interpreter = createInterpreter();
    interpreter.gameLoopTimerId = 1;
    const button = { closest: () => button };
    const press = (key) => {
        let prevented = false;
        interpreter.onKeyDown({ key, target: button, cancelable: true, preventDefault() { prevented = true; } });
        return prevented;
    };
    assert.equal(press(' '), false);
    assert.equal(press('Home'), false);
    assert.equal(press('End'), false);
    assert.equal(press('ArrowUp'), true);
    interpreter.gameKeys = new Set([' ']);
    assert.equal(press(' '), true);
});

runTest('C9 long expressions in a loop exhaust the step budget quickly', () => {
    const long = Array(1500).fill('1').join('+');
    const started = Date.now();
    assert.throws(() => run(`створити x = 0\nпоки x < 1 (\n x = (${long}) * 0\n)`), friendly('COMMAND_QUEUE_OVERFLOW'));
    assert.ok(Date.now() - started < 3000);
});

runTest('C10 assigning to a reserved name is an error', () => {
    for (const code of ['кут = 90', 'клавіша = 1', 'повторити 2 ( край = 1 )']) {
        assert.throws(() => parse(code), friendly('VARIABLE_NAME_RESERVED'), code);
    }
});

runTest('C11 the space key works', () => {
    const interpreter = createInterpreter();
    for (const name of [' ', 'пробіл']) {
        const ast = interpreter.parser.parseCodeToAst(`якщо клавіша "${name}" ( вперед 1 )`);
        interpreter.pressedKeys.add(' ');
        assert.equal(collectAstRuntimePrimitives(interpreter, ast).length, 1, name);
    }
});

runTest('C12 embroidery draws when a 240 Hz frame moves less than a pixel', () => {
    let strokes = 0;
    const ctx = { lineWidth: 1, beginPath() {}, moveTo() {}, lineTo() {}, stroke() { strokes++; } };
    for (let x = 0; x < 100; x += 200 / 240) drawEmbroideryStroke(ctx, x, 0, x + 200 / 240, 0, 2);
    assert.ok(strokes >= 14, String(strokes));
});

runTest('C14 the same variable in both branches gets a specific hint', () => {
    assert.throws(
        () => parse('якщо край ( створити x = 1 ) інакше ( створити x = 2 )'),
        friendly('VARIABLE_DECLARED_IN_BOTH_BRANCHES', /перед "якщо"/),
    );
});

runTest('C15 GIF capture holds the full 20 second record limit', () => {
    const previousDocument = global.document;
    global.document = {
        createElement: () => ({
            getContext: () => ({
                fillRect() {}, drawImage() {},
                getImageData: (_x, _y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
            }),
        }),
    };
    let limit = null;
    const capture = createGifCapture({ canvas: { width: 640, height: 640 }, onLimit: (reason) => { limit = reason; } });
    capture.start();
    for (let elapsed = 0; elapsed < 20000; elapsed += 16) capture.captureFrame(16);
    capture.stop();
    assert.equal(limit, null);
    global.document = previousDocument;
});

function createController({ showWorkspace = () => {}, game = false, error = null } = {}) {
    const calls = { errors: [], stopped: 0 };
    let finish;
    const interpreter = {
        isExecuting: false, isPaused: false,
        prepareProgram: () => ({ body: game ? [{ type: 'GameStmt' }] : [] }),
        reset() {}, setAnimationEnabled() {}, setSpeed() {},
        executeProgram: () => (error ? Promise.reject(error) : new Promise((resolve) => { finish = resolve; })),
        stopExecution() { calls.stopped++; finish?.(); },
        wasBoundaryWarningShown: () => false,
    };
    const controller = createExecutionController({
        interpreter,
        codeEditor: { value: '' },
        editorUi: {
            setEditorErrorLine() {}, focusEditorLine() {},
            getFriendlyExecutionError: (_code, e) => ({ line: e.line, message: e.message }),
        },
        uiControls: { runBtn: {}, stopBtn: {}, clearBtn: {}, helpBtn: {}, exampleBlocks: [] },
        messages: { ERROR_MESSAGES: {}, SUCCESS_MESSAGES: {}, INFO_MESSAGES: {} },
        limits: { MAX_CODE_LENGTH_CHARS: 1000, EXECUTION_TIMEOUT_MS: 180000 },
        animationDefaults: {},
        uiHandlers: {
            showError: (message) => calls.errors.push(message), showInfoMessage() {}, showSuccessMessage() {},
            updateCommandIndicator() {}, showWorkspace,
        },
    });
    return { controller, interpreter, calls, finish: () => finish() };
}

async function withFakeClock(callback) {
    const originals = [global.setInterval, global.clearInterval, global.setTimeout, Date.now];
    let now = 0;
    const timers = new Set();
    global.setInterval = (fn) => { const timer = { fn }; timers.add(timer); return timer; };
    global.setTimeout = (fn, delay) => { const timer = { fn: () => { if (now >= delay) fn(); } }; timers.add(timer); return timer; };
    global.clearInterval = (timer) => timers.delete(timer);
    Date.now = () => now;
    try {
        await callback((ms) => {
            for (let left = ms; left > 0; left -= 1000) {
                now += 1000;
                timers.forEach((timer) => timer.fn());
            }
        });
    } finally {
        [global.setInterval, global.clearInterval, global.setTimeout, Date.now] = originals;
    }
}

await runAsyncTest('C6 the time limit skips game mode and paused time', async () => {
    await withFakeClock(async (advance) => {
        for (const game of [true, false]) {
            const harness = createController({ game });
            const running = harness.controller.executeSession('x');
            await Promise.resolve();
            harness.interpreter.isPaused = true;
            advance(600000);
            harness.interpreter.isPaused = false;
            advance(179000);
            assert.equal(harness.calls.stopped, 0, `game=${game}`);
            advance(600000);
            assert.equal(harness.calls.stopped > 0, !game, `game=${game}`);
            if (game) harness.finish();
            await running;
        }
    });
});

await runAsyncTest('U1 running shows the canvas and an error with a line returns to the editor', async () => {
    const shown = [];
    const error = Object.assign(new Error('ой'), { name: 'RavlykError', line: 2 });
    for (const kind of [undefined, 'step']) {
        shown.length = 0;
        const harness = createController({ showWorkspace: (target) => shown.push(target), error });
        await harness.controller.executeSession('x', { kind });
        assert.deepEqual(shown, ['canvas', 'editor']);
    }
});

await runAsyncTest('reduced motion still updates the snail and warns at the edge', async () => {
    const interpreter = createInterpreter();
    const sprites = [];
    const notices = [];
    interpreter.ravlykVisualUpdater = (state) => sprites.push({ x: state.x, angle: state.angle, isVisible: state.isVisible });
    interpreter.infoNotifier = (message) => notices.push(message);
    interpreter.setAnimationEnabled(false);
    const previousRaf = global.requestAnimationFrame;
    const previousCancel = global.cancelAnimationFrame;
    global.cancelAnimationFrame = clearTimeout;
    global.requestAnimationFrame = (callback) => setTimeout(() => callback(performance.now()), 0);
    try {
        await interpreter.executeCommands('праворуч 90\nвперед 100\nсховати');
        assert.deepEqual(sprites.at(-1), {
            x: interpreter.state.x, angle: interpreter.state.angle, isVisible: false,
        });
        assert.deepEqual(notices, []);
        await interpreter.executeCommands('вперед 5000');
        assert.equal(notices.length, 1);
        assert.equal(interpreter.wasBoundaryWarningShown(), true);
    } finally {
        global.requestAnimationFrame = previousRaf;
        global.cancelAnimationFrame = previousCancel;
    }
});

runTest('the rainbow changes colour in embroidery and with перейти', () => {
    const interpreter = createInterpreter();
    interpreter.setColor('веселка');
    const strokes = [];
    interpreter.ctx.stroke = () => strokes.push(interpreter.ctx.strokeStyle);
    interpreter.performGoto(100, 100);
    interpreter.performGoto(-100, 50);
    assert.equal(new Set(strokes).size, 2);
    strokes.length = 0;
    interpreter.state.isEmbroidery = true;
    for (let i = 0; i < 5; i++) interpreter.animateMove({}, 30, Infinity);
    assert.ok(new Set(strokes).size > 2);
});
