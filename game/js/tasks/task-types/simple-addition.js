import { simpleAdditionVariants } from '../task-data/simple-addition-variants.js';
import { createArithmeticTaskType } from './arithmetic-task.js';

export const SimpleAdditionTask = createArithmeticTaskType({
    type: 'simple-addition',
    sign: '+',
    variants: simpleAdditionVariants,
    prompt: 'taskUi.simpleAdditionPrompt',
    instructions: 'taskUi.simpleAdditionInstructions',
    compute: (left, right) => left + right
});
