import { expect, test } from '@playwright/test';

test('production deployment loads and renders a grid', async ({ page }) => {
  const consoleErrors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });

  await page.goto('/');
  await expect(page).toHaveTitle(/JSON Grid/);

  await expect(page.getByRole('region', { name: 'Data grid output' })).toContainText('squadName');
  await expect(page.locator('[data-json-pointer="/members/0/name"]')).toHaveText('Bentley Clayton');
  expect(consoleErrors).toEqual([]);
});

test('focuses a nested subtree and returns through breadcrumbs', async ({ page }) => {
  await page.goto('/');

  await page.getByRole('button', { name: 'Actions for members' }).click();
  await page.getByRole('button', { name: 'Focus members' }).click();

  await expect(page.getByRole('navigation', { name: 'Focused JSON path' })).toBeVisible();
  await expect(page.locator('#focus-breadcrumb')).toHaveText(/root.*members/);
  await expect(page.locator('[data-json-pointer="/0/name"]')).toHaveCount(0);
  await expect(page.locator('[data-json-pointer="/members/0/name"]')).toHaveText('Bentley Clayton');
  await expect(page.getByRole('region', { name: 'Data grid output' })).not.toContainText('squadName');
  expect(new URL(page.url()).hash).toBe('');

  await page.reload();
  await expect(page.getByRole('region', { name: 'Data grid output' })).not.toContainText('squadName');
  await page.getByRole('button', { name: 'root', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Data grid output' })).toContainText('squadName');
  await expect(page.getByRole('navigation', { name: 'Focused JSON path' })).toBeHidden();
});

test('production deployment exposes hosting metadata', async ({ request }) => {
  const [cname, robots, sitemap] = await Promise.all([
    request.get('/CNAME'),
    request.get('/robots.txt'),
    request.get('/sitemap.xml'),
  ]);

  expect(cname.ok()).toBe(true);
  expect((await cname.text()).trim()).toBe('www.jsongrid.dev');
  expect(await robots.text()).toContain('Sitemap: https://www.jsongrid.dev/sitemap.xml');
  expect(await sitemap.text()).toContain('<loc>https://www.jsongrid.dev/</loc>');
});

test('mobile layout keeps every primary surface usable without page overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');

  await expect(page.locator('.editor-panel')).toBeVisible();
  const layout = await page.evaluate(() => ({
    viewportWidth: innerWidth,
    bodyWidth: document.body.scrollWidth,
    editorHeight: document.querySelector('.editor-panel').getBoundingClientRect().height,
    gridHeight: document.querySelector('.grid-panel').getBoundingClientRect().height,
    pathBottom: document.querySelector('#json-path-panel').getBoundingClientRect().bottom,

  }));

  expect(layout.bodyWidth).toBe(layout.viewportWidth);
  expect(layout.editorHeight).toBeGreaterThan(220);
  expect(layout.gridHeight).toBeGreaterThan(250);
  expect(layout.pathBottom).toBe(844);
});

test('mobile export menu and schema panel stay inside the viewport', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/');

  await page.locator('#more').click();
  const menuBox = await page.locator('#export-menu').boundingBox();
  expect(menuBox.x).toBeGreaterThanOrEqual(0);
  expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(320);
  expect(menuBox.y).toBeGreaterThanOrEqual(0);
  expect(menuBox.y + menuBox.height).toBeLessThanOrEqual(568);

  await page.getByRole('button', { name: 'Infer JSON Schema' }).click();
  const schemaBox = await page.locator('#schema-panel').boundingBox();
  expect(schemaBox.x).toBe(0);
  expect(schemaBox.width).toBe(320);
  expect(schemaBox.height).toBeLessThanOrEqual(568);
});

test('mobile diff mode gives both editors usable height', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.locator('#more').click();
  await page.getByRole('button', { name: 'Toggle diff mode' }).click();

  await expect(page.locator('#editor-dual')).toBeVisible();
  const panes = await page.locator('.diff-pane').evaluateAll((elements) =>
    elements.map((element) => element.getBoundingClientRect().height)
  );
  expect(panes).toHaveLength(2);
  expect(Math.min(...panes)).toBeGreaterThan(180);
});

async function findPaymentError(page) {
  await expect(page.locator('#filename')).toHaveText('orders.json');
  await page.locator('#search-input').fill('timeout');
  await page.locator('#container mark').click();
  await expect(page.locator('#json-path-display')).toHaveText('x[2].payment.result');
}

test('site preview and file import match the production build', async ({ page, request }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', {name:'JSON Grid', exact:true})).toBeVisible();
  for (const [selector, attribute, type] of [
    ['link[rel=icon]', 'href', 'image/svg+xml'],
    ['meta[property="og:image"]', 'content', 'image/png'],
  ]) {
    const url = await page.locator(selector).getAttribute(attribute);
    const asset = await request.get(new URL(url, page.url()).pathname);
    expect(asset.ok()).toBe(true);
    expect(asset.headers()['content-type']).toContain(type);
  }
  await page.locator('#file').setInputFiles('docs/orders.json');
  await findPaymentError(page);
});

test('README example opens the orders without replacing the saved document', async ({ page }) => {
  const saved = JSON.stringify({ text: '{"previous":true}', path: [] });
  await page.addInitScript(value => {
    sessionStorage.setItem('json-grid:current', value);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async text => { window.copied = text; } },
    });
  }, saved);
  await page.goto('/#example');
  await findPaymentError(page);
  await page.getByRole('button', { name: 'Copy JSON path' }).click();
  expect(await page.evaluate(() => window.copied)).toBe('x[2].payment.result');
  expect(await page.evaluate(() => sessionStorage.getItem('json-grid:current'))).toBe(saved);
});
