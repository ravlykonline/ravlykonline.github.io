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

    return {
        /**
         * Виконує код із чистого полотна.
         * @param onLine викликається з номером рядка перед кожною командою малювання
         */
        async run(code, onLine) {
            interpreter.reset();
            interpreter.stepControl = {
                enabled: false,
                onCommand: (stmt) => onLine(stmt.span?.start?.line),
            };
            let timedOut = false;
            const timer = setTimeout(() => {
                timedOut = true;
                interpreter.stopExecution();
            }, EXECUTION_TIMEOUT_MS);
            try {
                await interpreter.executeCommands(code);
            } catch (error) {
                if (timedOut) throw Object.assign(new Error(ERROR_MESSAGES.EXECUTION_TIMEOUT), { name: 'RavlykError' });
                throw error;
            } finally {
                clearTimeout(timer);
                interpreter.stepControl = null;
            }
        },
        /** Одразу після показу полотна, не чекаючи ResizeObserver. */
        resize,
        stop: () => interpreter.stopExecution(),
        reset: () => interpreter.reset(),
    };
}
