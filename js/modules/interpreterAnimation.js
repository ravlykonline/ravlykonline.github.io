const PEN_ANIMATION_DURATION_SECONDS = 0.2;

export function animatePen({
    commandObject,
    targetScale,
    deltaTime,
    animationEnabled,
    state,
}) {
    if (!animationEnabled) {
        state.scale = targetScale;
        return true;
    }

    if (typeof commandObject.animationProgress === 'undefined') {
        commandObject.animationProgress = 0;
        commandObject.startScale = state.scale;
    }

    commandObject.animationProgress += deltaTime;
    const progress = Math.min(commandObject.animationProgress / PEN_ANIMATION_DURATION_SECONDS, 1);
    state.scale = commandObject.startScale + (targetScale - commandObject.startScale) * progress;

    if (progress >= 1) {
        delete commandObject.animationProgress;
        delete commandObject.startScale;
        return true;
    }

    return false;
}

export function animateMove({
    commandObject,
    totalDistance,
    deltaTime,
    animationEnabled,
    moveSpeed,
    state,
    performMove,
    infoNotifier,
    boundaryWarningShown,
    setBoundaryWarningShown,
    outOfBoundsMessage,
}) {
    const warnAboutBoundary = () => {
        if (infoNotifier && !boundaryWarningShown) {
            infoNotifier(outOfBoundsMessage, 5000);
            setBoundaryWarningShown(true);
        }
    };

    if (!animationEnabled || deltaTime === Infinity || moveSpeed <= 0) {
        if (performMove(totalDistance)) warnAboutBoundary();
        delete commandObject.remainingDistance;
        return true;
    }

    if (typeof commandObject.remainingDistance === 'undefined') {
        commandObject.remainingDistance = totalDistance;
    }

    let currentMoveSpeed = moveSpeed;
    if (!state.isPenDown) {
        currentMoveSpeed *= 0.7;
    }

    const direction = Math.sign(commandObject.remainingDistance);
    const distanceThisFrame = Math.min(
        Math.abs(commandObject.remainingDistance),
        currentMoveSpeed * deltaTime
    ) * direction;

    const previousX = state.x;
    const previousY = state.y;
    const boundaryHit = performMove(distanceThisFrame);
    commandObject.remainingDistance -= distanceThisFrame;

    if (boundaryHit) {
        warnAboutBoundary();
        // Keep sliding along the wall (like an instant/game move) until nothing can change.
        const moved = Math.abs(state.x - previousX) > 1e-9 || Math.abs(state.y - previousY) > 1e-9;
        if (!moved && Math.abs(distanceThisFrame) > 1e-6) {
            delete commandObject.remainingDistance;
            return true;
        }
    }

    if (Math.abs(commandObject.remainingDistance) < 1e-6) {
        delete commandObject.remainingDistance;
        return true;
    }

    return false;
}

export function animateWait({
    commandObject,
    deltaTime,
}) {
    // Wait is always respected — it is a semantic pause, not a visual effect.
    // Exception: deltaTime === Infinity signals "instant/headless" mode (tests).
    if (deltaTime === Infinity) return true;

    if (typeof commandObject.elapsed === 'undefined') {
        commandObject.elapsed = 0;
    }

    commandObject.elapsed += deltaTime;

    if (commandObject.elapsed >= commandObject.seconds) {
        delete commandObject.elapsed;
        return true;
    }

    return false;
}

export function animateTurn({
    commandObject,
    totalAngle,
    deltaTime,
    animationEnabled,
    turnSpeed,
    performTurn,
}) {
    if (!animationEnabled || deltaTime === Infinity || turnSpeed <= 0) {
        performTurn(totalAngle);
        delete commandObject.remainingAngle;
        return true;
    }

    if (typeof commandObject.remainingAngle === 'undefined') {
        // Many full turns look the same as a few; do not spin for hours.
        commandObject.remainingAngle = Math.abs(totalAngle) > 3600 ? totalAngle % 360 : totalAngle;
    }

    const direction = Math.sign(commandObject.remainingAngle);
    const angleThisFrame = Math.min(
        Math.abs(commandObject.remainingAngle),
        turnSpeed * deltaTime
    ) * direction;

    performTurn(angleThisFrame);
    commandObject.remainingAngle -= angleThisFrame;

    if (Math.abs(commandObject.remainingAngle) < 1e-6) {
        delete commandObject.remainingAngle;
        return true;
    }

    return false;
}
