import { simpleSubtractionVariants } from '../task-data/simple-subtraction-variants.js';
import { createArithmeticTaskType } from './arithmetic-task.js';

// Знак «−» (мінус), а не дефіс: так його правильно читає скрінрідер.
export const SimpleSubtractionTask = createArithmeticTaskType({
    type: 'simple-subtraction',
    sign: '−',
    variants: simpleSubtractionVariants,
    prompt: 'taskUi.simpleSubtractionPrompt',
    instructions: 'taskUi.simpleSubtractionInstructions',
    compute: (left, right) => left - right
});
