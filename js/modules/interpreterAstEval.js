import { ERROR_MESSAGES } from './constants.js';

function createEvalError(messageKey, ...params) {
    const template = ERROR_MESSAGES[messageKey];
    const message = typeof template === 'function' ? template(...params) : template;
    const error = new Error(message || messageKey);
    error.name = 'RavlykError';
    error.messageKey = messageKey;
    return error;
}

export function attachAstErrorLocation(error, node) {
    if (!error || error.name !== 'RavlykError') return;
    if (typeof error.line === 'number' && error.line > 0) return;
    const span = node?.span;
    const pos = span?.start;
    if (!pos) return;
    error.line = pos.line;
    error.column = pos.column;
    error.token = pos.token || null;
}

export function evalAstNumberExpression(expr, env, options = {}) {
    const attachErrorLocation = options.attachAstErrorLocation || attachAstErrorLocation;
    const rng = typeof options.rng === 'function' ? options.rng : Math.random;
    const getCurrentAngle = typeof options.getCurrentAngle === 'function' ? options.getCurrentAngle : null;

    const evaluate = (node) => {
        if (!node || !node.type) return NaN;
        if (node.type === 'NumberLiteral') {
            return Number(node.value);
        }
        if (node.type === 'Identifier') {
            try {
                return env.get(node.name);
            } catch (error) {
                attachErrorLocation(error, node);
                throw error;
            }
        }
        if (node.type === 'CurrentAngleExpr') {
            return getCurrentAngle ? getCurrentAngle() : NaN;
        }
        if (node.type === 'UnaryExpr') {
            const value = evaluate(node.expr);
            if (node.op === '+') return +value;
            if (node.op === '-') return -value;
            return NaN;
        }
        if (node.type === 'BinaryExpr') {
            const left = evaluate(node.left);
            const right = evaluate(node.right);
            if (node.op === '+') return left + right;
            if (node.op === '-') return left - right;
            if (node.op === '*') return left * right;
            if ((node.op === '/' || node.op === '%') && right === 0) {
                const error = createEvalError('DIVISION_BY_ZERO');
                attachErrorLocation(error, node);
                throw error;
            }
            if (node.op === '/') return left / right;
            if (node.op === '%') return left % right;
            return NaN;
        }
        if (node.type === 'BuiltinCallExpr') {
            const value = evaluate(node.args?.[0]);
            if (node.fn === 'abs') return Math.abs(value);
            if (node.fn === 'sqrt') {
                if (value < 0) {
                    throw createEvalError('SQRT_NEGATIVE');
                }
                return Math.sqrt(value);
            }
            if (node.fn === 'randomRange') {
                const min = value;
                const max = evaluate(node.args?.[1]);
                if (!Number.isFinite(min) || !Number.isFinite(max) || max < min) {
                    throw createEvalError('RANDOM_RANGE_INVALID');
                }
                if (max === min) return min;
                const unit = rng();
                if (!Number.isFinite(unit) || unit < 0 || unit > 1) {
                    throw createEvalError('RANDOM_RANGE_INVALID');
                }
                return min + (max - min) * unit;
            }
            return NaN;
        }
        return NaN;
    };

    try {
        const result = evaluate(expr);
        // Unknown nodes stay NaN for the callers' own checks; overflow is reported here.
        if (result === Infinity || result === -Infinity) throw createEvalError('NUMBER_NOT_FINITE');
        return result;
    } catch (error) {
        attachErrorLocation(error, expr);
        throw error;
    }
}
