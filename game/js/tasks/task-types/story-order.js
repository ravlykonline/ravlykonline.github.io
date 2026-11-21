import { setPictureOrText } from '../../ui/illustrations.js';
import { t } from '../../i18n/index.js';
import { createOrderBuilder, createTaskIntro } from '../task-ui-helpers.js';
import { shuffle } from './shuffle.js';

/**
 * «Що спочатку, що потім?» — розставити малюнки в часовому порядку.
 * Рівень 1 — 3 очевидні кроки, рівень 3 — 4 кроки з неочевидним порядком.
 */
export const StoryOrderTask = {
    type: 'story-order',

    createTask({ random, entry }) {
        const steps = entry.variant.steps;
        let shuffled = shuffle(steps, random);
        // Ряд не має бути вже складеним правильно.
        if (shuffled.every((step, index) => step === steps[index])) shuffled = [...steps.slice(1), steps[0]];

        return {
            id: entry.id,
            type: this.type,
            prompt: t('taskUi.storyOrderPrompt'),
            instructions: t('taskUi.storyOrderInstructions'),
            voiceKey: 'storyOrder',
            explanation: entry.variant.explanation,
            reward: { stars: 1 },
            tokens: shuffled,
            correctOrder: [...steps]
        };
    },

    render({ task, container, setStatus, onSolved }) {
        const builder = createOrderBuilder({
            task,
            values: task.tokens,
            renderValue: (element, value) => setPictureOrText(element, value),
            setStatus,
            onSolved,
            hint: t('taskUi.storyOrderHint')
        });
        builder.classList.add('task-order--pictures');
        container.append(createTaskIntro(task.instructions), builder);
    }
};
