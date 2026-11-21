import { setPictureOrText } from '../../ui/illustrations.js';
import { t } from '../../i18n/index.js';
import { createChoiceGrid, createTaskIntro } from '../task-ui-helpers.js';

const isNumber = (item) => /^\d+$/.test(String(item));

/** Пояснення для числового ряду: сталий крок або подвоєння. */
export function explainNumericSeries(series, answer) {
    const values = [...series, answer].map(Number);
    const steps = values.slice(1).map((value, index) => value - values[index]);
    if (steps.every((step) => step === steps[0])) {
        const step = steps[0];
        return t(step > 0 ? 'taskUi.seriesStepUp' : 'taskUi.seriesStepDown', { step: Math.abs(step) });
    }
    const ratios = values.slice(1).map((value, index) => value / values[index]);
    if (ratios.every((ratio) => ratio === 2)) return t('taskUi.seriesDoubling');
    return t('taskUi.seriesAlternating');
}

/**
 * Спільна основа для «Яке число далі?» і «Що далі в ряду?».
 * Ряд малюється однією стрічкою плиток, «?» — такого ж розміру.
 */
export function createSeriesTaskType({ type, variants, prompt }) {
    return {
        type,

        createTask({ random, entry = {} }) {
            const variant = entry.variant ?? variants[Math.floor(random() * variants.length)];
            const numeric = variant.series.every(isNumber);
            return {
                id: entry.id ?? `${type}-${variant.id}`,
                type,
                prompt: t(prompt),
                instructions: t(numeric ? 'taskUi.sequenceInstructions' : 'taskUi.shapePatternInstructions'),
                voiceKey: numeric ? 'sequence' : 'shapePattern',
                explanation: numeric
                    ? explainNumericSeries(variant.series, variant.correctChoiceId)
                    : t('taskUi.patternExplanation'),
                reward: { stars: 1 },
                series: variant.series,
                choices: variant.choices.map((choice) => ({ id: choice, label: choice })),
                correctChoiceId: variant.correctChoiceId
            };
        },

        render({ task, container, setStatus, onSolved }) {
            const series = document.createElement('div');
            series.className = 'task-sequence';
            series.dataset.length = `${task.series.length + 1}`;

            task.series.forEach((item) => {
                const chip = document.createElement('span');
                chip.className = 'task-token task-token--display';
                setPictureOrText(chip, item);
                series.appendChild(chip);
            });

            const questionChip = document.createElement('span');
            questionChip.className = 'task-token task-token--question';
            questionChip.textContent = '?';
            series.appendChild(questionChip);

            const hint = t(task.voiceKey === 'sequence' ? 'taskUi.sequenceHint' : 'taskUi.shapePatternHint');
            const choices = createChoiceGrid(task, onSolved, setStatus, '', 'task-option-btn--symbol', hint);
            container.append(createTaskIntro(task.instructions), series, choices);
        }
    };
}
