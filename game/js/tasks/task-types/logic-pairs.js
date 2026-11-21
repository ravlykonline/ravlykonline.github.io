import { setPictureOrText } from '../../ui/illustrations.js';
import { t } from '../../i18n/index.js';
import { logicPairsVariants } from '../task-data/logic-pairs-variants.js';
import { createChoiceGrid, createTaskIntro } from '../task-ui-helpers.js';
import { shuffle } from './shuffle.js';

function pickVariant(random) {
    const index = Math.floor(random() * logicPairsVariants.length);
    return logicPairsVariants[index];
}

export const LogicPairsTask = {
    type: 'logic-pairs',

    createTask({ random, entry = {} }) {
        const variant = entry.variant ?? pickVariant(random);
        const shuffledChoices = shuffle(variant.choices, random);
        return {
            id: entry.id ?? `${this.type}-${variant.id}`,
            type: this.type,
            prompt: t('taskUi.logicPairsPrompt'),
            instructions: variant.question ?? t('taskUi.logicPairsInstructions'),
            voiceKey: variant.question ? entry.id : 'logicPairs',
            explanation: variant.explanation,
            reward: { stars: 1 },
            promptItem: variant.promptItem,
            choices: shuffledChoices,
            correctChoiceId: variant.correctChoiceId
        };
    },

    render({ task, container, setStatus, onSolved }) {
        const intro = createTaskIntro(task.instructions);

        const promptCard = document.createElement('div');
        promptCard.className = 'task-card task-card--centered task-card--prompt-item';
        setPictureOrText(promptCard, task.promptItem);

        const choices = createChoiceGrid(
            task,
            onSolved,
            setStatus,
            'task-options-grid--logic-pairs',
            'task-option-btn--symbol',
            t('taskUi.logicPairsHint')
        );

        container.append(intro, promptCard, choices);
    }
};
