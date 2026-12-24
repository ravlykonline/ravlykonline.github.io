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
    await page.locator('#palette').evaluate((node) => window.scrollTo(0, node.getBoundingClientRect().top + window.scrollY - 200));
    const blocks = page.locator('#pblock-list .blk-palette');
    const list = page.locator('#pblock-list');
    expect(await drag(page, blocks.nth(1), [[-40, 24], [-20, 60]])).toBe(1);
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
