/**
 * Операції над програмою — деревом блоків (чисті функції, без DOM).
 * Усі функції змінюють переданий масив на місці.
 */

/** Назви властивостей блока, у яких лежать вкладені списки, у порядку рядків коду. */
const LIST_KEYS = ['blocks', 'elseBlocks'];

/** Вкладені списки блока: [{ key, list }]. */
export const childLists = (block) => LIST_KEYS.filter((key) => block[key]).map((key) => ({ key, list: block[key] }));

/** Шукає блок і повертає { block, list, index, parentId, listKey } або null. */
export function locate(list, id, parentId = null, listKey = null) {
    for (let index = 0; index < list.length; index += 1) {
        const block = list[index];
        if (block.id === id) return { block, list, index, parentId, listKey };
        for (const child of childLists(block)) {
            const found = locate(child.list, id, block.id, child.key);
            if (found) return found;
        }
    }
    return null;
}

/** «Хвіст»: блок і всі під ним у тому ж списку. Вилучає з програми й повертає. */
export function liftTail(program, id) {
    const found = locate(program, id);
    return found ? found.list.splice(found.index) : [];
}

/** Вставляє блоки в точку { parentId, listKey, index }. false — такої точки немає. */
export function insertAt(program, blocks, { parentId = null, listKey = 'blocks', index } = {}) {
    const target = parentId === null ? program : locate(program, parentId)?.block[listKey];
    if (!target) return false;
    const position = Number.isInteger(index) ? Math.max(0, Math.min(target.length, index)) : target.length;
    target.splice(position, 0, ...blocks);
    return true;
}

export function removeBlock(program, id) {
    const found = locate(program, id);
    if (!found) return false;
    found.list.splice(found.index, 1);
    return true;
}

/** Міняє блок із сусідом: delta = -1 (вище) або 1 (нижче). */
export function shiftBlock(program, id, delta) {
    const found = locate(program, id);
    const other = found ? found.index + delta : -1;
    if (!found || other < 0 || other >= found.list.length) return false;
    [found.list[found.index], found.list[other]] = [found.list[other], found.list[found.index]];
    return true;
}

/** Виносить блок із циклу чи умови одразу після них. */
export function moveOut(program, id) {
    const found = locate(program, id);
    if (!found || found.parentId === null) return false;
    const parent = locate(program, found.parentId);
    const [block] = found.list.splice(found.index, 1);
    parent.list.splice(parent.index + 1, 0, block);
    return true;
}

/** Функція, у тілі якої стоїть блок; null — блок належить самій програмі. */
export function functionAround(program, id) {
    let parent = locate(program, locate(program, id)?.parentId);
    while (parent && parent.block.type !== 'function') parent = locate(program, parent.parentId);
    return parent?.block ?? null;
}

/** Найближчий цикл «поки», у якому стоїть блок (або сам блок), у межах тієї самої функції; null — такого немає. */
export function whileAround(program, id) {
    let found = locate(program, id);
    while (found && found.block.type !== 'while') {
        found = found.block.type === 'function' ? null : locate(program, found.parentId);
    }
    return found?.block ?? null;
}

/** Скільки блоків у списку разом із вкладеними. */
export function countBlocks(list) {
    return list.reduce((sum, block) => sum + 1 + childLists(block).reduce((inner, child) => inner + countBlocks(child.list), 0), 0);
}

export function maxId(list) {
    return list.reduce((max, block) => Math.max(max, block.id, ...childLists(block).map((child) => maxId(child.list))), 0);
}
