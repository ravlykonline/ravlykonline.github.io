import assert from 'node:assert/strict';
import { QUIZ_BANK, QUIZ_THEME_LABELS } from '../js/quizBank.js';
import { RavlykParser } from '../js/modules/ravlykParser.js';
import { runTest } from './testUtils.js';

runTest('quiz bank exposes expected themes and valid question contracts', () => {
    const themeKeys = Object.keys(QUIZ_BANK);
    assert.deepEqual(themeKeys.sort(), ['basic', 'loops', 'vars']);
    assert.deepEqual(Object.keys(QUIZ_THEME_LABELS).sort(), themeKeys.sort());

    themeKeys.forEach((themeKey) => {
        const questions = QUIZ_BANK[themeKey];
        assert.ok(Array.isArray(questions));
        assert.ok(questions.length >= 10);

        questions.forEach((question) => {
            assert.equal(typeof question.q, 'string');
            assert.ok(question.q.length > 0);
            assert.ok(Array.isArray(question.options));
            assert.ok(question.options.length >= 2);
            assert.equal(Number.isInteger(question.answer), true);
            assert.ok(question.answer >= 0 && question.answer < question.options.length);
        });
    });
});

runTest('coordinate syntax question has exactly one parser-valid answer', () => {
    const question = QUIZ_BANK.basic.find(({ q }) => q === 'Яка команда коректна?');
    assert.ok(question, 'coordinate syntax question should exist');

    const validOptions = question.options.map((code) => {
        try {
            new RavlykParser().parseCodeToAst(code);
            return true;
        } catch {
            return false;
        }
    });

    assert.deepEqual(
        validOptions,
        question.options.map((_, index) => index === question.answer)
    );
});

runTest('square side question offers exactly one forward or backward move', () => {
    const question = QUIZ_BANK.basic.find(({ q }) => q.startsWith('Для квадрата зі стороною 50'));
    assert.ok(question, 'square question should exist');

    const moves = question.options.filter((code) => /^(вперед|назад) 50$/.test(code));
    assert.deepEqual(moves, [question.options[question.answer]]);
});

console.log('Quiz tests completed.');
