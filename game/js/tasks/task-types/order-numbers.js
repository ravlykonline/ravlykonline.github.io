import { t } from '../../i18n/index.js';
import { orderNumbersVariants } from '../task-data/order-numbers-variants.js';
import { createOrderBuilder, createTaskIntro } from '../task-ui-helpers.js';

function pickVariant(list, random) {
    const index = Math.floor(random() * list.length);
    return list[index];
}

export const OrderNumbersTask = {
    type: 'order-numbers',

    createTask({ random, options = {}, entry = {} }) {
        const direction = options.direction === 'desc' ? 'desc' : 'asc';
        const numbers = entry.variant?.numbers ?? pickVariant(orderNumbersVariants[direction], random);
        const correctOrder = [...numbers].sort((left, right) => direction === 'desc' ? right - left : left - right);
        const voiceKey = direction === 'desc' ? 'orderDesc' : 'orderAsc';

        return {
            id: entry.id ?? `${this.type}-${direction}-${numbers.join('-')}`,
            type: this.type,
            prompt: t(`taskUi.${voiceKey}Prompt`),
            instructions: t(`taskUi.${voiceKey}Instructions`),
            voiceKey,
            explanation: t('taskUi.orderExplanation', { order: correctOrder.join(', ') }),
            reward: { stars: 1 },
            direction,
            numbers,
            correctOrder: correctOrder.map((value) => `${value}`)
        };
    },

    render({ task, container, setStatus, onSolved }) {
        const builder = createOrderBuilder({
            task,
            values: task.numbers.map((value) => `${value}`),
            renderValue: (element, value) => { element.textContent = value; },
            setStatus,
            onSolved,
            hint: t('taskUi.orderHint')
        });
        container.append(createTaskIntro(task.instructions), builder);
    }
};
