// js/modules/ravlykInterpreter.js
import {
    DEFAULT_CANVAS_BACKGROUND, DEFAULT_PEN_COLOR, DEFAULT_PEN_SIZE, RAVLYK_INITIAL_ANGLE,
    DEFAULT_MOVE_PIXELS_PER_SECOND, DEFAULT_TURN_DEGREES_PER_SECOND,
    COLOR_REGISTRY,
    GRID_ALIGN_OFFSET_X,
    GRID_ALIGN_OFFSET_Y,
} from './constants.js';
import { RavlykParser, RavlykError } from './ravlykParser.js';
import {
    getBoundaryMarginForState,
    clampToCanvasBoundsByMargin,
    isAtCanvasEdgeByMargin,
} from './interpreterBoundary.js';
import {
    normalizeConditionKey as normalizeConditionKeyHelper,
} from './interpreterConditions.js';
import { getPressedKeyNames } from './keyNames.js';
import {
    stopGameLoopRuntime,
} from './interpreterGameLoop.js';
import {
    evalAstNumberExpression as evalAstNumberExpressionHelper,
    attachAstErrorLocation as attachAstErrorLocationHelper,
} from './interpreterAstEval.js';
import { destroyInterpreterLifecycle } from './interpreterLifecycleCleanup.js';
import {
    stopExecutionRuntime,
    pauseExecutionRuntime,
    resumeExecutionRuntime,
    wasBoundaryWarningShownRuntime,
} from './interpreterRuntimeState.js';
import {
    handlePrimitiveAstStatementRuntime,
    validateGameProgramContractRuntime,
    executeGameProgramRuntime,
    prepareProgramRuntime,
    executeProgramRuntime,
    executeCommandsRuntime,
    runAstAnimationWithRuntime,
    animatePenRuntime,
    animateMoveRuntime,
    animateTurnRuntime,
    animateWaitRuntime,
    setColorRuntime,
    setBackgroundColorRuntime,
    clearScreenRuntime,
    clearToDefaultSheetRuntime,
    performGotoRuntime,
    performHomeRuntime,
    setEmbroideryModeRuntime,
} from './ravlykInterpreterRuntime.js';
import { createRandomResolver } from './randomResolver.js';
import { applyBackgroundLayer } from './backgroundLayer.js';
import { drawLinenBackground } from './interpreterEmbroidery.js';

// State coordinates track the turtle tip (not sprite center),
// so a large visual radius causes premature edge triggers.
const RAVLYK_VISUAL_BOUNDARY_RADIUS_PX = 0;

export class RavlykInterpreter {
    constructor(context, canvas, ravlykVisualUpdater, commandIndicatorUpdater, infoNotifier, options = {}) {
        this.ctx = context;
        this.canvas = canvas;
        this.backgroundCanvas = options.backgroundCanvas || null;
        this.backgroundCtx = options.backgroundCtx || null;
        this.ravlykVisualUpdater = ravlykVisualUpdater;
        this.commandIndicatorUpdater = commandIndicatorUpdater;
        this.infoNotifier = infoNotifier;
        this.onStateChanged = typeof options.onStateChanged === 'function' ? options.onStateChanged : null;
        this.onPrimitiveCompleted = typeof options.onPrimitiveCompleted === 'function' ? options.onPrimitiveCompleted : null;

        this.state = {
            x: 0,
            y: 0,
            angle: RAVLYK_INITIAL_ANGLE,
            isPenDown: true,
            color: DEFAULT_PEN_COLOR,
            backgroundColor: DEFAULT_CANVAS_BACKGROUND,
            penSize: DEFAULT_PEN_SIZE,
            isRainbow: false,
            rainbowHue: 0,
            isEmbroidery: false,
            isVisible: true,
            scale: 1.0 // Animation scale factor
        };

        this.config = {
            animationEnabled: true,
            moveSpeed: DEFAULT_MOVE_PIXELS_PER_SECOND,
            turnSpeed: DEFAULT_TURN_DEGREES_PER_SECOND,
            gameTickMs: 50,
            rng: typeof options.rng === 'function' ? options.rng : Math.random,
        };
        this.randomResolver = createRandomResolver({
            rng: this.config.rng,
            colorRegistry: COLOR_REGISTRY,
        });

        this.isExecuting = false;
        this.shouldStop = false;
        this.isPaused = false;
        this.animationFrameId = null;
        this.gameLoopTimerId = null;
        this.gameLoopReject = null;
        this.boundaryWarningShown = false;
        this.isDestroyed = false;
        this.parser = new RavlykParser();
        this.pressedKeys = new Set();
        this.scrollControlKeys = new Set(["arrowup", "arrowdown", "arrowleft", "arrowright", " ", "spacebar", "pageup", "pagedown", "home", "end"]);
        this.gameKeys = new Set();
        // Physical key -> its names. A key is released by its place on the keyboard,
        // because Shift or a new layout may change its letter while it is held.
        this.heldKeys = new Map();
        const releaseAllKeys = () => {
            this.heldKeys.clear();
            this.pressedKeys.clear();
        };
        this.onBlur = releaseAllKeys;
        this.onVisibilityChange = releaseAllKeys;
        this.onKeyDown = (event) => {
            if (!event || typeof event.key !== "string") return;
            const key = event.key.toLowerCase();
            const names = getPressedKeyNames(event);
            this.heldKeys.set(event.code || key, names);
            names.forEach((name) => this.pressedKeys.add(name));
            const isGameLoopActive = this.gameLoopTimerId !== null;
            if (isGameLoopActive && this.scrollControlKeys.has(key) && event.cancelable) {
                // A focused button keeps Space/Home/End, unless the game itself uses that key.
                const onControl = event.target?.closest?.('button, a[href], summary, [role="button"], [role="tab"]');
                if (onControl && [' ', 'spacebar', 'home', 'end'].includes(key) && !this.gameKeys.has(key)) return;
                event.preventDefault();
            }
        };
        this.onKeyUp = (event) => {
            if (!event || typeof event.key !== "string") return;
            const key = event.key.toLowerCase();
            const names = this.heldKeys.get(event.code || key) || [key];
            this.heldKeys.delete(event.code || key);
            const stillHeld = new Set([...this.heldKeys.values()].flat());
            names.filter((name) => !stillHeld.has(name)).forEach((name) => this.pressedKeys.delete(name));
        };
        if (typeof window !== "undefined" && window.addEventListener) {
            window.addEventListener("keydown", this.onKeyDown);
            window.addEventListener("keyup", this.onKeyUp);
            window.addEventListener("blur", this.onBlur);
        }
        if (typeof document !== "undefined" && document.addEventListener) {
            document.addEventListener("visibilitychange", this.onVisibilityChange);
        }

        this.reset();
    }

    reset() {
        this.state.x = (this.canvas.width / 2) + GRID_ALIGN_OFFSET_X;
        this.state.y = (this.canvas.height / 2) + GRID_ALIGN_OFFSET_Y;
        this.state.angle = RAVLYK_INITIAL_ANGLE;
        this.state.isPenDown = true;
        this.state.color = DEFAULT_PEN_COLOR;
        this.state.backgroundColor = DEFAULT_CANVAS_BACKGROUND;
        this.state.penSize = DEFAULT_PEN_SIZE;
        this.state.isRainbow = false;
        this.state.rainbowHue = 0;
        this.state.isEmbroidery = false;
        this.state.isVisible = true;
        this.state.scale = 1.0;
        this.boundaryWarningShown = false;

        if (this.animationFrameId) {
            cancelAnimationFrame(this.animationFrameId);
            this.animationFrameId = null;
        }
        this.stopGameLoop();
        this.isExecuting = false;
        this.shouldStop = false;
        this.isPaused = false;
        this.parser.resetUserState();

        if (this.backgroundCanvas && this.backgroundCanvas.style) {
            this.backgroundCanvas.style.backgroundColor = this.state.backgroundColor;
        } else if (this.canvas && this.canvas.style) {
            this.canvas.style.backgroundColor = this.state.backgroundColor;
        }
        this.clearScreen();
        this.applyContextSettings();
        this.updateRavlykVisualState();
        this.commandIndicatorUpdater(null, -1);
        this.notifyStateChanged('reset');
    }

    setStateObservers({ onStateChanged = null, onPrimitiveCompleted = null } = {}) {
        this.onStateChanged = onStateChanged;
        this.onPrimitiveCompleted = onPrimitiveCompleted;
    }

    notifyStateChanged(reason = 'state') {
        if (typeof this.onStateChanged === 'function') this.onStateChanged(this.state, this.canvas, reason);
    }

    notifyPrimitiveCompleted(primitive) {
        this.notifyStateChanged('primitive');
        if (typeof this.onPrimitiveCompleted === 'function') this.onPrimitiveCompleted(primitive, this.state, this.canvas);
    }

    applyContextSettings() {
        this.ctx.strokeStyle = this.state.isRainbow ? `hsl(${this.state.rainbowHue}, 100%, 50%)` : this.state.color;
        this.ctx.lineWidth = this.state.penSize;
        this.ctx.lineCap = "round";
        this.ctx.lineJoin = "round";
    }

    // Reduced motion skips the in-between frames, never the final position.
    updateRavlykVisualState() {
        if (this.ravlykVisualUpdater) {
            this.ravlykVisualUpdater(this.state, this.canvas);
        }
    }

    getBoundaryMargin() {
        return getBoundaryMarginForState(this.state, RAVLYK_VISUAL_BOUNDARY_RADIUS_PX);
    }

    clampToCanvasBounds(x, y) {
        const margin = this.getBoundaryMargin();
        return clampToCanvasBoundsByMargin(x, y, this.canvas.width, this.canvas.height, margin);
    }

    isAtCanvasEdge() {
        const margin = this.getBoundaryMargin();
        return isAtCanvasEdgeByMargin(this.state.x, this.state.y, this.canvas.width, this.canvas.height, margin);
    }

    setAnimationEnabled(enabled) {
        this.config.animationEnabled = !!enabled;
    }

    setSpeed(moveSpeed, turnSpeed) {
        this.config.moveSpeed = moveSpeed > 0 ? moveSpeed : DEFAULT_MOVE_PIXELS_PER_SECOND;
        this.config.turnSpeed = turnSpeed > 0 ? turnSpeed : DEFAULT_TURN_DEGREES_PER_SECOND;
    }

    tokenize(codeStr) {
        return this.parser.tokenize(codeStr);
    }

    parseTokensToAst(tokens, depth = 0, substitutions = {}, tokenMeta = null) {
        return this.parser.parseTokensToAst(tokens, depth, substitutions, tokenMeta);
    }
    evalAstNumberExpression(expr, env) {
        return evalAstNumberExpressionHelper(expr, env, {
            attachAstErrorLocation: (error, node) => this.attachAstErrorLocation(error, node),
            rng: this.config.rng,
            getCurrentAngle: () => this.getCurrentAngle(),
        });
    }

    getCurrentAngle() {
        const angle = Number(this.state?.angle);
        if (!Number.isFinite(angle)) return NaN;
        // An animated turn is a sum of small parts, so 90 may arrive as 90.00000000000001.
        const rounded = Math.round((angle - RAVLYK_INITIAL_ANGLE) * 1e6) / 1e6;
        return (rounded % 360 + 360) % 360;
    }

    attachAstErrorLocation(error, node) {
        attachAstErrorLocationHelper(error, node);
    }

    handlePrimitiveAstStatement(stmt, env, mode, outputQueue = null) {
        return handlePrimitiveAstStatementRuntime(this, stmt, env, mode, outputQueue);
    }

    validateGameProgramContract(programAst) {
        return validateGameProgramContractRuntime(programAst);
    }

    stopGameLoop(optionalError = undefined) {
        stopGameLoopRuntime(this, optionalError);
    }

    executeGameProgram(programAst) {
        return executeGameProgramRuntime(this, programAst);
    }

    prepareProgram(commandsString) {
        return prepareProgramRuntime(this, commandsString);
    }

    async executeProgram(programAst) {
        return executeProgramRuntime(this, programAst);
    }

    async executeCommands(commandsString) {
        return executeCommandsRuntime(this, commandsString);
    }

    normalizeConditionKey(rawKey) {
        return normalizeConditionKeyHelper(rawKey);
    }

    async runAstAnimation(programAst) {
        return runAstAnimationWithRuntime(this, programAst);
    }

    animatePen(commandObject, targetScale, deltaTime) {
        return animatePenRuntime(this, commandObject, targetScale, deltaTime);
    }

    animateMove(commandObject, totalDistance, deltaTime) {
        return animateMoveRuntime(this, commandObject, totalDistance, deltaTime);
    }

    animateTurn(commandObject, totalAngle, deltaTime) {
        return animateTurnRuntime(this, commandObject, totalAngle, deltaTime);
    }

    animateWait(commandObject, deltaTime) {
        return animateWaitRuntime(this, commandObject, deltaTime);
    }

    setColor(colorName) {
        return setColorRuntime(this, colorName);
    }

    setBackgroundColor(colorName) {
        return setBackgroundColorRuntime(this, colorName);
    }

    clearScreen() {
        return clearScreenRuntime(this);
    }

    clearToDefaultSheet() {
        const result = clearToDefaultSheetRuntime(this);
        this.notifyStateChanged('clear');
        return result;
    }

    performGoto(logicalX, logicalY) {
        return performGotoRuntime(this, logicalX, logicalY);
    }

    performHome() {
        const result = performHomeRuntime(this);
        this.notifyStateChanged('home');
        return result;
    }

    setEmbroideryMode(on) {
        return setEmbroideryModeRuntime(this, on);
    }

    handleCanvasResize(resizeMeta = null) {
        if (
            resizeMeta &&
            Number.isFinite(resizeMeta.deltaX) &&
            Number.isFinite(resizeMeta.deltaY)
        ) {
            this.state.x += resizeMeta.deltaX;
            this.state.y += resizeMeta.deltaY;
        }
        if (this.state.isEmbroidery && this.backgroundCtx && this.backgroundCanvas) {
            drawLinenBackground(
                this.backgroundCtx,
                this.backgroundCanvas.width,
                this.backgroundCanvas.height,
                this.state.backgroundColor
            );
        } else {
            applyBackgroundLayer({
                canvas: this.canvas,
                backgroundCanvas: this.backgroundCanvas,
                backgroundCtx: this.backgroundCtx,
                backgroundColor: this.state.backgroundColor,
            });
        }
        this.applyContextSettings();
        this.updateRavlykVisualState();
        this.notifyStateChanged('resize');
    }

    stopExecution() {
        stopExecutionRuntime({
            runtime: this,
            createStopError: () => new RavlykError("EXECUTION_STOPPED_BY_USER"),
            stopGameLoop: (error) => this.stopGameLoop(error),
        });
    }

    destroy() {
        destroyInterpreterLifecycle({
            runtime: this,
            cancelAnimationFrameFn: typeof cancelAnimationFrame === "function" ? cancelAnimationFrame : (() => {}),
            clearIntervalFn: typeof clearInterval === "function" ? clearInterval : (() => {}),
            windowRef: typeof window !== "undefined" ? window : null,
        });
    }

    pauseExecution() {
        pauseExecutionRuntime({ runtime: this });
    }

    resumeExecution() {
        resumeExecutionRuntime({ runtime: this });
    }
    
    wasBoundaryWarningShown() {
        return wasBoundaryWarningShownRuntime({ runtime: this });
    }

    getCanvasBackgroundColor() {
        return this.state.backgroundColor;
    }

    getBackgroundCanvas() {
        return this.backgroundCanvas;
    }
}
