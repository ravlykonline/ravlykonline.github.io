import { setPictureOrText } from '../../ui/illustrations.js';
import { t } from '../../i18n/index.js';
import { createChoiceGrid, createTaskIntro } from '../task-ui-helpers.js';
import { shuffle } from './shuffle.js';

/**
 * «Чия це тінь?» — показуємо силует малюнка, дитина впізнає його серед варіантів.
 * Складність росте схожістю варіантів: рівень 1 — зовсім різні форми,
 * рівень 3 — майже однакові силуети.
 */
export const ShadowMatchTask = {
    type: 'shadow-match',

    createTask({ random, entry }) {
        const variant = entry.variant;
        return {
            id: entry.id,
            type: this.type,
            prompt: t('taskUi.shadowMatchPrompt'),
            instructions: t('taskUi.shadowMatchInstructions'),
            voiceKey: 'shadowMatch',
            explanation: variant.explanation,
            reward: { stars: 1 },
            promptItem: variant.promptItem,
            choices: shuffle(variant.choices, random),
            correctChoiceId: variant.correctChoiceId
        };
    },

    render({ task, container, setStatus, onSolved }) {
        const shadow = document.createElement('div');
        shadow.className = 'task-card task-card--centered task-card--prompt-item task-card--shadow';
        setPictureOrText(shadow, task.promptItem);
        // Назва малюнка підказала б відповідь, тому скрінрідер чує лише «Тінь».
        shadow.querySelector('.sr-only')?.remove();
        shadow.setAttribute('role', 'img');
        shadow.setAttribute('aria-label', t('taskUi.shadowLabel'));

        const choices = createChoiceGrid(task, onSolved, setStatus, '', 'task-option-btn--symbol', t('taskUi.shadowMatchHint'));
        container.append(createTaskIntro(task.instructions), shadow, choices);
    }
};
