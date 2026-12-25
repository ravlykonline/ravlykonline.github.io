import { ERROR_MESSAGES } from './constants.js';
import { attachAstErrorLocation } from './interpreterAstEval.js';
import { normalizeConditionKey } from './keyNames.js';

export { normalizeConditionKey };

function createConditionValueError(node, fallbackNode) {
    const error = new Error(ERROR_MESSAGES.CONDITION_VALUE_INVALID);
    error.name = 'RavlykError';
    error.messageKey = 'CONDITION_VALUE_INVALID';
    attachAstErrorLocation(error, node);
    attachAstErrorLocation(error, fallbackNode);
    return error;
}

function evaluateCompareOp(left, right, op, condition) {
    if (!Number.isFinite(left)) {
        throw createConditionValueError(condition.left, condition);
    }
    if (!Number.isFinite(right)) {
        throw createConditionValueError(condition.right, condition);
    }
    if (op === '=') return left === right;
    if (op === '!=') return left !== right;
    if (op === '<') return left < right;
    if (op === '>') return left > right;
    if (op === '<=') return left <= right;
    if (op === '>=') return left >= right;
    return false;
}

export function evaluateAstCondition(condition, { evalAstNumberExpression, env, isAtCanvasEdge, pressedKeys }) {
    if (!condition || !condition.type) return false;
    if (condition.type === 'NotCondition') {
        return !evaluateAstCondition(condition.condition, { evalAstNumberExpression, env, isAtCanvasEdge, pressedKeys });
    }
    if (condition.type === 'CompareCondition') {
        const evaluateSide = (node) => {
            try {
                return evalAstNumberExpression(node, env);
            } catch (error) {
                if (error.messageKey === 'DIVISION_BY_ZERO' || error.messageKey === 'NUMBER_NOT_FINITE') {
                    throw createConditionValueError(node, condition);
                }
                throw error;
            }
        };
        const left = evaluateSide(condition.left);
        const right = evaluateSide(condition.right);
        return evaluateCompareOp(left, right, condition.op, condition);
    }
    if (condition.type === 'EdgeCondition') {
        return isAtCanvasEdge();
    }
    if (condition.type === 'KeyCondition') {
        const expected = normalizeConditionKey(condition.key);
        return pressedKeys.has(expected);
    }
    return false;
}
