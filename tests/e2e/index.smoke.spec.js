import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const GAME_CODE = [
  '\u0433\u0440\u0430\u0442\u0438 (',
  '  \u044f\u043a\u0449\u043e \u043a\u043b\u0430\u0432\u0456\u0448\u0430 "\u0432\u043d\u0438\u0437" ( \u043d\u0430\u0437\u0430\u0434 3 )',
  ')',
].join('\n');

// On narrow screens a run switches to the canvas tab; go back before typing.
async function fillEditor(page, code) {
  const tab = page.locator('#workspace-editor-tab');
  if (await tab.isVisible()) await tab.click();
  await page.locator('#code-editor').fill(code);
}

async function enableAccessibilityModalStressMode(page) {
  await page.locator('#accessibility-toggle').click();
  await page.locator('#high-contrast-input').check({ force: true });
  await page.locator('#larger-text-input').check({ force: true });
  // Escape is the stable setup path here; close-button touch coverage lives in a dedicated test below.
  await page.keyboard.press('Escape');
}

async function expectButtonsNotToOverflow(page, buttonIds) {
  const buttonOverflow = await page.evaluate((ids) => {
    return ids.map((id) => {
      const element = document.getElementById(id);
      if (!element) {
        return { id, missing: true };
      }
      return {
        id,
        missing: false,
        widthOverflow: element.scrollWidth > element.clientWidth + 1,
        heightOverflow: element.scrollHeight > element.clientHeight + 1,
      };
    });
  }, buttonIds);

  for (const result of buttonOverflow) {
    expect(result.missing).toBe(false);
    expect(result.widthOverflow).toBe(false);
    expect(result.heightOverflow).toBe(false);
  }
}

test.describe('Ravlyk UI smoke', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/index.html');
  });

  test('help modal closes on Escape and returns focus to help button', async ({ page }) => {
    const helpBtn = page.locator('#help-btn');
    await helpBtn.click();

    const modal = page.locator('#help-modal-overlay');
    await expect(modal).not.toHaveClass(/hidden/);

    await page.keyboard.press('Escape');
    await expect(modal).toHaveClass(/hidden/);
    await expect(helpBtn).toBeFocused();
  });

  test('editor lets keyboard users move focus out with Escape then Tab', async ({ page }) => {
    const editor = page.locator('#code-editor');
    await editor.focus();
    await expect(editor).toBeFocused();

    await page.keyboard.press('Escape');
    await page.keyboard.press('Tab');
    await expect(editor).not.toBeFocused();

    await editor.focus();
    await page.keyboard.press('Shift+Tab');
    await expect(editor).not.toBeFocused();
  });

  test('accessibility panel traps focus and persists high contrast after reload', async ({ page }) => {
    await page.evaluate(() => localStorage.removeItem('ravlyk_accessibility_settings_v2'));

    await page.locator('#accessibility-toggle').click();
    const panel = page.locator('#accessibility-panel');
    await expect(panel).not.toHaveClass(/hidden/);

    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');

    const focusInsidePanel = await page.evaluate(() => {
      const panelElement = document.getElementById('accessibility-panel');
      return Boolean(panelElement && document.activeElement && panelElement.contains(document.activeElement));
    });
    expect(focusInsidePanel).toBe(true);

    const highContrastInput = page.locator('#high-contrast-input');
    await highContrastInput.check({ force: true });
    await expect
      .poll(async () => page.evaluate(() => document.documentElement.classList.contains('a11y-high-contrast')))
      .toBe(true);

    await page.reload();
    await expect
      .poll(async () => page.evaluate(() => document.documentElement.classList.contains('a11y-high-contrast')))
      .toBe(true);
  });

  test('accessibility panel closes from close button in high-contrast larger-text mode', async ({ page }, testInfo) => {
    test.skip(!/mobile|tablet/i.test(testInfo.project.name), 'Touch interaction case for touch projects');

    await page.locator('#accessibility-toggle').click();
    const panel = page.locator('#accessibility-panel');
    await expect(panel).not.toHaveClass(/hidden/);

    await page.locator('#high-contrast-input').check({ force: true });
    await page.locator('#larger-text-input').check({ force: true });

    const closeButtonIsTopmost = await page.evaluate(() => {
      const button = document.getElementById('close-accessibility-panel-btn');
      if (!button) return false;
      const rect = button.getBoundingClientRect();
      const x = rect.left + (rect.width / 2);
      const y = rect.top + (rect.height / 2);
      const hit = document.elementFromPoint(x, y);
      return hit === button;
    });
    expect(closeButtonIsTopmost).toBe(true);

    // Touch emulation reports a false positive intercept on this control even when the button is topmost.
    await page.locator('#close-accessibility-panel-btn').click({ force: true });

    await expect(panel).toHaveClass(/hidden/);
    await expect(page.locator('#accessibility-toggle')).toBeFocused();
  });

  test('game mode blocks page scroll on arrow keys', async ({ page }) => {
    await page.evaluate((code) => {
      window.scrollTo(0, 500);
      const editor = document.getElementById('code-editor');
      if (editor) {
        editor.value = code;
      }
    }, GAME_CODE);

    await page.locator('#run-btn').click();
    await page.waitForTimeout(200);

    const before = await page.evaluate(() => window.scrollY);
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(200);
    const after = await page.evaluate(() => window.scrollY);

    expect(after).toBe(before);

    await page.evaluate(() => {
      if (window.ravlykInterpreterInstance && typeof window.ravlykInterpreterInstance.stopExecution === 'function') {
        window.ravlykInterpreterInstance.stopExecution();
      }
    });
  });

  test('example smoke-run starts game mode and can be stopped', async ({ page }) => {
    const gameExample = page.locator('.example-block').last();
    await gameExample.click();

    await expect(page.locator('#stop-btn')).toBeEnabled();
    await expect(page.locator('#ravlyk-command-indicator')).toContainText('\u0433\u0440\u0430\u0442\u0438');

    await page.evaluate(() => {
      if (window.ravlykInterpreterInstance && typeof window.ravlykInterpreterInstance.stopExecution === 'function') {
        window.ravlykInterpreterInstance.stopExecution();
      }
    });

    await expect(page.locator('#run-btn')).toBeEnabled();
  });

  test('example asks before replacing existing code and returns focus on cancel', async ({ page }) => {
    const editor = page.locator('#code-editor');
    const example = page.locator('.example-block').first();
    const originalCode = 'вперед 17 // моя робота';
    const exampleCode = await example.getAttribute('data-code');

    await editor.fill(originalCode);
    await example.focus();
    await example.press('Enter');

    const modal = page.locator('#example-confirm-modal-overlay');
    await expect(modal).not.toHaveClass(/hidden/);
    await expect(editor).toHaveValue(originalCode);
    await expect(page.locator('#cancel-example-btn')).toBeFocused();

    await page.locator('#cancel-example-btn').click();
    await expect(modal).toHaveClass(/hidden/);
    await expect(editor).toHaveValue(originalCode);
    await expect(example).toBeFocused();

    await example.click();
    await page.locator('#confirm-example-btn').click();
    await expect(modal).toHaveClass(/hidden/);
    await expect(editor).toHaveValue(exampleCode);
  });

  test('download modal opens, closes on Escape, and returns focus to download button', async ({ page }) => {
    const downloadBtn = page.locator('#download-btn');
    await downloadBtn.click();

    const downloadModal = page.locator('#download-modal-overlay');
    await expect(downloadModal).not.toHaveClass(/hidden/);
    await expect(page.locator('#download-image-btn')).toBeVisible();
    await expect(page.locator('#download-image-btn')).toHaveText('Зберегти малюнок');
    await expect(page.locator('#download-gif-btn')).toHaveText('Зберегти анімацію');
    await expect(page.locator('#download-code-btn')).toHaveText('Зберегти код');
    await expect(page.locator('#download-code-btn')).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(downloadModal).toHaveClass(/hidden/);
    await expect(downloadBtn).toBeFocused();
  });

  test('download modal buttons do not overflow in high-contrast larger-text mode', async ({ page }) => {
    await enableAccessibilityModalStressMode(page);

    await page.locator('#download-btn').click();
    await expect(page.locator('#download-modal-overlay')).not.toHaveClass(/hidden/);
    await expectButtonsNotToOverflow(page, ['download-image-btn', 'download-gif-btn', 'download-code-btn', 'close-download-modal-btn']);
  });

  test('download save options stay in one row above cancel button on desktop', async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 650 });
    await page.locator('#download-btn').click();
    await expect(page.locator('#download-modal-overlay')).not.toHaveClass(/hidden/);

    const layout = await page.evaluate(() => {
      const ids = ['download-image-btn', 'download-gif-btn', 'download-code-btn', 'close-download-modal-btn'];
      const rects = Object.fromEntries(ids.map((id) => {
        const rect = document.getElementById(id).getBoundingClientRect();
        return [id, { top: rect.top, bottom: rect.bottom, left: rect.left }];
      }));
      return rects;
    });

    expect(Math.abs(layout['download-image-btn'].top - layout['download-gif-btn'].top)).toBeLessThan(2);
    expect(Math.abs(layout['download-gif-btn'].top - layout['download-code-btn'].top)).toBeLessThan(2);
    expect(layout['download-image-btn'].left).toBeLessThan(layout['download-gif-btn'].left);
    expect(layout['download-gif-btn'].left).toBeLessThan(layout['download-code-btn'].left);
    expect(layout['close-download-modal-btn'].top).toBeGreaterThan(layout['download-image-btn'].bottom);
  });

  test('all modal action buttons stay readable in high-contrast larger-text mode', async ({ page }) => {
    await enableAccessibilityModalStressMode(page);

    await page.locator('#help-btn').click();
    await expect(page.locator('#help-modal-overlay')).not.toHaveClass(/hidden/);
    await expectButtonsNotToOverflow(page, ['to-manual-btn-modal', 'close-help-modal-btn']);
    await page.keyboard.press('Escape');

    await page.locator('#clear-btn').click();
    await expect(page.locator('#clear-confirm-modal-overlay')).not.toHaveClass(/hidden/);
    await expectButtonsNotToOverflow(page, ['confirm-clear-btn', 'cancel-clear-btn']);
    await page.keyboard.press('Escape');

    await page.fill('#code-editor', 'мій код');
    await page.locator('.example-block').first().click();
    await expect(page.locator('#example-confirm-modal-overlay')).not.toHaveClass(/hidden/);
    await expectButtonsNotToOverflow(page, ['confirm-example-btn', 'cancel-example-btn']);
    await page.keyboard.press('Escape');

    await fillEditor(page, GAME_CODE);
    await page.locator('#run-btn').click();
    await expect(page.locator('#stop-btn')).toBeEnabled();

    await page.keyboard.press('Escape');
    await expect(page.locator('#stop-confirm-modal-overlay')).not.toHaveClass(/hidden/);
    await expectButtonsNotToOverflow(page, ['confirm-stop-btn', 'cancel-stop-btn']);
    await page.keyboard.press('Escape');

    await page.evaluate(() => {
      if (window.ravlykInterpreterInstance && typeof window.ravlykInterpreterInstance.stopExecution === 'function') {
        window.ravlykInterpreterInstance.stopExecution();
      }
    });
  });

  test('escape opens and closes stop confirm modal while code is executing', async ({ page }) => {
    const code = [
      'грати (',
      '  якщо клавіша "вгору" ( вперед 3 )',
      ')',
    ].join('\n');

    await page.fill('#code-editor', code);
    await page.locator('#run-btn').click();
    await expect(page.locator('#stop-btn')).toBeEnabled();

    const stopModal = page.locator('#stop-confirm-modal-overlay');
    await page.keyboard.press('Escape');
    await expect(stopModal).not.toHaveClass(/hidden/);

    await page.keyboard.press('Escape');
    await expect(stopModal).toHaveClass(/hidden/);
    await expect(page.locator('#stop-btn')).toBeEnabled();

    await page.evaluate(() => {
      if (window.ravlykInterpreterInstance && typeof window.ravlykInterpreterInstance.stopExecution === 'function') {
        window.ravlykInterpreterInstance.stopExecution();
      }
    });
    await expect(page.locator('#run-btn')).toBeEnabled();
  });

  test('download modal can export drawing as PNG', async ({ page }) => {
    await page.fill('#code-editor', 'повторити 4 ( вперед 40 праворуч 90 )');
    await page.locator('#run-btn').click();
    await expect(page.locator('#run-btn')).toBeEnabled();

    await page.locator('#download-btn').click();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#download-image-btn').click(),
    ]);
    await expect(page.locator('#download-modal-overlay')).toHaveClass(/hidden/);

    const suggestedName = download.suggestedFilename();
    expect(suggestedName).toMatch(/^ravlyk-малюнок-\d+\.png$/);
  });

  test('download modal can export code as TXT', async ({ page }) => {
    await page.fill('#code-editor', 'вперед 25');
    await page.locator('#download-btn').click();

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#download-code-btn').click(),
    ]);
    await expect(page.locator('#download-modal-overlay')).toHaveClass(/hidden/);

    const suggestedName = download.suggestedFilename();
    expect(suggestedName).toMatch(/^ravlyk-code-\d+\.txt$/);
  });

  test('download modal can export a short animation as GIF', async ({ page }) => {
    await page.fill('#code-editor', 'повторити 4 ( вперед 20 праворуч 90 )');
    await page.locator('#download-btn').click();

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#download-gif-btn').click(),
    ]);

    expect(download.suggestedFilename()).toMatch(/^ravlyk-анімація-\d+\.gif$/);

    // Read the bytes the Worker actually produced, not just the download event.
    const savedPath = await download.path();
    const header = (await readFile(savedPath)).subarray(0, 6).toString('latin1');
    expect(header).toBe('GIF89a');

    await expect(page.locator('#gif-progress-overlay')).toHaveClass(/hidden/);
    await expect(page.locator('#run-btn')).toBeEnabled();
  });

  test('cancelling a GIF recording downloads nothing and frees the editor', async ({ page }) => {
    const downloads = [];
    page.on('download', (download) => downloads.push(download));

    await page.fill('#code-editor', 'повторити 80 ( вперед 5 праворуч 4.5 )');
    await page.locator('#download-btn').click();
    await page.locator('#download-gif-btn').click();

    const overlay = page.locator('#gif-progress-overlay');
    await expect(overlay).not.toHaveClass(/hidden/);
    await page.locator('#cancel-gif-btn').click();

    await expect(overlay).toHaveClass(/hidden/);
    await expect(page.locator('#run-btn')).toBeEnabled();
    expect(downloads).toHaveLength(0);

    // A cancelled export must leave the editor usable for an ordinary run.
    await fillEditor(page, 'вперед 30');
    await page.locator('#run-btn').click();
    await expect(page.locator('#run-btn')).toBeEnabled();
  });

  test('GIF export refuses a game program without clearing the drawing', async ({ page }) => {
    const countDrawnPixels = () => page.evaluate(() => {
      const canvas = document.getElementById('ravlyk-canvas');
      const ctx = canvas?.getContext?.('2d');
      if (!canvas || !ctx) return 0;
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let colored = 0;
      for (let index = 3; index < pixels.length; index += 4) {
        if (pixels[index] > 0) colored += 1;
      }
      return colored;
    });

    await page.fill('#code-editor', 'повторити 4 ( вперед 40 праворуч 90 )');
    await page.locator('#run-btn').click();
    await expect(page.locator('#run-btn')).toBeEnabled();
    const pixelsBeforeGifAttempt = await countDrawnPixels();
    expect(pixelsBeforeGifAttempt).toBeGreaterThan(0);

    await fillEditor(page, GAME_CODE);
    await page.locator('#download-btn').click();
    await page.locator('#download-gif-btn').click();

    await expect(page.locator('#global-message-display'))
      .toContainText('Запис GIF поки доступний для малювання');
    await expect.poll(countDrawnPixels).toBe(pixelsBeforeGifAttempt);
  });

  // The stylesheet targeted `.help-box-main h3` while the markup has always used
  // <h2>, so the heading silently lost its centring and accent colour.
  test('help box heading keeps its centred accent styling', async ({ page }) => {
    const heading = page.locator('#helpbox-title');
    await expect(heading).toBeVisible();

    const style = await heading.evaluate((element) => {
      const computed = getComputedStyle(element);
      return { tag: element.tagName, textAlign: computed.textAlign, color: computed.color };
    });

    expect(style.tag).toBe('H2');
    expect(style.textAlign).toBe('center');
    // Must be the teal accent from .help-box-main, not the inherited heading colour.
    expect(style.color).not.toBe('rgb(75, 0, 130)');
  });

  test('switching mobile workspace tabs keeps drawn canvas content', async ({ page }, testInfo) => {
    const code = 'повторити 4 ( вперед 80 праворуч 90 )';
    await page.fill('#code-editor', code);
    await page.locator('#run-btn').click();
    await expect(page.locator('#run-btn')).toBeEnabled();

    const alphaBeforeSwitch = await page.evaluate(() => {
      const canvas = document.getElementById('ravlyk-canvas');
      const ctx = canvas && canvas.getContext ? canvas.getContext('2d') : null;
      if (!canvas || !ctx) return 0;
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let colored = 0;
      for (let i = 3; i < pixels.length; i += 4) {
        if (pixels[i] > 0) colored++;
      }
      return colored;
    });

    expect(alphaBeforeSwitch).toBeGreaterThan(0);

    const isTabbedWorkspace = await page.evaluate(() => {
      const tabList = document.querySelector('.workspace-tabs');
      if (!tabList) return false;
      return getComputedStyle(tabList).display !== 'none';
    });

    if (isTabbedWorkspace) {
      await page.locator('#workspace-canvas-tab').click();
      await page.waitForTimeout(150);
      await page.locator('#workspace-editor-tab').click();
      await page.waitForTimeout(100);
      await page.locator('#workspace-canvas-tab').click();
      await page.waitForTimeout(150);
    } else {
      expect(/mobile|tablet/i.test(testInfo.project.name)).toBe(false);
    }

    const alphaAfterSwitch = await page.evaluate(() => {
      const canvas = document.getElementById('ravlyk-canvas');
      const ctx = canvas && canvas.getContext ? canvas.getContext('2d') : null;
      if (!canvas || !ctx) return 0;
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let colored = 0;
      for (let i = 3; i < pixels.length; i += 4) {
        if (pixels[i] > 0) colored++;
      }
      return colored;
    });

    expect(alphaAfterSwitch).toBeGreaterThan(0);
  });

  test('validation keeps the old drawing and runtime errors keep partial output', async ({ page }) => {
    const countDrawnPixels = () => page.evaluate(() => {
      const canvas = document.getElementById('ravlyk-canvas');
      const ctx = canvas?.getContext?.('2d');
      if (!canvas || !ctx) return 0;
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let colored = 0;
      for (let index = 3; index < pixels.length; index += 4) {
        if (pixels[index] > 0) colored += 1;
      }
      return colored;
    });

    await page.fill('#code-editor', 'вперед 80');
    await page.locator('#run-btn').click();
    await expect(page.locator('#run-btn')).toBeEnabled();
    const pixelsBeforeInvalidCode = await countDrawnPixels();
    expect(pixelsBeforeInvalidCode).toBeGreaterThan(0);

    await fillEditor(page, 'вперед');
    await page.locator('#run-btn').click();
    await expect.poll(countDrawnPixels).toBe(pixelsBeforeInvalidCode);

    await fillEditor(page, 'вперед 80\nвперед 10 / 0');
    await page.locator('#run-btn').click();
    await expect(page.locator('#run-btn')).toBeEnabled();
    await expect.poll(countDrawnPixels).toBeGreaterThan(0);
  });

  test('deep numeric expressions show a friendly parser error', async ({ page }) => {
    const depth = 101;
    const code = 'вперед ' + '('.repeat(depth) + '1' + ')'.repeat(depth);

    await page.fill('#code-editor', code);
    await page.locator('#run-btn').click();

    const message = page.locator('#global-message-display');
    await expect(message).toContainText('Числовий вираз має забагато вкладених дужок або знаків');
    await expect(message).not.toContainText('Maximum call stack');
  });
});

test('lesson code examples can be opened in the editor', async ({ page }) => {
  await page.goto('/lessons.html?lesson=lesson1');
  const lesson = page.locator('#lesson1');
  await expect(lesson.getByText('Приклад з помилкою')).toBeVisible();

  const open = lesson.getByRole('link', { name: 'Відкрити в редакторі' }).first();
  await expect(open).toHaveAttribute('href', /index\.html#code=/);
  await page.goto(await open.getAttribute('href'));
  await expect(page.locator('#code-editor')).toHaveValue('вперед 100');
});

