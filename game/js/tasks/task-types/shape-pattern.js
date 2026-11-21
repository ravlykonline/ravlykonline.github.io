import { shapePatternVariants } from '../task-data/shape-pattern-variants.js';
import { createSeriesTaskType } from './series-task.js';

export const ShapePatternTask = createSeriesTaskType({
    type: 'shape-pattern',
    variants: shapePatternVariants,
    prompt: 'taskUi.shapePatternPrompt'
});
