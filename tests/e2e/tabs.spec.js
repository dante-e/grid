import { test, expect } from '@playwright/test';

async function draft(page, text) {
  await page.locator('#editor-cm .cm-content').click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText(text);
}

test('tabs isolate drafts, applied documents and undo', async ({page}) => {
  await page.goto('/');
  await draft(page, '{"pending":true}');
  await page.click('#new-document');
  await expect(page.locator('#editor-cm .cm-content')).toHaveText('');
  await draft(page, '{"second":2}');
  await page.click('#btn-grid');
  await expect(page.locator('#undo')).toBeHidden();
  await page.locator('#documents div').first().locator('button').first().click();
  await expect(page.locator('[data-json-pointer="/members/0/name"]')).toBeVisible();
  await expect(page.locator('#editor-cm .cm-content')).toHaveText('{"pending":true}');
  await page.click('#btn-grid');
  await page.click('#undo');
  await expect(page.locator('[data-json-pointer="/members/0/name"]')).toBeVisible();
  await page.locator('#documents div').last().locator('button').first().click();
  await expect(page.locator('[data-json-pointer="/second"]')).toHaveText('2');
  await page.locator('#documents [aria-current] + button').click();
  await expect(page.locator('#documents')).toBeHidden();
  await expect(page.locator('[data-json-pointer="/members/0/name"]')).toBeVisible();
});

test('mobile tabs guard unapplied drafts and restore only active data', async ({page}) => {
  await page.setViewportSize({width:320,height:568});
  await page.goto('/');
  await page.click('#new-document');
  await draft(page, '{"keep":1}');
  page.once('dialog', dialog => dialog.dismiss());
  await page.locator('#documents [aria-current] + button').click();
  await expect(page.locator('#documents div')).toHaveCount(2);
  await page.click('#btn-grid');
  await expect(page.locator('[data-json-pointer="/keep"]')).toHaveText('1');
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(320);
  await page.reload();
  await expect(page.locator('#documents')).toBeHidden();
  await expect(page.locator('[data-json-pointer="/keep"]')).toHaveText('1');
});

test('switching back restores XML mode and the focused subtree', async ({page}) => {
  await page.goto('/');
  await draft(page, '<order><id>17</id></order>');
  await page.click('#btn-grid');
  await page.getByRole('button', {name:'Actions for order'}).click();
  await page.getByRole('button', {name:'Focus order'}).click();
  await page.click('#new-document');
  await expect(page.locator('#xml-badge')).toBeHidden();
  await page.locator('#documents div').first().locator('button').first().click();
  await expect(page.locator('#focus-breadcrumb')).toContainText('order');
  await expect(page.locator('[data-json-pointer="/order/id"]')).toHaveText('17');
  await page.click('#source');
  await expect(page.locator('#xml-badge')).toBeVisible();
});
