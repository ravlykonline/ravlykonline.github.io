import { setPictureOrText } from '../ui/illustrations.js';
import { t } from '../i18n/index.js';
import { evaluateSingleChoice } from './task-evaluators/single-choice.js';
import { RewardEffects } from '../ui/reward-effects.js';

// Скільки помилок до підказки і до показу правильної відповіді.
// Однакові для всіх типів завдань, щоб дитина бачила передбачувану поведінку.
export const HINT_AFTER_WRONG = 2;
export const REVEAL_AFTER_WRONG = 4;
const FRAME_SIZE = 10;

export function createTaskIntro(text) {
    const intro = document.createElement('p');
    intro.className = 'task-intro task-intro--compact';
    intro.textContent = text;
    return intro;
}

export function createHelperLabel(text) {
    const label = document.createElement('p');
    label.className = 'task-helper-label';
    label.textContent = text;
    return label;
}

/**
 * Спільна ескалація зворотного зв'язку: «Спробуй ще раз» → підказка → показ відповіді.
 * @returns {{ wrong: () => void, wrongAttempts: () => number }}
 */
export function createAttemptFeedback({ setStatus, hint, onReveal }) {
    let wrongAttempts = 0;

    return {
        wrong() {
            wrongAttempts += 1;
            RewardEffects.playTryAgain();

            if (wrongAttempts >= REVEAL_AFTER_WRONG && onReveal) {
                onReveal();
                setStatus(t('taskUi.answerRevealed'));
            } else if (wrongAttempts >= HINT_AFTER_WRONG) {
                setStatus(hint ?? t('taskUi.tryAgain'));
            } else {
                setStatus(t('taskUi.tryAgain'));
            }
        },
        wrongAttempts: () => wrongAttempts
    };
}

function flagWrong(element, className = 'is-wrong', duration = 450) {
    element.classList.add(className);
    setTimeout(() => element.classList.remove(className), duration);
}

export function createChoiceGrid(task, onSolved, setStatus, extraClassName = '', optionClassName = '', wrongMessage = null) {
    const choices = document.createElement('div');
    choices.className = `task-options-grid ${extraClassName}`.trim();
    choices.dataset.count = `${task.choices.length}`;
    let revealed = false;

    const feedback = createAttemptFeedback({
        setStatus,
        hint: wrongMessage,
        onReveal: () => {
            revealed = true;
            revealCorrectAnswer(choices, task.correctChoiceId);
        }
    });

    task.choices.forEach((choice) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `task-option-btn ${optionClassName}`.trim();
        button.dataset.choiceId = choice.id;
        setPictureOrText(button, choice.label);

        button.addEventListener('click', () => {
            if (evaluateSingleChoice(task, choice.id)) {
                setStatus(t('taskUi.correct'));
                button.classList.add('is-correct-reveal');
                disableChoiceButtons(choices);
                onSolved({ revealed });
                return;
            }

            flagWrong(button);
            feedback.wrong();
        });

        choices.appendChild(button);
    });

    return choices;
}

function revealCorrectAnswer(container, correctChoiceId) {
    container.querySelectorAll('button').forEach((btn) => {
        if (btn.dataset.choiceId === String(correctChoiceId)) {
            btn.classList.add('is-correct-reveal');
        } else {
            btn.disabled = true;
            btn.classList.add('is-dimmed');
        }
    });
}

export function disableChoiceButtons(container) {
    container.querySelectorAll('button').forEach((button) => {
        button.disabled = true;
    });
}

/**
 * Крапки в «десяткових рамках» (2 ряди по 5). Дитина рахує п'ятірками й десятками,
 * а дві групи можна порівняти «на око», бо рамки однаково вирівняні.
 * @param {number} count
 * @param {{ secondFrom?: number, crossedFrom?: number, listDots?: boolean }} options
 *   secondFrom — з якої крапки починається другий доданок (інший колір);
 *   crossedFrom — з якої крапки крапки закреслені (від'ємник);
 *   listDots — читати крапки скрінрідером по одній (для задач на лічбу, щоб не підказати число).
 */
export function createTenFrames(count, { secondFrom = null, crossedFrom = null, listDots = false } = {}) {
    const group = document.createElement('div');
    group.className = 'task-tenframes';
    if (listDots) group.setAttribute('role', 'list');
    else group.setAttribute('aria-hidden', 'true');
    const frameCount = Math.max(1, Math.ceil(count / FRAME_SIZE));

    for (let frameIndex = 0; frameIndex < frameCount; frameIndex += 1) {
        const frame = document.createElement('span');
        frame.className = 'task-tenframe';
        if (listDots) frame.setAttribute('role', 'presentation');

        for (let cell = 0; cell < FRAME_SIZE; cell += 1) {
            const index = frameIndex * FRAME_SIZE + cell;
            const slot = document.createElement('span');
            slot.className = 'task-tenframe__cell';
            if (listDots) slot.setAttribute('role', 'presentation');

            if (index < count) {
                const dot = document.createElement('span');
                dot.className = 'task-dot';
                if (secondFrom !== null && index >= secondFrom) dot.classList.add('task-dot--second');
                if (crossedFrom !== null && index >= crossedFrom) dot.classList.add('task-dot--crossed');
                if (listDots) {
                    dot.setAttribute('role', 'listitem');
                    dot.setAttribute('aria-label', t('taskUi.dotLabel'));
                }
                slot.append(dot);
            }

            frame.append(slot);
        }

        group.append(frame);
    }

    return group;
}

export function createCountDots(count) {
    return createTenFrames(count);
}

export function createCompareColumns(task, onSolved, setStatus) {
    const layout = document.createElement('div');
    layout.className = 'task-compare-layout';
    let revealed = false;

    const feedback = createAttemptFeedback({
        setStatus,
        hint: t('taskUi.compareSetsHint'),
        onReveal: () => {
            revealed = true;
            layout.querySelector(`[data-choice-id="${task.correctChoiceId}"]`)?.classList.add('task-compare-group--correct');
        }
    });

    for (const [choice, count] of [[task.choices[0], task.leftCount], [task.choices[1], task.rightCount]]) {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = `task-card task-compare-card task-compare-card--${choice.id} task-compare-group--clickable`;
        card.dataset.choiceId = choice.id;
        card.setAttribute('aria-label', t('taskUi.compareGroupLabel', { side: choice.label, count }));
        const label = document.createElement('span');
        label.className = 'task-helper-label';
        label.textContent = choice.label;
        card.append(label, createTenFrames(count));
        card.addEventListener('click', () => {
            if (evaluateSingleChoice(task, choice.id)) {
                card.classList.add('task-compare-group--correct');
                setStatus(t('taskUi.correct'));
                disableChoiceButtons(layout);
                onSolved({ revealed });
            } else {
                flagWrong(card, 'task-compare-group--wrong', 400);
                feedback.wrong();
            }
        });
        layout.append(card);
    }

    return layout;
}

/**
 * Скласти ряд у правильному порядку (числа або малюнки).
 * Після помилки правильний початок ряду лишається, перше неправильне значення підсвічується.
 */
export function createOrderBuilder({ task, values, renderValue, setStatus, onSolved, hint }) {
    const correctOrder = task.correctOrder;
    let answer = [];
    let revealed = false;

    const wrapper = document.createElement('div');
    wrapper.className = 'task-order';

    const answerRow = document.createElement('div');
    answerRow.className = 'task-answer-row';
    answerRow.setAttribute('role', 'list');
    answerRow.setAttribute('aria-label', t('taskUi.answerLabel'));

    const bank = document.createElement('div');
    bank.className = 'task-options-grid';
    bank.dataset.count = `${values.length}`;
    bank.setAttribute('aria-label', t('taskUi.bankLabel'));

    const clearButton = document.createElement('button');
    clearButton.type = 'button';
    clearButton.className = 'task-secondary-btn';
    clearButton.textContent = t('taskUi.clearAnswer');

    const isDone = () => answer.length === correctOrder.length;

    const renderAnswer = (wrongIndex = -1) => {
        answerRow.replaceChildren();
        correctOrder.forEach((_, index) => {
            const value = answer[index];
            if (value === undefined) {
                const slot = document.createElement('span');
                slot.className = 'task-token task-token--slot';
                slot.setAttribute('role', 'listitem');
                slot.setAttribute('aria-label', t('taskUi.emptySlot', { index: index + 1 }));
                answerRow.append(slot);
                return;
            }

            const chip = document.createElement('button');
            chip.type = 'button';
            chip.className = 'task-token task-token--filled';
            chip.setAttribute('role', 'listitem');
            if (index === wrongIndex) chip.classList.add('is-wrong');
            renderValue(chip, value);
            chip.addEventListener('click', () => {
                RewardEffects.playTap();
                answer = answer.filter((_, answerIndex) => answerIndex !== index);
                renderAnswer();
            });
            answerRow.append(chip);
        });

        bank.querySelectorAll('button').forEach((button) => {
            button.disabled = isDone() || answer.includes(button.dataset.value);
        });
    };

    const finish = () => {
        setStatus(t('taskUi.correct'));
        [...bank.querySelectorAll('button'), ...answerRow.querySelectorAll('button'), clearButton]
            .forEach((button) => { button.disabled = true; });
        onSolved({ revealed });
    };

    const feedback = createAttemptFeedback({
        setStatus,
        hint,
        onReveal: () => {
            revealed = true;
            answer = [...correctOrder];
            renderAnswer();
            answerRow.classList.add('task-answer-row--revealed');
            setTimeout(finish, 0);
        }
    });

    values.forEach((value) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'task-option-btn task-option-btn--symbol';
        button.dataset.value = `${value}`;
        renderValue(button, `${value}`);

        button.addEventListener('click', () => {
            if (answer.includes(`${value}`) || isDone()) return;

            RewardEffects.playTap();
            answer = [...answer, `${value}`];
            renderAnswer();

            if (!isDone()) return;

            if (answer.join('|') === correctOrder.join('|')) {
                finish();
                return;
            }

            const wrongIndex = answer.findIndex((item, index) => item !== correctOrder[index]);
            renderAnswer(wrongIndex);
            // Правильний початок ряду лишаємо, решту повертаємо в банк.
            setTimeout(() => {
                if (revealed) return;
                answer = answer.slice(0, wrongIndex);
                renderAnswer();
            }, 700);
            feedback.wrong();
            if (!revealed && feedback.wrongAttempts() < HINT_AFTER_WRONG) setStatus(t('taskUi.orderRetry'));
        });

        bank.append(button);
    });

    clearButton.addEventListener('click', () => {
        RewardEffects.playTap();
        answer = [];
        renderAnswer();
    });

    renderAnswer();
    wrapper.append(answerRow, bank, clearButton);
    return wrapper;
}
