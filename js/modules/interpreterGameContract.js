function defaultCreateError(messageKey) {
    const error = new Error(messageKey);
    error.messageKey = messageKey;
    return error;
}

export function hasGameStatement(node) {
    if (!node || typeof node !== 'object') return false;
    if (node.type === 'GameStmt') return true;
    if (Array.isArray(node.body) && node.body.some((item) => hasGameStatement(item))) return true;
    if (Array.isArray(node.thenBody) && node.thenBody.some((item) => hasGameStatement(item))) return true;
    if (Array.isArray(node.elseBody) && node.elseBody.some((item) => hasGameStatement(item))) return true;
    return false;
}

function usesVariable(expr, name) {
    if (!expr || typeof expr !== 'object') return false;
    if (expr.type === 'Identifier' && expr.name === name) return true;
    return Object.values(expr).some((child) => usesVariable(child, name));
}

// `створити x = 0` inside `грати` runs on every game step, so a counter like
// `x = x + 1` never grows. Returns the name of such a variable, or null.
// Counters of an inner loop are fine and are not reported.
export function findVariableResetEachTick(programAst) {
    const game = programAst?.body?.find((stmt) => stmt?.type === 'GameStmt');
    const created = new Set();

    const visit = (stmts) => {
        for (const stmt of stmts || []) {
            if (stmt?.type === 'AssignmentStmt') {
                if (stmt.declaredWithCreate) created.add(stmt.name);
                else if (created.has(stmt.name) && usesVariable(stmt.expr, stmt.name)) return stmt.name;
            }
            if (stmt?.type === 'IfStmt') {
                const found = visit(stmt.thenBody) || visit(stmt.elseBody);
                if (found) return found;
            }
        }
        return null;
    };
    return visit(game?.body);
}

export function validateGameProgramContract(programAst, options = {}) {
    const createError = options.createError || defaultCreateError;
    const hasGameStatementFn = options.hasGameStatementFn || hasGameStatement;

    if (!programAst || !Array.isArray(programAst.body)) return;
    const topLevelStatements = programAst.body;
    const topLevelGameBlocks = topLevelStatements.filter((stmt) => stmt?.type === 'GameStmt');
    if (topLevelGameBlocks.length === 0) return;
    if (topLevelGameBlocks.length > 1) {
        throw createError('GAME_MODE_SINGLE_BLOCK');
    }

    for (const stmt of topLevelStatements) {
        if (!stmt || !stmt.type) continue;
        if (stmt.type === 'GameStmt') {
            if (hasGameStatementFn({ type: 'Program', body: stmt.body || [] })) {
                throw createError('GAME_MODE_NESTED_BLOCK');
            }
            continue;
        }
        if (stmt.type === 'AssignmentStmt') continue;
        if (stmt.type === 'FunctionDefStmt') {
            if (hasGameStatementFn({ type: 'Program', body: stmt.body || [] })) {
                throw createError('GAME_MODE_NESTED_BLOCK');
            }
            continue;
        }
        throw createError('GAME_MODE_TOP_LEVEL_ONLY');
    }
}
