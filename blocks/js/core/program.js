/**
 * Операції над програмою — деревом блоків (чисті функції, без DOM).
 * Усі функції змінюють переданий масив на місці.
 */

/** Шукає блок і повертає { block, list, index, parentId } або null. */
export function locate(list, id, parentId = null) {
    for (let index = 0; index < list.length; index += 1) {
        const block = list[index];
        if (block.id === id) return { block, list, index, parentId };
        if (block.blocks) {
            const found = locate(block.blocks, id, block.id);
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

/** Вставляє блоки в точку { parentId, index }. false — такої точки немає. */
export function insertAt(program, blocks, { parentId = null, index } = {}) {
    const target = parentId === null ? program : locate(program, parentId)?.block.blocks;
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

/** Виносить блок із циклу одразу після цього циклу. */
export function moveOut(program, id) {
    const found = locate(program, id);
    if (!found || found.parentId === null) return false;
    const parent = locate(program, found.parentId);
    const [block] = found.list.splice(found.index, 1);
    parent.list.splice(parent.index + 1, 0, block);
    return true;
}

export function maxId(list) {
    return list.reduce((max, block) => Math.max(max, block.id, block.blocks ? maxId(block.blocks) : 0), 0);
}
