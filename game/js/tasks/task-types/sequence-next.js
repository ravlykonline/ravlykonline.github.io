import { sequenceNextVariants } from '../task-data/sequence-next-variants.js';
import { createSeriesTaskType } from './series-task.js';

export const SequenceNextTask = createSeriesTaskType({
    type: 'sequence-next',
    variants: sequenceNextVariants,
    prompt: 'taskUi.sequencePrompt'
});
