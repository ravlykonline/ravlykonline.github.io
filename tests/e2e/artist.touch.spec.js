import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true });

async function openLevel(page, level) {
    await page.goto(`/artist/?level=${level}`);
    // Вітання та пояснення рівня закриваються Escape.
    await page.waitForTimeout(300);
    for (const id of ['welcome-overlay', 'intro-overlay']) {
        const overlay = page.locator(`#${id}`);
        await page.waitForTimeout(200);
        if (await overlay.isVisible()) await page.keyboard.press('Escape');
    }
    await expect(page.locator('#app-main')).not.toHaveAttribute('inert', /.*/);
}

/** Справжні дотики через протокол Chrome: браузер сам вирішує, чи забрати жест на гортання. */
async function drag(page, source, moves) {
    const client = await page.context().newCDPSession(page);
    const box = await source.boundingBox();
    let [x, y] = [box.x + 16, box.y + 16];
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (const [dx, dy] of moves) {
        for (let step = 0; step < 8; step += 1) {
            x += dx / 8;
            y += dy / 8;
            await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
        }
    }
    const dragging = await page.locator('.blk-ghost').count();
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    return dragging;
}

test('@desktop-chromium-only a slanted pull drags an Artist block, a sideways swipe scrolls', async ({ page }) => {
    await openLevel(page, 21);
    const blocks = page.locator('#pblock-list .blk-palette');
    const list = page.locator('#pblock-list');
    expect(await drag(page, blocks.nth(1), [[-40, -24], [-90, -170]])).toBe(1);
    await expect(page.locator('#block-count')).toContainText('Блоків: 1');
    expect(await list.evaluate((node) => node.scrollLeft)).toBe(0);
    expect(await drag(page, blocks.nth(1), [[-90, 6]])).toBe(0);
    expect(await list.evaluate((node) => node.scrollLeft)).toBeGreaterThan(50);
});

test('@desktop-chromium-only the Artist leads to the block editor only from free drawing', async ({ page }) => {
    await openLevel(page, 1);
    await expect(page.locator('#blocks-link')).toBeHidden();
    await expect(page.locator('#success-blocks')).toBeHidden();
    await openLevel(page, 21);
    await expect(page.locator('#blocks-link a')).toHaveAttribute('href', '/blocks/');
    await expect(page.locator('#blocks-link')).toBeVisible();

    // Вісім різних ліній завершують вільний рівень.
    const types = { F: 'forward', R: 'right', L: 'left' };
    for (const key of 'FRFLFRFRFLFRFLF') await page.locator(`[data-palette-type="${types[key]}"]`).click();
    await page.locator('#btn-run').click();
    await expect(page.locator('#success-blocks')).toBeVisible({ timeout: 20_000 });
});

test('@desktop-chromium-only the game fits a phone screen on every level', async ({ page }) => {
    await openLevel(page, 1);
    for (const size of [{ width: 320, height: 568 }, { width: 360, height: 640 }, { width: 390, height: 844 }]) {
        await page.setViewportSize(size);
        for (let level = 1; level <= 21; level += 1) {
            await page.goto(`/artist/?level=${level}`);
            await expect(page.locator('#pblock-list .blk-palette').first()).toBeAttached();
            const result = await page.evaluate(() => {
                const rect = (selector) => document.querySelector(selector).getBoundingClientRect();
                const order = ['#instr-box', '#grid-wrap', '#workspace', '#palette', '.run-controls'].map(rect);
                return {
                    overflow: [document.documentElement.scrollWidth - document.documentElement.clientWidth, document.documentElement.scrollHeight - window.innerHeight],
                    stacked: order.every((box, index) => index === 0 || box.top >= order[index - 1].bottom),
                    width: window.innerWidth,
                    bottom: order.at(-1).bottom,
                    program: order[2].height,
                };
            });
            const label = `${size.width}x${size.height}, level ${level}`;
            expect(Math.max(...result.overflow), label).toBeLessThanOrEqual(0);
            expect(result.width, label).toBe(size.width);
            expect(result.stacked, label).toBe(true);
            expect(result.bottom, label).toBeLessThanOrEqual(size.height);
            expect(result.program, label).toBeGreaterThan(70);
        }
    }
});

test('@desktop-chromium-only on a phone the field grows while the snail draws', async ({ page }) => {
    await openLevel(page, 7);
    const height = () => page.locator('#grid-wrap').evaluate((node) => node.offsetHeight);
    const small = await height();
    await page.locator('#btn-hint').click();
    await page.locator('#pblock-list .blk-palette').first().click();
    await page.locator('#btn-step').click();
    await expect(page.locator('#palette')).toBeHidden();
    await expect(page.locator('#hint-text')).toBeHidden();
    await expect.poll(height).toBeGreaterThan(small * 1.5);
    await page.locator('#btn-stop').click();
    await expect(page.locator('#palette')).toBeVisible();
    await expect.poll(height).toBe(small);

    await page.locator('#btn-workspace-menu').click();
    await page.locator('#btn-view-code').click();
    await expect(page.locator('#code-view')).toBeVisible();
    await page.locator('#btn-workspace-menu').click();
    await expect(page.locator('#btn-view-code')).toHaveText('Показати блоки');
    await page.locator('#btn-view-code').click();
    await expect(page.locator('#code-view')).toBeHidden();
});
