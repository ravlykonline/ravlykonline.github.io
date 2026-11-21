import { t } from '../../i18n/index.js';
import { createChoiceGrid, createTaskIntro, createTenFrames } from '../task-ui-helpers.js';
import { countAndMatchVariants } from '../task-data/count-and-match-variants.js';

function pickVariant(random) {
    const index = Math.floor(random() * countAndMatchVariants.length);
    return countAndMatchVariants[index];
}

export function explainCount(count) {
    return count > 10
        ? t('taskUi.countExplanationTens', { count, rest: count - 10 })
        : t('taskUi.countExplanation', { count });
}

export const CountAndMatchTask = {
    type: 'count-and-match',

    createTask({ random, entry = {} }) {
        const variant = entry.variant ?? pickVariant(random);
        return {
            id: entry.id ?? `${this.type}-${variant.id}`,
            type: this.type,
            prompt: t('taskUi.countAndMatchPrompt'),
            instructions: t('taskUi.countAndMatchInstructions'),
            voiceKey: 'countAndMatch',
            explanation: explainCount(variant.count),
            reward: { stars: 1 },
            count: variant.count,
            choices: variant.choices.map((choice) => ({ id: choice, label: choice })),
            correctChoiceId: variant.correctChoiceId
        };
    },

    render({ task, container, setStatus, onSolved }) {
        const group = document.createElement('div');
        group.className = 'task-card task-card--centered';
        group.append(createTenFrames(task.count, { listDots: true }));

        const choices = createChoiceGrid(task, onSolved, setStatus, '', '', t('taskUi.countAndMatchHint'));
        container.append(createTaskIntro(task.instructions), group, choices);
    }
};
