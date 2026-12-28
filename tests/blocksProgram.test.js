import assert from 'node:assert/strict';
import { nearestSocket } from '../blocks/js/core/snap.js';
import { insertAt, liftTail, locate, maxId, moveOut, removeBlock, shiftBlock } from '../blocks/js/core/program.js';
import { runTest } from './testUtils.js';

const sample = () => [
    { id: 1 },
    { id: 2, blocks: [{ id: 3 }, { id: 4 }, { id: 5 }] },
    { id: 6 },
];
const shape = (list) => list.map((block) => (block.blocks ? [block.id, shape(block.blocks)] : block.id));

runTest('blocks touch: only nearby visible sockets attract a drop', () => {
    const viewport = { left: 0, top: 50, right: 300, bottom: 250 };
    const hidden = { left: 10, top: 8, right: 58, bottom: 48 };
    const first = { ...hidden, top: 60, bottom: 100 };
    const second = { ...first, left: 70, right: 118 };
    const near = (x, y) => nearestSocket([hidden, first, second], { x, y }, viewport);
    assert.equal(near(25, 51), first);
    assert.equal(near(68, 75), second);
    assert.equal(near(118, 114), second);
    assert.equal(near(129, 111), null);
    assert.equal(near(200, 80), null);
});

runTest('blocks program: a lifted tail can be placed at another point', () => {
    const program = sample();
    const tail = liftTail(program, 4);
    assert.deepEqual(shape(tail), [4, 5]);
    assert.deepEqual(shape(program), [1, [2, [3]], 6]);
    assert.equal(insertAt(program, tail, { parentId: null, index: 1 }), true);
    assert.deepEqual(shape(program), [1, 4, 5, [2, [3]], 6]);
    assert.deepEqual(liftTail(program, 99), []);
});

runTest('blocks program: inserting into a loop or a missing parent', () => {
    const program = sample();
    assert.equal(insertAt(program, [{ id: 7 }], { parentId: 2 }), true);
    assert.deepEqual(shape(program), [1, [2, [3, 4, 5, 7]], 6]);
    assert.equal(insertAt(program, [{ id: 8 }], { parentId: 99 }), false);
    assert.equal(insertAt(program, [{ id: 8 }], { parentId: 1 }), false);
    assert.equal(maxId(program), 7);
});

runTest('blocks program: shift, move out and remove', () => {
    const program = sample();
    assert.equal(shiftBlock(program, 3, 1), true);
    assert.equal(shiftBlock(program, 1, -1), false);
    assert.equal(moveOut(program, 5), true);
    assert.equal(moveOut(program, 1), false);
    assert.deepEqual(shape(program), [1, [2, [4, 3]], 5, 6]);
    assert.equal(locate(program, 3).parentId, 2);
    assert.equal(removeBlock(program, 2), true);
    assert.equal(removeBlock(program, 3), false);
    assert.deepEqual(shape(program), [1, 5, 6]);
});
