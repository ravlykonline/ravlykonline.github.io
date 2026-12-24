/**
 * Полотно: той самий RavlykInterpreter, що й у головному редакторі.
 */
import { RavlykInterpreter } from '../../../js/modules/ravlykInterpreter.js';
import { createRavlykSprite, resizeCanvas, updateRavlykVisualsOnScreen } from '../../../js/modules/ui.js';
import { ERROR_MESSAGES, EXECUTION_TIMEOUT_MS } from '../../../js/modules/constants.js';

export function createStage({ box, canvas, backgroundCanvas, onNotice }) {
    createRavlykSprite(box);
    const interpreter = new RavlykInterpreter(
        canvas.getContext('2d', { willReadFrequently: true }),
        canvas,
        updateRavlykVisualsOnScreen,
        () => {},
        onNotice,
        { backgroundCanvas, backgroundCtx: backgroundCanvas.getContext('2d') },
    );

    const resize = () => resizeCanvas(canvas, interpreter.ctx, (meta) => {
        interpreter.applyContextSettings();
        interpreter.handleCanvasResize(meta);
    }, { linkedCanvases: [backgroundCanvas] });
    resize();
    interpreter.reset();
    new ResizeObserver(resize).observe(box);

    /** Стан поточного запуску або null; його читає цикл анімації інтерпретатора. */
    let control = null;

    return {
        /**
         * Виконує код із чистого полотна.
         * @param onLine викликається з номером рядка перед кожною командою малювання
         * @param onWaiting якщо задано, програма зупиняється після кожної команди
         *   й чекає на step() або finish()
         */
        async run(code, onLine, onWaiting) {
            interpreter.reset();
            control = {
                enabled: Boolean(onWaiting),
                requested: true,
                waiting: false,
                onWaiting,
                onCommand: (stmt) => onLine(stmt.span?.start?.line),
            };
            interpreter.stepControl = control;
            let timedOut = false;
            // Час, коли «Крок» чекає на дитину, не рахується.
            let elapsed = 0;
            let previous = Date.now();
            const timer = setInterval(() => {
                const now = Date.now();
                if (!control.waiting) elapsed += now - previous;
                previous = now;
                if (elapsed < EXECUTION_TIMEOUT_MS) return;
                timedOut = true;
                interpreter.stopExecution();
            }, 100);
            try {
                await interpreter.executeCommands(code);
            } catch (error) {
                if (timedOut) {
                    throw Object.assign(new Error(ERROR_MESSAGES.EXECUTION_TIMEOUT), {
                        name: 'RavlykError', messageKey: 'EXECUTION_TIMEOUT',
                    });
                }
                throw error;
            } finally {
                clearInterval(timer);
                interpreter.stepControl = null;
                control = null;
            }
        },
        /** Наступна команда; нічого не робить, поки попередня ще виконується. */
        step() {
            if (!control?.enabled || !control.waiting) return;
            control.waiting = false;
            control.requested = true;
        },
        /** Решта програми без зупинок. @returns чи було що продовжувати */
        finish() {
            if (!control?.enabled || !control.waiting) return false;
            control.enabled = false;
            control.waiting = false;
            return true;
        },
        /** Одразу після показу полотна, не чекаючи ResizeObserver. */
        resize,
        stop: () => interpreter.stopExecution(),
        reset: () => interpreter.reset(),
    };
}
