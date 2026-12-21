import { test, expect } from '@playwright/test';

test('copy JSON preserves large integer IDs after a neighboring edit', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: async text => { window.copied = text; } }
  }));
  await page.goto('/');
  await page.locator('#editor-cm .cm-content').click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText('{"id":9007199254740993,"qty":1}');
  await page.click('#btn-format');
  await page.click('#btn-grid');
  await expect(page.locator('[data-json-pointer="/id"]')).toHaveText('9007199254740993');
  await page.dblclick('[data-json-pointer="/qty"]');
  await page.keyboard.type('2');
  await page.keyboard.press('Enter');
  await page.click('#more');
  await page.click('[data-export=clipboard]');
  await expect.poll(() => page.evaluate(() => window.copied)).toContain('"id": 9007199254740993');
});
