import { expect, test } from '@playwright/test';
import { encodeCodeForUrlHash } from '../../js/modules/share.js';

const editor = (page) => page.locator('#code-editor');
const sharedUrl = (code) => `/index.html#code=${encodeCodeForUrlHash(code)}`;

/** Чи перепитає сторінка перед закриттям. */
const asksBeforeLeaving = (page) => page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })));

test('@cross-browser-smoke the editor asks before losing unsaved code', async ({ page }) => {
    await page.goto('/index.html');
    expect(await asksBeforeLeaving(page)).toBe(false);
    await editor(page).fill('вперед 77');
    expect(await asksBeforeLeaving(page)).toBe(true);
    await editor(page).fill('  \n');
    expect(await asksBeforeLeaving(page)).toBe(false);
});

test('code still runs after the child decides to stay', async ({ page }) => {
    await page.goto('/index.html');
    await editor(page).fill('вперед 77');
    await asksBeforeLeaving(page);
    await page.locator('#run-btn').click();
    await expect(page.locator('#global-message-display')).toContainText('успішно');
});

test('a saved file and an untouched example do not trigger the question', async ({ page }) => {
    await page.goto('/index.html');
    await editor(page).fill('вперед 77');
    await page.locator('#download-btn').click();
    const download = page.waitForEvent('download');
    await page.locator('#download-code-btn').click();
    await download;
    expect(await asksBeforeLeaving(page)).toBe(false);
    await editor(page).fill('вперед 78');
    expect(await asksBeforeLeaving(page)).toBe(true);
    await editor(page).fill(await page.locator('[data-code]').first().getAttribute('data-code'));
    expect(await asksBeforeLeaving(page)).toBe(false);
});

test('reloading a shared link asks once its code is edited', async ({ page }) => {
    await page.goto(sharedUrl('вперед 10'));
    await expect(editor(page)).toHaveValue('вперед 10');
    expect(await asksBeforeLeaving(page)).toBe(false);
    await editor(page).click();
    await page.keyboard.press('End');
    await page.keyboard.type('0');
    const dialog = page.waitForEvent('dialog');
    const reload = page.reload({ timeout: 3000 }).catch(() => {});
    const question = await dialog;
    expect(question.type()).toBe('beforeunload');
    await question.dismiss();
    await reload;
    await expect(editor(page)).toHaveValue('вперед 100');
});

test('a link opened over unsaved code asks first and never comes back by itself', async ({ page }) => {
    await page.goto('/index.html');
    await editor(page).fill('вперед 77');
    const answers = [false, true];
    const questions = [];
    page.on('dialog', (dialog) => {
        questions.push(dialog.type());
        return answers.shift() ? dialog.accept() : dialog.dismiss();
    });
    const hash = `#code=${encodeCodeForUrlHash('назад 5')}`;
    await page.evaluate((value) => { window.location.hash = value; }, hash);
    await expect.poll(() => questions.length).toBe(1);
    await expect(editor(page)).toHaveValue('вперед 77');
    expect(new URL(page.url()).hash).toBe('');

    await page.evaluate((value) => { window.location.hash = value; }, hash);
    await expect(editor(page)).toHaveValue('назад 5');
    expect(questions).toEqual(['confirm', 'confirm']);
});

test('saving edited shared code drops the old link from the address', async ({ page }) => {
    await page.goto(sharedUrl('вперед 10'));
    await editor(page).fill('вперед 99');
    await page.locator('#download-btn').click();
    const download = page.waitForEvent('download');
    await page.locator('#download-code-btn').click();
    await download;
    expect(new URL(page.url()).hash).toBe('');
});

test('@cross-browser-smoke the Artist asks before losing an unfinished program', async ({ page }) => {
    await page.goto('/artist/?level=12');
    await expect(page.locator('#pblock-list .blk-palette').first()).toBeAttached();
    expect(await asksBeforeLeaving(page)).toBe(false);
    for (const id of ['welcome-overlay', 'intro-overlay']) {
        await page.waitForTimeout(300);
        if (await page.locator(`#${id}`).isVisible()) await page.keyboard.press('Escape');
    }
    await page.locator('[data-palette-type="forward"]').click();
    await expect(page.locator('#block-count')).toContainText('Блоків: 1');
    expect(await asksBeforeLeaving(page)).toBe(true);
});
