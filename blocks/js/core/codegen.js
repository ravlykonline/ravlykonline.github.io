/**
 * Блоки → код РАВЛИК. Той самий текст показується дитині й виконується
 * інтерпретатором головного редактора.
 */
import { blockDefinitions } from '../data/blocks.js';

const INDENT = '  ';

/**
 * @returns {{ code: string, lineByBlockId: Map<number, number>, blockIdByLine: Map<number, number> }}
 *   Номери рядків — з 1, як у повідомленнях парсера й у span вузлів AST.
 *   Для контейнера lineByBlockId вказує на заголовок, а blockIdByLine — ще й на
 *   «) інакше (» та «)».
 */
export function buildProgramCode(blocks) {
    const lines = [];
    const lineByBlockId = new Map();
    const blockIdByLine = new Map();

    const push = (text, depth, id) => {
        lines.push(`${INDENT.repeat(depth)}${text}`);
        blockIdByLine.set(lines.length, id);
    };

    const walk = (list, depth) => {
        for (const block of list) {
            const definition = blockDefinitions[block.type];
            push(definition.code(block), depth, block.id);
            lineByBlockId.set(block.id, lines.length);
            if (!definition.lists) continue;
            for (const { key, title } of definition.lists) {
                if (title) push(`) ${title} (`, depth, block.id);
                walk(block[key], depth + 1);
            }
            push(')', depth, block.id);
        }
    };

    walk(blocks, 0);
    return { code: lines.join('\n'), lineByBlockId, blockIdByLine };
}
