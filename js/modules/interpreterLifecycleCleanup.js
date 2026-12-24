export function destroyInterpreterLifecycle({
    runtime,
    cancelAnimationFrameFn,
    clearIntervalFn,
    windowRef,
}) {
    if (runtime.isDestroyed) return false;
    runtime.isDestroyed = true;

    if (runtime.animationFrameId) {
        cancelAnimationFrameFn(runtime.animationFrameId);
        runtime.animationFrameId = null;
    }

    if (runtime.gameLoopTimerId) {
        clearIntervalFn(runtime.gameLoopTimerId);
        runtime.gameLoopTimerId = null;
    }

    if (windowRef && typeof windowRef.removeEventListener === 'function') {
        windowRef.removeEventListener('keydown', runtime.onKeyDown);
        windowRef.removeEventListener('keyup', runtime.onKeyUp);
        windowRef.removeEventListener('blur', runtime.onBlur);
        globalThis.document?.removeEventListener?.('visibilitychange', runtime.onVisibilityChange);
    }

    runtime.gameLoopReject = null;
    runtime.shouldStop = true;
    runtime.isPaused = false;
    runtime.isExecuting = false;
    runtime.pressedKeys.clear();

    return true;
}
