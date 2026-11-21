import { setPictureOrText } from '../../ui/illustrations.js';
import { t } from '../../i18n/index.js';
import { createChoiceGrid, createTaskIntro } from '../task-ui-helpers.js';

/**
 * «Скільки тут …?» — полічити лише потрібні предмети серед змішаних.
 * Тренує вибіркову увагу й лічбу; складність — кількість предметів і схожість відволікачів.
 */
export const CountKindTask = {
    type: 'count-kind',

    createTask({ entry }) {
        const variant = entry.variant;
        const count = variant.items.filter((item) => item === variant.target).length;
        return {
            id: entry.id,
            type: this.type,
            prompt: t('taskUi.countKindPrompt'),
            instructions: variant.question,
            voiceKey: entry.id,
            explanation: t('taskUi.countKindExplanation', { count }),
            reward: { stars: 1 },
            target: variant.target,
            items: variant.items,
            choices: variant.choices.map((choice) => ({ id: choice, label: choice })),
            correctChoiceId: variant.correctChoiceId
        };
    },

    render({ task, container, setStatus, onSolved }) {
        const field = document.createElement('div');
        field.className = 'task-card task-count-field';
        field.setAttribute('role', 'list');
        task.items.forEach((item) => {
            const cell = document.createElement('span');
            cell.className = 'task-count-field__item';
            cell.setAttribute('role', 'listitem');
            setPictureOrText(cell, item);
            field.append(cell);
        });

        const choices = createChoiceGrid(task, onSolved, setStatus, '', '', t('taskUi.countKindHint'));
        container.append(createTaskIntro(task.instructions), field, choices);
    }
};
