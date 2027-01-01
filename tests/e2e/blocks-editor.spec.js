import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { MAX_CODE_LENGTH_CHARS, MAX_PARSE_DEPTH } from '../../js/modules/constants.js';

const palette = (page, type) => page.locator(`[data-palette-type="${type}"]`);
const programBlocks = (page) => page.locator('#workspace [data-block-id]');

/** Чи є на полотні хоч один намальований піксель. */
const hasDrawing = (page) => page.locator('#ravlyk-canvas').evaluate((canvas) => {
    const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
    return data.some((value, index) => index % 4 === 3 && value > 0);
});

async function code(page) {
    await page.locator('#tab-code').click();
    const lines = await page.locator('.code-line').allTextContents();
    await page.locator('#tab-blocks').click();
    return lines.join('\n');
}

const jsonFile = (text, name = 'програма.json') => ({ name, mimeType: 'application/json', buffer: Buffer.from(text) });

async function saveFile(page) {
    await page.locator('#files-btn').click();
    const download = page.waitForEvent('download');
    await page.getByRole('menuitem', { name: 'Зберегти у файл' }).click();
    const file = await download;
    return { name: file.suggestedFilename(), text: await readFile(await file.path(), 'utf8') };
}

async function openFile(page, file) {
    await page.locator('#files-btn').click();
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('menuitem', { name: 'Відкрити з файлу' }).click();
    await (await chooser).setFiles(file);
}

/** Чи перепитає сторінка перед закриттям. */
const asksBeforeLeaving = (page) => page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })));

async function dragTo(page, source, target, position) {
    await source.scrollIntoViewIfNeeded();
    const from = await source.boundingBox();
    await page.mouse.move(from.x + 14, from.y + 14);
    await page.mouse.down();
    await page.mouse.move(from.x + 30, from.y + 30);
    // Узяті блоки зникли з програми, тож решта вже могла зсунутися.
    const to = await target.boundingBox();
    await page.mouse.move(to.x + 14 + (position?.x ?? 0), to.y + 14 + (position?.y ?? 0), { steps: 5 });
    await page.mouse.up();
}

test.beforeEach(async ({ page }) => {
    page.errors = [];
    page.on('pageerror', (error) => page.errors.push(error.message));
    page.on('console', (message) => {
        if (message.type() === 'error') page.errors.push(message.text());
    });
    await page.goto('/blocks/');
    await expect(palette(page, 'forward')).toBeVisible();
});

test.afterEach(async ({ page }) => {
    expect(page.errors).toEqual([]);
});

test('@cross-browser-smoke blocks build a program that draws with the main interpreter', async ({ page }) => {
    await palette(page, 'repeat').click();
    await page.locator('#workspace .blk-loop > .blk-head').click({ position: { x: 4, y: 4 } });
    await palette(page, 'forward').click();
    await palette(page, 'right').click();
    expect(await code(page)).toBe('повторити 4 (\n  вперед 50\n  праворуч 90\n)');

    expect(await hasDrawing(page)).toBe(false);
    await page.locator('#run-btn').click();
    await expect(page.locator('#canvas-box')).toBeVisible();
    await expect(page.locator('#workspace .is-active')).toHaveCount(1);
    await expect(page.locator('#status')).toHaveText('Готово!', { timeout: 15_000 });
    expect(await hasDrawing(page)).toBe(true);
    await expect(page.locator('.is-active')).toHaveCount(0);
});

test('field values reach the code and are limited', async ({ page }) => {
    await palette(page, 'forward').click();
    const field = page.locator('#workspace .blk-field');
    await field.fill('5000');
    await field.press('Enter');
    await expect(field).toHaveValue('1000');
    await field.click();
    await page.locator('.blk-pop-quick', { hasText: 'випадково' }).click();
    expect(await code(page)).toBe('вперед випадково');

    await palette(page, 'color').click();
    await page.locator('#workspace button.blk-field').click();
    await page.getByRole('option', { name: 'темно-синій', exact: true }).click();
    expect(await code(page)).toBe('вперед випадково\nколір темно-синій');
});

const field = (page, name) => page.locator(`#workspace [data-field="${name}"]`);
const option = (page, name) => page.getByRole('option', { name, exact: true });
const expression = (page, name) => page.locator('#palette').getByRole('button', { name: 'Вставити ' + name, exact: true });
const inDialog = (page, name) => page.getByRole('dialog').getByRole('button', { name, exact: true });

test('@cross-browser-smoke a program with a variable is built by tapping and draws', async ({ page }) => {
    const { width } = page.viewportSize();
    if (width <= 640) await page.setViewportSize({ width: 360, height: 640 });
    await palette(page, 'create').click();
    await palette(page, 'repeat').click();
    await page.locator('#workspace .blk-loop > .blk-head').click({ position: { x: 4, y: 4 } });
    await palette(page, 'forward').click();

    // (крок + 10) * випадково(2, 100) — без клавіатури, крім однієї межі.
    await field(page, 'distance').click();
    await page.locator('.blk-pop-kind', { hasText: 'змінна' }).click();
    await option(page, 'крок').click();
    const distance = field(page, 'distance');
    await distance.getByRole('button', { name: 'крок' }).click();
    await option(page, '+ додати').click();
    await distance.getByRole('button', { name: '+ додати' }).click();
    await option(page, 'Ще дія ×').click();
    await distance.locator('[data-path="right"]').click();
    await page.locator('.blk-pop-kind', { hasText: 'випадково' }).click();
    await distance.locator('[data-path="right.from"]').fill('2');
    await distance.locator('[data-path="right.from"]').press('Enter');
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await palette(page, 'change').click();
    await page.locator('.type-change input').fill('10');
    await field(page, 'name').first().click();
    await page.getByRole('dialog').getByRole('textbox').fill('бік');
    await page.keyboard.press('Enter');
    expect(await code(page)).toBe([
        'створити бік = 10', 'повторити 4 (', '  вперед (бік + 10) * випадково(2, 100)', '  бік = бік + 10', ')',
    ].join('\n'));

    // Простіше значення, щоб малюнок був швидким.
    await distance.getByRole('button', { name: '× помножити' }).click();
    // Запізніла подія без нового зсуву полотна не повинна закрити список.
    await page.locator('#workspace').dispatchEvent('scroll');
    await option(page, 'бік').click();
    expect(await code(page)).toContain('  вперед бік\n');
    await page.locator('#run-btn').click();
    await expect(page.locator('#status')).toHaveText('Готово!', { timeout: 15_000 });
    expect(await hasDrawing(page)).toBe(true);
});

test('variable mistakes are explained and their block is highlighted', async ({ page }) => {
    await palette(page, 'change').click();
    await expect(page.locator('#status')).toContainText('Спершу додай');
    await expect(programBlocks(page)).toHaveCount(0);

    await palette(page, 'create').click();
    await palette(page, 'create').click();
    await field(page, 'name').nth(1).click();
    const name = page.getByRole('dialog').getByRole('textbox');
    await name.fill('кут');
    await inDialog(page, 'Готово').click();
    await expect(page.getByRole('alert')).toContainText('вже зайнята командою');
    await name.fill('крок');
    await inDialog(page, 'Готово').click();
    await expect(page.getByRole('alert')).toContainText('уже існує');
    await page.keyboard.press('Escape');
    expect(await code(page)).toBe('створити крок = 10\nстворити крок2 = 10');
});

test('a number accepts inline operations and undo', async ({ page }) => {
    await palette(page, 'right').click();
    await field(page, 'angle').click();
    await page.locator('.blk-pop-kind', { hasText: 'змінна' }).click();
    await expect(page.locator('#status')).toContainText('Вище ще немає змінних');
    await field(page, 'angle').press('Alt+ArrowDown');
    await option(page, '÷ поділити').click();
    expect(await code(page)).toBe('праворуч 90 / 10');
    await page.locator('#undo-btn').click();
    expect(await code(page)).toBe('праворуч 90');
});

test('empty condition, nested sensors and palette insertion', async ({ page }) => {
    await palette(page, 'while').click();
    await page.locator('#run-btn').click();
    await expect(page.locator('#status')).toContainText('Додай умову');
    await expect(page.locator('#workspace .is-error')).toHaveCount(1);
    const condition = field(page, 'condition');
    await expression(page, 'не').click();
    await condition.locator('button').click();
    await condition.locator('.expr-empty button').click();
    await option(page, 'край').click();
    expect(await code(page)).toContain('поки не край');
    await condition.getByRole('button', { name: 'край' }).click();
    await option(page, '= дорівнює').click();
    await expression(page, 'кут').click();
    await condition.locator('input').first().click();
    expect(await code(page)).toContain('поки не кут = 100');
});

test('possible variables need a deliberate choice, a counter follows its selected name', async ({ page }) => {
    await palette(page, 'if').click();
    await page.locator('#workspace .type-if > .blk-head').click({ position: { x: 4, y: 4 } });
    await palette(page, 'create').click();
    await page.locator('#workspace .blk-hat').click();
    await palette(page, 'change').click();
    await page.locator('#step-btn').click();
    await expect(page.locator('#status')).toContainText('Вибери змінну');
    await page.locator('#workspace .type-change [data-field=name]').click();
    await option(page, 'крок (може не мати значення)').click();
    expect(await code(page)).toContain('крок = крок + 1');
    await page.locator('#clear-btn').click();
    await palette(page, 'create').click();
    await palette(page, 'create').click();
    await palette(page, 'change').click();
    await page.locator('#workspace .type-change [data-field=name]').click();
    await option(page, 'крок').click();
    await palette(page, 'assign').click();
    expect(await code(page)).toContain('крок = крок + 1\nкрок = 0');
});

test('drag a variable into a number, reject a sensor of the wrong type', async ({ page }) => {
    await palette(page, 'create').click();
    await palette(page, 'forward').click();
    await dragTo(page, expression(page, 'край'), field(page, 'distance'));
    await expect(field(page, 'distance')).toHaveValue('50');
    await dragTo(page, expression(page, 'крок'), field(page, 'distance'));
    await expect(field(page, 'distance')).toHaveText('крок');
});

const head = (page, name) => page.locator('#workspace .blk-head', { hasText: name });

test('@cross-browser-smoke a program with conditions is built by tapping and draws', async ({ page }) => {
    if (page.viewportSize().width <= 640) await page.setViewportSize({ width: 360, height: 640 });
    await palette(page, 'create').click();
    await palette(page, 'while').click();
    await head(page, 'поки').click({ position: { x: 4, y: 4 } });
    await palette(page, 'if_else').click();
    await palette(page, 'change').click();
    await page.locator('.type-change input').fill('10');
    await head(page, 'якщо').click({ position: { x: 4, y: 4 } });
    await expect(page.locator('#status')).toHaveText('Нові блоки додаються в «якщо».');
    await palette(page, 'right').click();
    await head(page, 'інакше').click({ position: { x: 4, y: 4 } });
    await expect(page.locator('#status')).toHaveText('Нові блоки додаються в «інакше».');
    await palette(page, 'forward').click();

    const inner = field(page, 'condition').nth(1);
    await inner.locator('button').click();
    await option(page, '≥ більше або дорівнює').click();
    await inner.locator('input').fill('30');
    const limit = field(page, 'condition').first().locator('input');
    await limit.fill('50');
    await limit.press('Enter');
    expect(await code(page)).toBe([
        'створити крок = 10', 'поки крок < 50 (', '  якщо крок >= 30 (', '    праворуч 90', '  ) інакше (',
        '    вперед 50', '  )', '  крок = крок + 10', ')',
    ].join('\n'));
    await page.locator('#undo-btn').click();
    expect(await code(page)).toContain('поки крок < 100 (');
    await page.locator('#redo-btn').click();

    await page.locator('#run-btn').click();
    await expect(page.locator('#status')).toHaveText('Готово!', { timeout: 15_000 });
    expect(await hasDrawing(page)).toBe(true);
});

test('mistakes with loops and conditions are explained at their block', async ({ page }) => {
    const status = page.locator('#status');
    const failed = page.locator('#workspace .blk.is-error');
    await palette(page, 'stop').click();
    await page.locator('#run-btn').click();
    await expect(status).toContainText('"стоп" працює тільки всередині циклу');
    await expect(failed).toHaveAttribute('aria-label', 'стоп');
    await page.locator('#clear-btn').click();

    // Нескінченний цикл без малювання завершується сам.
    await palette(page, 'create').click();
    await palette(page, 'while').click();
    await head(page, 'поки').click({ position: { x: 4, y: 4 } });
    await palette(page, 'if').click();
    await page.locator('#run-btn').click();
    await expect(status).toContainText('Цикл «поки крок < 100» повторюється надто довго');
    await expect(failed).toHaveAttribute('aria-label', 'поки крок < 100');
    await expect(page.locator('#run-btn')).toBeEnabled();

    // У вкладеному циклі винним може бути й зовнішній.
    await palette(page, 'while').click();
    await page.locator('#run-btn').click();
    await expect(status).toContainText('Перевір і цикл «поки» навколо нього.');
    await page.locator('#undo-btn').click();

    // А цикл, що нічого не малює, але чекає, зупиняє «Стоп».
    await palette(page, 'wait').click();
    await page.locator('#run-btn').click();
    await expect(page.locator('#workspace .is-active')).toHaveAttribute('aria-label', 'чекати 1 с');
    await page.locator('#stop-btn').click();
    await expect(status).toHaveText('Виконання зупинено.');
});

test('Step goes through a condition and highlights the branch that runs', async ({ page }) => {
    const status = page.locator('#status');
    await palette(page, 'repeat').click();
    await field(page, 'count').fill('2');
    await head(page, 'повторити').click({ position: { x: 4, y: 4 } });
    await palette(page, 'if_else').click();
    await head(page, 'якщо').click({ position: { x: 4, y: 4 } });
    await palette(page, 'home').click();
    await head(page, 'інакше').click({ position: { x: 4, y: 4 } });
    await palette(page, 'right').click();
    await page.locator('#step-btn').click();
    await expect(page.locator('#step-watch')).toContainText('край → Ні');
    await expect(status).toHaveText('Виконано «праворуч 90 °». Далі — «Крок».');
    await expect(page.locator('#workspace .is-active')).toHaveAttribute('aria-label', 'праворуч 90 °');
    await page.locator('#run-btn').click();
    await expect(status).toHaveText('Готово!');
    await expect(page.locator('#workspace .is-active')).toHaveCount(0);
});

/** Функція з вікном: назва й параметри — однією зміною. */
async function setFunction(page, name, params) {
    await page.locator('#workspace .type-function [data-field="name"]').click();
    const dialog = page.getByRole('dialog');
    if (name) await dialog.getByLabel('Назва функції').fill(name);
    for (const [index, param] of params.entries()) {
        const input = dialog.getByLabel(`Параметр ${index + 1}`, { exact: true });
        if (await input.count() === 0) await dialog.getByRole('button', { name: 'Додати параметр' }).click();
        await input.fill(param);
    }
    await dialog.getByRole('button', { name: 'Готово' }).click();
}

test('@cross-browser-smoke a function with a parameter is built by tapping, called twice, saved and opened', async ({ page }) => {
    const { width } = page.viewportSize();
    if (width <= 640) await page.setViewportSize({ width: 360, height: 640 });
    await palette(page, 'function').click();
    await setFunction(page, 'квадрат', ['сторона']);
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await page.locator('#workspace .type-function > .blk-head').click({ position: { x: 4, y: 4 } });
    await palette(page, 'repeat').click();
    await page.locator('#workspace .type-repeat > .blk-head').click({ position: { x: 4, y: 4 } });
    await palette(page, 'forward').click();
    await palette(page, 'right').click();
    // Параметр є серед змінних у тілі.
    await field(page, 'distance').click();
    await page.locator('.blk-pop-kind', { hasText: 'змінна' }).click();
    await option(page, 'сторона').click();

    await page.locator('#workspace .blk-hat').click();
    await palette(page, 'call').click();
    await palette(page, 'call').click();
    const second = field(page, 'args.0').nth(1);
    await expect(second).toHaveAccessibleName('сторона');
    await second.fill('30');
    await second.press('Enter');
    const expected = [
        'створити квадрат(сторона) (', '  повторити 4 (', '    вперед сторона', '    праворуч 90', '  )', ')',
        'квадрат(50)', 'квадрат(30)',
    ].join('\n');
    expect(await code(page)).toBe(expected);

    const { text } = await saveFile(page);
    expect(JSON.parse(text).version).toBe(3);
    await page.locator('#clear-btn').click();
    await openFile(page, jsonFile(text));
    await expect(page.locator('#status')).toHaveText('Програму відкрито.');
    expect(await code(page)).toBe(expected);

    await page.locator('#run-btn').click();
    await expect(page.locator('#workspace .type-forward.is-active')).toHaveCount(1);
    await expect(page.locator('#status')).toHaveText('Готово!', { timeout: 15_000 });
    expect(await hasDrawing(page)).toBe(true);
});

test('renaming a function and changing its parameters updates the calls in one undo step', async ({ page }) => {
    await palette(page, 'function').click();
    await setFunction(page, 'дім', ['ширина', 'висота']);
    await page.locator('#workspace .type-function > .blk-head').click({ position: { x: 4, y: 4 } });
    await palette(page, 'home').click();
    await page.locator('#workspace .blk-hat').click();
    await palette(page, 'call').click();
    await field(page, 'args.0').fill('20');
    await field(page, 'args.1').fill('70');
    await field(page, 'args.1').press('Enter');
    const before = 'створити дім(ширина, висота) (\n  додому\n)\nдім(20, 70)';
    expect(await code(page)).toBe(before);

    // Помилку пояснено, вікно лишається відкритим.
    await field(page, 'name').first().click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Параметр 2', { exact: true }).fill('ширина');
    await dialog.getByRole('button', { name: 'Готово' }).click();
    await expect(dialog.getByRole('alert')).toContainText('зустрічається двічі');
    await expect(dialog.getByLabel('Параметр 2', { exact: true })).toBeFocused();
    await dialog.getByLabel('Параметр 2', { exact: true }).fill('висота');
    await dialog.getByRole('button', { name: 'Вилучити параметр 1' }).click();
    await dialog.getByLabel('Назва функції').fill('вежа');
    await dialog.getByRole('button', { name: 'Готово' }).click();
    await expect(field(page, 'name').first()).toBeFocused();
    expect(await code(page)).toBe('створити вежа(висота) (\n  додому\n)\nвежа(70)');
    await page.locator('#undo-btn').click();
    expect(await code(page)).toBe(before);

    // Esc нічого не змінює.
    await field(page, 'name').first().click();
    await dialog.getByLabel('Назва функції').fill('інша');
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    expect(await code(page)).toBe(before);
});

test('mistakes with functions are explained at their block', async ({ page }) => {
    const status = page.locator('#status');
    await palette(page, 'call').click();
    await expect(status).toContainText('Самої функції ще немає');
    await page.locator('#run-btn').click();
    await expect(status).toContainText('Функції «фігура» у програмі немає');
    await expect(page.locator('#workspace .type-call')).toHaveClass(/is-error/);

    await palette(page, 'function').click();
    await page.locator('#run-btn').click();
    await expect(status).toContainText('порожня');
    await expect(page.locator('#workspace .type-function')).toHaveClass(/is-error/);

    // Єдина функція викликає саму себе.
    await page.locator('#workspace .type-function > .blk-head').click({ position: { x: 4, y: 4 } });
    await palette(page, 'call').click();
    await page.locator('#run-btn').click();
    await expect(status).toContainText('Функції викликають одна одну без зупинки');
    await expect(page.locator('#workspace .type-function .type-call')).toHaveClass(/is-error/);
    await expect(page.locator('.is-error[data-block-id]')).toHaveCount(1);
});

test('Step, Start and Stop work inside a function', async ({ page }) => {
    await palette(page, 'function').click();
    await page.locator('#workspace .type-function > .blk-head').click({ position: { x: 4, y: 4 } });
    await palette(page, 'forward').click();
    await palette(page, 'wait').click();
    await field(page, 'seconds').fill('20');
    await field(page, 'seconds').press('Enter');
    await page.locator('#workspace .blk-hat').click();
    await palette(page, 'call').click();
    await page.locator('#step-btn').click();
    await expect(page.locator('#status')).toHaveText('Виконано «вперед 50». Далі — «Крок».');
    await expect(page.locator('#workspace .type-forward')).toHaveClass(/is-active/);
    await page.locator('#run-btn').click();
    await expect(page.locator('#workspace .type-wait')).toHaveClass(/is-active/);
    await page.locator('#stop-btn').click();
    await expect(page.locator('#status')).toHaveText('Виконання зупинено.');
});

test('undo, redo, clear and keyboard editing', async ({ page }) => {
    await palette(page, 'forward').click();
    await palette(page, 'right').click();
    await programBlocks(page).nth(1).focus();
    await page.keyboard.press('ArrowUp');
    expect(await code(page)).toBe('праворуч 90\nвперед 50');
    await programBlocks(page).first().focus();
    await page.keyboard.press('Delete');
    await expect(programBlocks(page)).toHaveCount(1);
    await page.locator('#undo-btn').click();
    await expect(programBlocks(page)).toHaveCount(2);
    await page.locator('#clear-btn').click();
    await expect(programBlocks(page)).toHaveCount(0);
    await page.locator('#undo-btn').click();
    await page.locator('#redo-btn').click();
    await expect(programBlocks(page)).toHaveCount(0);
});

test('the keyboard reaches both branches of a condition', async ({ page }) => {
    await palette(page, 'if_else').click();
    const branch = programBlocks(page).first();
    await branch.focus();
    await page.keyboard.press('Enter');
    await palette(page, 'forward').click();
    await branch.focus();
    await page.keyboard.press('Enter');
    await palette(page, 'right').click();
    await palette(page, 'left').click();
    await page.locator('#workspace [aria-label="ліворуч 90 °"]').focus();
    await page.keyboard.press('ArrowUp');
    expect(await code(page)).toBe('якщо край (\n  вперед 50\n) інакше (\n  ліворуч 90\n  праворуч 90\n)');
    await page.locator('#workspace [aria-label="ліворуч 90 °"]').focus();
    await page.keyboard.press('Escape');
    await page.locator('#workspace [aria-label="праворуч 90 °"]').focus();
    await page.keyboard.press('Delete');
    expect(await code(page)).toBe('якщо край (\n  вперед 50\n) інакше (\n)\nліворуч 90');
});

test('stop interrupts a running program and editing is locked meanwhile', async ({ page }) => {
    await palette(page, 'wait').click();
    await page.locator('#workspace .blk-field').fill('60');
    await page.locator('#run-btn').click();
    await expect(page.locator('#stop-btn')).toBeEnabled();
    // На телефоні «Старт» відкриває вкладку «Малюнок».
    await page.locator('#tab-blocks').click();
    await palette(page, 'forward').click();
    await expect(programBlocks(page)).toHaveCount(1);
    await page.locator('#stop-btn').click();
    await expect(page.locator('#status')).toHaveText('Виконання зупинено.');
    await expect(page.locator('#run-btn')).toBeEnabled();
    await expect(page.locator('#clear-btn')).toBeEnabled();
});

test('Step runs one command at a time and Start finishes the rest', async ({ page }) => {
    const status = page.locator('#status');
    await palette(page, 'forward').click();
    await palette(page, 'right').click();
    await palette(page, 'backward').click();
    await page.locator('#step-btn').click();
    await expect(status).toHaveText('Виконано «вперед 50». Далі — «Крок».');
    await expect(page.locator('#workspace .is-active')).toHaveAttribute('aria-label', 'вперед 50');
    await expect(page.locator('#undo-btn')).toBeDisabled();
    await page.locator('#step-btn').click();
    await expect(status).toHaveText('Виконано «праворуч 90 °». Далі — «Крок».');
    await expect(page.locator('#run-btn')).toHaveText('До кінця');
    await page.locator('#run-btn').click();
    await expect(status).toHaveText('Готово!');
    await expect(page.locator('#run-btn')).toHaveText('Старт');
    await expect(page.locator('#workspace .is-active')).toHaveCount(0);

    // Останній крок завершує програму, а «Стоп» перериває її між кроками.
    for (let count = 0; count < 2; count += 1) {
        await page.locator('#step-btn').click();
        await expect(status).toHaveText(/^Виконано/);
    }
    await page.locator('#stop-btn').click();
    await expect(status).toHaveText('Виконання зупинено.');
    await expect(page.locator('#step-btn')).toBeEnabled();
});

test('Step names the block with its variable and stops at a mistake', async ({ page }) => {
    const status = page.locator('#status');
    await palette(page, 'forward').click();
    await palette(page, 'create').click();
    await palette(page, 'change').click();
    await page.locator('#workspace .type-create').press('Delete');
    await page.locator('#step-btn').click();
    await expect(status).toHaveText('Виконано «вперед 50». Далі — «Крок».');
    await page.locator('#step-btn').click();
    await expect(status).toContainText('Я не знайшов змінну "крок"');
    await expect(page.locator('#workspace .blk.is-error')).toHaveCount(1);
    await expect(status).toHaveClass(/is-error/);
    await expect(status).toHaveCSS('color', 'rgb(192, 57, 43)');
    await expect(page.locator('#run-btn')).toHaveText('Старт');

    await page.locator('#clear-btn').click();
    await palette(page, 'create').click();
    await palette(page, 'forward').click();
    await field(page, 'distance').click();
    await page.locator('.blk-pop-kind', { hasText: 'змінна' }).click();
    await option(page, 'крок').click();
    await palette(page, 'right').click();
    await page.locator('#step-btn').click();
    await expect(page.locator('#step-watch')).toContainText('крок = 10');
    await expect(status).toHaveText('Виконано «вперед крок». Далі — «Крок».');
    await page.locator('#step-btn').click();
    await expect(status).toHaveText('Готово!');
});

test('Step reports omitted checks and resets the count for the next command', async ({ page }) => {
    const program = [
        { type: 'repeat', count: 8, blocks: [{ type: 'if', condition: { kind: 'edge' }, blocks: [{ type: 'stop' }] }] },
        { type: 'forward', distance: 5 }, { type: 'forward', distance: 5 },
    ];
    await openFile(page, jsonFile(JSON.stringify({ format: 'ravlyk-blocks', version: 3, program })));
    await page.locator('#step-btn').click();
    await expect(page.locator('#step-watch')).toContainText('Показано останні 3 з 8 перевірок');
    await expect(page.locator('#status')).toContainText('Виконано');
    await page.locator('#step-btn').click();
    await expect(page.locator('#step-watch')).toBeHidden();
});

test('an extra nesting level is rejected without dirtying the file or losing redo', async ({ page }) => {
    let program = [{ type: 'forward', distance: 5 }];
    for (let i = 0; i < MAX_PARSE_DEPTH; i++) program = [{ type: 'repeat', count: 1, blocks: program }];
    await openFile(page, jsonFile(JSON.stringify({ format: 'ravlyk-blocks', version: 3, program })));
    await expect(programBlocks(page)).toHaveCount(MAX_PARSE_DEPTH + 1);
    await palette(page, 'right').click();
    await page.locator('#undo-btn').click();
    await page.locator('#workspace .type-repeat').last().press('Enter');
    await palette(page, 'repeat').click();
    await expect(page.locator('#status')).toContainText('Забагато блоків');
    await expect(programBlocks(page)).toHaveCount(MAX_PARSE_DEPTH + 1);
    expect(await asksBeforeLeaving(page)).toBe(false);
    await page.locator('#redo-btn').click();
    await expect(page.locator('#workspace .type-right')).toHaveCount(1);
});

test('@cross-browser-smoke a program is saved to a file, opened again and drawn', async ({ page }) => {
    await palette(page, 'repeat').click();
    await page.locator('#workspace .blk-loop > .blk-head').click({ position: { x: 4, y: 4 } });
    await palette(page, 'forward').click();
    await palette(page, 'right').click();
    const saved = await code(page);
    expect(await asksBeforeLeaving(page)).toBe(true);

    const { name, text } = await saveFile(page);
    expect(name).toMatch(/^равлик-блоки-[\d-]+\.json$/);
    await expect(page.locator('#status')).toHaveText('Програму збережено у файл.');
    expect(await asksBeforeLeaving(page)).toBe(false);
    await palette(page, 'home').click();
    expect(await asksBeforeLeaving(page)).toBe(true);
    await page.locator('#undo-btn').click();
    expect(await asksBeforeLeaving(page)).toBe(false);

    await page.locator('#clear-btn').click();
    await openFile(page, jsonFile(text, name));
    await expect(page.locator('#status')).toHaveText('Програму відкрито.');
    await expect(programBlocks(page)).toHaveCount(3);
    expect(await code(page)).toBe(saved);
    expect(await asksBeforeLeaving(page)).toBe(false);

    await page.locator('#run-btn').click();
    await expect(page.locator('#status')).toHaveText('Готово!', { timeout: 15_000 });
    expect(await hasDrawing(page)).toBe(true);
});

test('opening a file asks about unsaved blocks and is undone in one step', async ({ page }) => {
    const file = jsonFile('{"format":"ravlyk-blocks","version":1,"program":[{"type":"home"},{"type":"left","angle":30}]}');
    await palette(page, 'forward').click();

    page.once('dialog', (dialog) => dialog.dismiss());
    await openFile(page, file);
    expect(await code(page)).toBe('вперед 50');

    const asked = [];
    page.on('dialog', (dialog) => {
        asked.push(dialog.message());
        dialog.accept();
    });
    await openFile(page, file);
    await expect(page.locator('#status')).toContainText('«Скасувати»');
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain('Замінити твою програму');
    expect(await code(page)).toBe('додому\nліворуч 30');

    await page.locator('#undo-btn').click();
    expect(await code(page)).toBe('вперед 50');
    await page.locator('#redo-btn').click();
    expect(await code(page)).toBe('додому\nліворуч 30');
    // Нові блоки не отримують id відкритих.
    await palette(page, 'clear').click();
    const ids = await programBlocks(page).evaluateAll((blocks) => blocks.map((block) => block.dataset.blockId));
    expect(new Set(ids).size).toBe(3);
});

test('a bad file is explained and leaves the program untouched', async ({ page }) => {
    page.on('dialog', () => page.errors.push('unexpected dialog'));
    await page.locator('#files-btn').click();
    await page.getByRole('menuitem', { name: 'Зберегти у файл' }).click();
    await expect(page.locator('#status')).toHaveText('Спочатку додай хоча б один блок.');

    await palette(page, 'forward').click();
    const cases = [
        [Buffer.from('вперед 100'), 'Це не програма з блоків.'],
        [Buffer.from([0xff, 0xfe, 0x00]), 'Файл пошкоджено'],
        [Buffer.from('{"format":"ravlyk-blocks","version":99,"program":[]}'), 'новішій версії'],
        [Buffer.from('{"format":"ravlyk-blocks","version":1,"program":[{"type":"__proto__"}]}'), 'Файл пошкоджено'],
        [Buffer.alloc(600 * 1024, ' '), 'Файл завеликий'],
    ];
    for (const [buffer, message] of cases) {
        await openFile(page, { name: 'поганий.json', mimeType: 'application/json', buffer });
        await expect(page.locator('#status')).toContainText(message);
        await expect(page.locator('#status')).toHaveClass(/is-error/);
        await expect(programBlocks(page)).toHaveCount(1);
    }
    await page.locator('#undo-btn').click();
    await expect(programBlocks(page)).toHaveCount(0);
});

test('the «Файли» menu works from the keyboard', async ({ page }) => {
    const button = page.getByRole('button', { name: 'Файли: відкрити або зберегти програму' });
    await palette(page, 'home').click();
    await button.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('menuitem', { name: 'Відкрити з файлу' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(button).toBeFocused();
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowDown');
    const download = page.waitForEvent('download');
    await page.keyboard.press('Enter');
    await download;
    await expect(button).toBeFocused();
});

test('the editor link opens the same code in the main editor', async ({ page, context }) => {
    await palette(page, 'forward').click();
    await page.locator('#tab-code').click();
    const [editor] = await Promise.all([context.waitForEvent('page'), page.locator('#open-link').click()]);
    await expect(editor.locator('#code-editor')).toHaveValue('вперед 50');
});

test('the site leads to the block editor, and it leads back to the site and the manual', async ({ page, context }) => {
    // Зовнішній скрипт аналітики цій перевірці не потрібен.
    await context.route('https://static.cloudflareinsights.com/**', (route) => route.abort());
    const openNew = async (link) => {
        const [opened] = await Promise.all([context.waitForEvent('page'), link.click()]);
        return opened;
    };
    for (const [path, name] of [['/', 'склади програму з блоків'], ['/resources.html', 'Відкрити «РАВЛИК Блоки»']]) {
        await page.goto(path);
        const blocks = await openNew(page.getByRole('link', { name }));
        await expect(palette(blocks, 'forward')).toBeVisible();
        await blocks.close();
    }

    await page.goto('/blocks/');
    await palette(page, 'repeat').click();
    const manual = await openNew(page.getByRole('link', { name: 'Як користуватися' }));
    await expect(manual.locator('#blocks')).toBeVisible();
    await expect(manual.locator('#manual-section-blocks')).toHaveText('РАВЛИК Блоки');
    // Посібник відкрився окремо, програма лишилася.
    await expect(programBlocks(page)).toHaveCount(1);

    await page.locator('#clear-btn').click();
    await page.getByRole('link', { name: 'На головну' }).click();
    await expect(page.locator('#code-editor')).toBeVisible();
    page.errors = page.errors.filter((message) => !message.includes('ERR_FAILED'));
});

test('the group dots in the phone palette stay round', async ({ page }) => {
    test.skip(page.viewportSize().width > 640, 'phone layout only');
    await page.setViewportSize({ width: 360, height: 640 });
    const dots = await page.locator('.pal-chip .pal-heading-dot').evaluateAll((nodes) => nodes.map((node) => {
        const { width, height } = node.getBoundingClientRect();
        return [width, height];
    }));
    expect(dots).toEqual(Array(8).fill([8, 8]));
});

test('the editor fits one screen and its controls are not cut off', async ({ page }) => {
    const { width, height } = page.viewportSize();
    const phone = width <= 640;
    const sizes = phone ? [{ width: 360, height: 640 }, { width: 800, height: 360 }] : [{ width, height }];
    for (const size of sizes) {
        await page.setViewportSize(size);
        const overflow = await page.evaluate(() => {
            const { scrollWidth, scrollHeight } = document.documentElement;
            return [scrollWidth - window.innerWidth, scrollHeight - window.innerHeight];
        });
        expect(Math.max(...overflow), JSON.stringify(size)).toBeLessThanOrEqual(0);
        for (const id of ['tab-blocks', 'tab-code', 'files-btn', 'undo-btn', 'redo-btn', 'clear-btn', 'run-btn', 'step-btn', 'stop-btn']) {
            const box = await page.locator(`#${id}`).boundingBox();
            expect(box.x >= 0 && box.x + box.width <= size.width && box.y + box.height <= size.height, id).toBe(true);
        }
        expect((await page.locator('#workspace').boundingBox()).height).toBeGreaterThan(120);

        // «Копіювати» стоїть поруч зі стрілками лише на вкладці «Код» і не налазить на назву.
        await expect(page.locator('#copy-btn')).toBeHidden();
        await page.locator('#tab-code').click();
        const copy = await page.locator('#copy-btn').boundingBox();
        const title = await page.locator('h1').boundingBox();
        expect(copy.x >= title.x + title.width || copy.y >= title.y + title.height).toBe(true);
        await page.locator('#tab-blocks').click();
    }
});

test('on a phone the drawing has its own tab and Start opens it', async ({ page }) => {
    const phone = page.viewportSize().width <= 640;
    test.skip(!phone, 'phone layout only');
    await expect(page.locator('#canvas-box')).toBeHidden();
    await page.getByRole('button', { name: 'Керування', exact: true }).click();
    await expect(palette(page, 'repeat')).toBeInViewport();
    await expect(page.locator('.pal-chip[aria-current]')).toHaveText('Керування');
    await page.setViewportSize({ width: 360, height: 640 });
    expect(await page.locator('#palette-nav').evaluate((nav) => nav.scrollWidth <= nav.clientWidth)).toBe(true);
    await page.getByRole('button', { name: 'Датчики', exact: true }).click();
    await expect(expression(page, 'кут')).toBeInViewport();
    await palette(page, 'forward').click();
    await page.locator('#run-btn').click();
    await expect(page.locator('#tab-stage')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#workspace')).toBeHidden();
    await expect(page.locator('#status')).toHaveText('Готово!');
    expect(await hasDrawing(page)).toBe(true);
    await page.locator('#tab-blocks').click();
    await expect(programBlocks(page)).toBeVisible();
});

test('@desktop-chromium-only dragging inserts, nests and deletes blocks', async ({ page }) => {
    await dragTo(page, palette(page, 'repeat'), page.locator('#workspace .blk-slot'));
    await expect(programBlocks(page)).toHaveCount(1);
    await dragTo(page, palette(page, 'forward'), page.locator('#workspace .blk-mouth'));
    expect(await code(page)).toBe('повторити 4 (\n  вперед 50\n)');

    // Повз програму — блок повертається на місце.
    const inner = page.locator('#workspace [data-block-id="2"]');
    await dragTo(page, inner, page.locator('#canvas-box'), { x: 100, y: 100 });
    expect(await code(page)).toBe('повторити 4 (\n  вперед 50\n)');

    // На палітру — видаляється.
    await dragTo(page, inner, page.locator('#palette-title'));
    expect(await code(page)).toBe('повторити 4 (\n)');
    await page.locator('#undo-btn').click();
    expect(await code(page)).toBe('повторити 4 (\n  вперед 50\n)');
});

test('@desktop-chromium-only dropping a block back in place adds no undo step and keeps redo', async ({ page }) => {
    await palette(page, 'forward').click();
    await palette(page, 'right').click();
    await page.locator('#undo-btn').click();
    await dragTo(page, programBlocks(page).first(), page.locator('#workspace .blk-slot'));
    expect(await code(page)).toBe('вперед 50');
    await page.locator('#redo-btn').click();
    expect(await code(page)).toBe('вперед 50\nправоруч 90');
    await page.locator('#undo-btn').click();
    await page.locator('#undo-btn').click();
    await expect(programBlocks(page)).toHaveCount(0);
});

test('@desktop-chromium-only dragging works in the «інакше» branch', async ({ page }) => {
    await palette(page, 'if_else').click();
    const [thenList, elseList] = ['blocks', 'elseBlocks'].map((key) => page.locator(`#workspace [data-list-key="${key}"]`));
    await expect(elseList).toHaveAttribute('aria-label', 'інакше');
    await dragTo(page, palette(page, 'forward'), elseList);
    await dragTo(page, palette(page, 'right'), thenList);
    expect(await code(page)).toBe('якщо край (\n  праворуч 90\n) інакше (\n  вперед 50\n)');
    await dragTo(page, page.locator('#workspace [aria-label="вперед 50"]'), thenList);
    expect(await code(page)).toBe('якщо край (\n  вперед 50\n  праворуч 90\n) інакше (\n)');
    await dragTo(page, page.locator('#workspace [aria-label="вперед 50"]'), elseList);
    expect(await code(page)).toBe('якщо край (\n) інакше (\n  вперед 50\n  праворуч 90\n)');

    // За шапку «інакше» тягнеться весь блок.
    await dragTo(page, page.locator('#workspace .blk-head-next'), page.locator('#palette-title'));
    await expect(programBlocks(page)).toHaveCount(0);
    await page.locator('#undo-btn').click();
    await expect(programBlocks(page)).toHaveCount(3);
});

test('@desktop-chromium-only blocks are dragged into a function and it is dragged whole', async ({ page }) => {
    await dragTo(page, palette(page, 'function'), page.locator('#workspace .blk-slot'));
    const body = page.locator('#workspace .type-function > .blk-mouth');
    await dragTo(page, palette(page, 'forward'), body);
    await dragTo(page, palette(page, 'call'), page.locator('#workspace .type-function > .blk-foot'), { x: -14, y: 10 });
    expect(await code(page)).toBe('створити фігура() (\n  вперед 50\n)\nфігура()');
    // Виклик після перетягування в тіло й назад лишається викликом тієї самої функції.
    await dragTo(page, page.locator('#workspace .type-call .blk-text').first(), page.locator('#workspace .type-forward'));
    expect(await code(page)).toBe('створити фігура() (\n  фігура()\n  вперед 50\n)');
    await dragTo(page, page.locator('#workspace .type-function > .blk-head'), page.locator('#palette-title'));
    await expect(programBlocks(page)).toHaveCount(0);
});

test.describe('touch gestures on the phone palette', () => {
    test.use({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true });

    /** Справжні дотики через протокол Chrome: браузер сам вирішує, чи забрати жест на гортання. */
    async function swipe(page, source, moves) {
        const client = await page.context().newCDPSession(page);
        const box = await source.boundingBox();
        let [x, y] = [box.x + 16, box.y + 16];
        await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
        for (const [dx, dy, steps = 8] of moves) {
            for (let step = 0; step < steps; step += 1) {
                x += dx / steps;
                y += dy / steps;
                await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
            }
        }
        await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
    const scrolled = (page) => page.locator('#palette-list').evaluate((node) => node.scrollLeft);

    /** Палець іде до початкового положення поля, навіть якщо дорогою перетинає зону автогортання. */
    async function dragValue(page, source, target, beside = false) {
        await source.scrollIntoViewIfNeeded();
        const from = await source.boundingBox();
        const to = await target.boundingBox();
        const x = to.x + (beside ? to.width + 6 : to.width / 2);
        const y = to.y + to.height / 2;
        await swipe(page, source, [[x - from.x - 16, y - from.y - 16, 12]]);
    }

    for (const [width, height] of [[360, 640], [375, 667]]) {
        test(`@desktop-chromium-only sockets stay still while dragging a comparison and variable at ${width}×${height}`, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await palette(page, 'create').tap();
            await palette(page, 'if').tap();
            await head(page, 'якщо').getByText('якщо', { exact: true }).tap();
            await palette(page, 'forward').tap();
            // Залишаємо запас прокрутки під полем навіть за компактної палітри.
            for (let i = 0; i < 3; i += 1) await palette(page, 'right').tap();
            const canvas = page.locator('#workspace');
            await canvas.evaluate((el) => { el.scrollTop = 0; });
            expect(await canvas.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeGreaterThan(40);
            await dragValue(page, expression(page, '< менше'), field(page, 'condition').locator('button'));
            await expect(field(page, 'condition').getByRole('button', { name: '< менше' })).toBeVisible();
            expect(await scrollTop(canvas)).toBe(0);

            // Відпускаємо поряд, поза самим полем. Магніт має вибрати відстань, а не число з умови.
            await dragValue(page, expression(page, 'крок'), field(page, 'distance'), true);
            await expect(field(page, 'distance')).toHaveText('крок');
            expect(await scrollTop(canvas)).toBe(0);
            expect(await code(page)).toContain('якщо крок < 100 (\n  вперед крок\n');
        });
    }

    test('@desktop-chromium-only nested condition fits a phone and a landscape tablet', async ({ page }) => {
        await palette(page, 'create').tap();
        await palette(page, 'if').tap();
        const condition = field(page, 'condition');
        await condition.getByRole('button', { name: 'край' }).tap();
        await option(page, '< менше').tap();
        await condition.getByRole('button', { name: '< менше' }).tap();
        await option(page, 'не (заперечити)').tap();
        await condition.getByRole('button', { name: 'крок' }).tap();
        await option(page, '+ додати').tap();
        expect(await code(page)).toContain('якщо не крок + 10 < 100 (');
        for (const [width, height] of [[360, 640], [1024, 768]]) {
            await page.setViewportSize({ width, height });
            const workspace = page.locator('#workspace');
            await expect.poll(() => workspace.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
            for (const item of await condition.locator('button, input').all()) {
                const box = await item.boundingBox();
                expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(39);
            }
        }
    });

    test('@desktop-chromium-only palette collapse and zoom preserve the program and its undo history', async ({ page }) => {
        await palette(page, 'forward').tap();
        const toggle = page.locator('#palette-toggle');
        const canvas = page.locator('#workspace');
        const height = (await canvas.boundingBox()).height;
        await toggle.tap();
        await expect(toggle).toHaveAttribute('aria-expanded', 'false');
        await expect.poll(async () => (await canvas.boundingBox()).height).toBeGreaterThan(height);
        await toggle.tap();
        await expect(toggle).toHaveAttribute('aria-expanded', 'true');
        const width = async () => (await programBlocks(page).boundingBox()).width;
        const initial = await width();
        await page.locator('#zoom-out').tap();
        await expect.poll(width).toBeLessThan(initial);
        await page.locator('#zoom-reset').tap();
        await expect.poll(width).toBeCloseTo(initial);
        await page.locator('#zoom-in').tap();
        await expect.poll(width).toBeGreaterThan(initial);
        expect(await code(page)).toBe('вперед 50');
        await page.locator('#undo-btn').tap();
        await expect(programBlocks(page)).toHaveCount(0);
    });

    async function distanceToSlot(page, source) {
        const from = await source.boundingBox();
        const to = await page.locator('#workspace .blk-slot').boundingBox();
        return [to.x - from.x, to.y - from.y];
    }

    test('@desktop-chromium-only a slanted pull upwards drags the block', async ({ page }) => {
        // Спершу палець іде більше вбік, ніж угору.
        const source = palette(page, 'backward');
        const [dx, dy] = await distanceToSlot(page, source);
        await swipe(page, source, [[-40, -24], [dx + 40, dy + 24]]);
        expect(await code(page)).toBe('назад 50');
        expect(await scrolled(page)).toBe(0);
    });

    test('@desktop-chromium-only a sideways swipe scrolls and adds nothing', async ({ page }) => {
        await swipe(page, palette(page, 'right'), [[-150, -10]]);
        expect(await scrolled(page)).toBeGreaterThan(100);
        await expect(programBlocks(page)).toHaveCount(0);
        // Після гортання блок знову додається. Клік, а не tap: емуляція дотиків губить перший tap після свайпу навіть на порожній сторінці.
        await page.waitForTimeout(400);
        await palette(page, 'right').click();
        await expect(programBlocks(page)).toHaveCount(1);
    });

    test('@desktop-chromium-only scrolling turns into dragging without lifting the finger', async ({ page }) => {
        const source = palette(page, 'right');
        const [dx, dy] = await distanceToSlot(page, source);
        await swipe(page, source, [[-120, 0], [dx + 120, dy, 12]]);
        expect(await scrolled(page)).toBeGreaterThan(80);
        expect(await code(page)).toBe('праворуч 90');
    });

    /** Після збільшення полів для дотику одинадцятий блок може бути за краєм екрана. */
    async function longProgram(page) {
        for (let i = 0; i < 14; i += 1) await palette(page, 'forward').click();
        await expect(programBlocks(page)).toHaveCount(14);
        const canvas = page.locator('#workspace');
        await middleBlock(page).evaluate((node) => node.scrollIntoView({ block: 'center' }));
        return canvas;
    }
    const middleBlock = (page) => programBlocks(page).nth(10);
    const scrollTop = (canvas) => canvas.evaluate((node) => node.scrollTop);

    /** Рух від блока до середини палітри: під час гортання палець часто закінчує саме там. */
    async function toPalette(page, source) {
        const from = await source.boundingBox();
        const bin = await page.locator('#palette-list').boundingBox();
        return bin.y + bin.height / 2 - (from.y + 16);
    }

    test('@desktop-chromium-only a vertical swipe over blocks scrolls the program and deletes nothing', async ({ page }) => {
        const canvas = await longProgram(page);
        const before = await scrollTop(canvas);
        expect(before).toBeGreaterThan(50);
        // Дуга великого пальця: спершу вниз, потім помітно вбік, кінець — над палітрою.
        const down = await toPalette(page, middleBlock(page));
        await swipe(page, middleBlock(page), [[4, down / 2], [90, down / 2]]);
        await expect(programBlocks(page)).toHaveCount(14);
        expect(await scrollTop(canvas)).toBeLessThan(before - 40);
    });

    test('@desktop-chromium-only a block pulled sideways or held is dragged, and deleting is announced', async ({ page }) => {
        await longProgram(page);
        let down = await toPalette(page, middleBlock(page));
        await swipe(page, middleBlock(page), [[60, 6], [0, down - 6]]);
        await expect(programBlocks(page)).toHaveCount(10);
        await expect(page.locator('#status')).toHaveText('Видалено блоків: 4. Кнопка «Скасувати» (↶) поверне їх.');
        await page.locator('#undo-btn').click();
        await expect(programBlocks(page)).toHaveCount(14);

        const client = await page.context().newCDPSession(page);
        const block = programBlocks(page).nth(12);
        await block.scrollIntoViewIfNeeded();
        const box = await block.boundingBox();
        const x = box.x + 16;
        let y = box.y + 16;
        down = await toPalette(page, block);
        await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
        await expect(page.locator('.blk-ghost')).toHaveCount(1);
        for (let step = 0; step < 8; step += 1) {
            y += down / 8;
            await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
        }
        await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await expect(programBlocks(page)).toHaveCount(12);
    });
});

test('@desktop-chromium-only a rejected number edit restores the input and keeps the saved program', async ({ page }) => {
    // Довга назва з файла заповнює код до межі без тисяч DOM-елементів.
    const name = 'а'.repeat(MAX_CODE_LENGTH_CHARS - 'вперед 1\nстворити  = 10'.length);
    const program = [{ type: 'forward', distance: 1 }, { type: 'create', name, value: 10 }];
    await openFile(page, jsonFile(JSON.stringify({ format: 'ravlyk-blocks', version: 3, program })));
    const distance = field(page, 'distance');
    await distance.fill('12');
    await distance.press('Enter');
    await expect(page.locator('#status')).toContainText('Програма завелика');
    await expect(distance).toHaveValue('1');
    expect(await asksBeforeLeaving(page)).toBe(false);
    await distance.fill('2');
    await distance.press('Enter');
    await expect(distance).toHaveValue('2');
    await page.locator('#undo-btn').click();
    expect(await asksBeforeLeaving(page)).toBe(false);
});
