import { t } from '../../i18n/index.js';
import { createChoiceGrid, createTaskIntro, createTenFrames } from '../task-ui-helpers.js';

/**
 * Приклад + крапки в десяткових рамках під ним: дитина може полічити,
 * якщо ще не рахує в умі. Додавання — другий доданок іншим кольором,
 * віднімання — від'ємник закреслено.
 */
export function createArithmeticTaskType({ type, sign, variants, prompt, instructions, compute }) {
    return {
        type,

        createTask({ random, entry = {} }) {
            const variant = entry.variant ?? variants[Math.floor(random() * variants.length)];
            const id = entry.id ?? `${type}-${variant.id}`;
            const result = compute(variant.left, variant.right);
            return {
                id,
                type,
                prompt: t(prompt),
                instructions: t(instructions),
                // Кожен приклад має власний запис, щоб голос читав саме ці числа.
                voiceKey: id,
                explanation: `${variant.left} ${sign} ${variant.right} = ${result}`,
                reward: { stars: 1 },
                left: variant.left,
                right: variant.right,
                equation: `${variant.left} ${sign} ${variant.right} = ?`,
                choices: variant.choices.map((choice) => ({ id: choice, label: choice })),
                correctChoiceId: variant.correctChoiceId
            };
        },

        render({ task, container, setStatus, onSolved }) {
            const card = document.createElement('div');
            card.className = 'task-equation-card';

            const equation = document.createElement('div');
            equation.className = 'task-equation';
            equation.textContent = task.equation;

            const frames = sign === '+'
                ? createTenFrames(task.left + task.right, { secondFrom: task.left })
                : createTenFrames(task.left, { crossedFrom: task.left - task.right });
            card.append(equation, frames);

            const choices = createChoiceGrid(task, onSolved, setStatus, '', '', t('taskUi.arithmeticHint'));
            container.append(createTaskIntro(task.instructions), card, choices);
        }
    };
}
