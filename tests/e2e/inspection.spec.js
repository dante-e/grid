import LZString from 'lz-string';
import { test, expect } from '@playwright/test';

async function paste(page, text) {
  await page.evaluate(value => {
    const data = new DataTransfer();
    data.setData('text/plain', value);
    document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  }, text);
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('[data-json-pointer="/members/0/name"]')).toBeVisible();
});

test('search opens hidden data and restores collapsed branches', async ({ page }) => {
  await page.locator('#collapse').click();
  await expect(page.locator('.disclose')).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('/');
  await page.keyboard.type('blue');
  await expect(page.locator('#container mark')).toHaveCount(3);
  await page.keyboard.press('Enter');
  await expect(page.locator('#search-count')).toHaveText('2 / 3');
  await page.keyboard.press('Escape');
  await expect(page.locator('.disclose')).toHaveAttribute('aria-expanded', 'false');
});

test('paste, inspect, copy, edit and undo replacement', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read','clipboard-write']);
  await page.evaluate(() => navigator.clipboard.writeText('{"catalog":{"price":45}}'));
  await page.locator('#btn-paste').click();
  const price = page.locator('[data-json-pointer="/catalog/price"]');
  await price.click();
  await expect(page.locator('#json-path-display')).toHaveText('x.catalog.price');
  await page.keyboard.press('Control+c');
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('45');
  await price.dblclick();
  await page.keyboard.type('65');
  await page.keyboard.press('Enter');
  await expect(price).toHaveText('65');
  await page.locator('#collapse').click();
  await page.locator('#expand').click();
  await expect(price).toHaveText('65');
  await page.keyboard.press('Control+z');
  await expect(page.locator('#container')).toContainText('Bentley Clayton');
});

test('large arrays search beyond the rendered page and preserve original paths', async ({ page }) => {
  const rows = Array.from({length: 50000}, (_, id) => ({id, info:{price:id===49999?'last-price':12}}));
  await paste(page, JSON.stringify(rows));
  await expect(page.locator('#container tbody tr')).toHaveCount(120);
  await expect(page).not.toHaveURL(/#j=/);
  await page.locator('#search-input').fill('last-price');
  await expect(page.locator('[data-json-pointer="/49999/info/price"]')).toHaveText('last-price');
  await page.locator('#search-clear').click();
  await page.getByRole('button', {name:'Next', exact:true}).click();
  await expect(page.locator('[data-json-pointer="/120/id"]')).toBeVisible();
});

test('mixed records, invalid input and XML replacement', async ({ page }) => {
  await paste(page, '[{"id":1,"details":{"price":4}},{"id":2,"details":{"price":5}}]');
  await page.getByRole('button', {name:'Actions for details'}).first().click();
  await page.locator('.similar').first().click();
  await expect(page.locator('[data-json-pointer$="/price"]')).toHaveCount(2);
  await paste(page, '{broken');
  await expect(page.locator('#manual')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-json-pointer$="/price"]')).toHaveCount(2);
  await paste(page, '<item><name>Apple</name></item>');
  await expect(page.locator('#container')).toContainText('Apple');
  await paste(page, 'null');
  await expect(page.locator('#container')).toHaveText('null');
});


test('source edits apply to the grid, and selection preserves whitespace', async ({page, context}) => {
  await context.grantPermissions(['clipboard-read','clipboard-write']);
  await expect(page.locator('#source')).toHaveAttribute('aria-expanded','true');
  const source = page.locator('#editor-cm .cm-content');
  await source.click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText('{"items":[{"a.b":"  text  "}]}');
  await page.keyboard.press('Control+Enter');
  const value = page.locator('[data-json-pointer="/items/0/a.b"]');
  await value.click();
  await page.keyboard.press('Control+Shift+c');
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('x.items[0]["a.b"]');
  await page.locator('#copy-value').click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('  text  ');
  await page.locator('#collapse').click();
  await page.locator('#expand').click();
  expect(await value.textContent()).toBe('  text  ');
});

test('filters only matching rows and handles repeated keys', async ({page}) => {
  await page.locator('#search-input').fill('blue');
  await page.locator('#filter').click();
  await expect(page.locator('[data-json-pointer$="/name"]')).toHaveCount(3);
  await page.locator('#scope').selectOption('keys');
  await page.locator('#search-input').fill('age');
  await expect(page.locator('#container mark')).toHaveText('age');
  await expect(page.locator('[data-json-pointer$="/age"]')).toHaveCount(6);
});

test('diff changes are temporary and do not replace the source', async ({page}) => {
  await paste(page, '{"price":42}');
  await page.locator('#more').click();
  await page.locator('#btn-diff').click();
  await page.locator('#editor-right .cm-content').click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText('{"price":43}');
  await page.locator('#btn-run-diff').click();
  await expect(page.locator('#diff-legend')).toContainText('1 modified');
  await page.locator('#leave-diff').click();
  await expect(page.locator('[data-json-pointer="/price"]')).toHaveText('42');
});

test('transposing records retains paths and focus actions', async ({page}) => {
  await page.getByRole('button', {name:'Actions for members'}).click();
  await page.locator('.transpose').click();
  const value = page.locator('[data-json-pointer="/members/2/name"]');
  await expect(value).toHaveText('Milagros Becker');
  await value.click({button:'right'});
  await page.locator('[data-action="focus"]').click();
  await expect(page.locator('#focus-breadcrumb')).toContainText('members');
  await expect(value).toBeVisible();
  await expect(page.locator('#container')).not.toContainText('Bentley Clayton');
});


test('order details stay below their record and keep other columns in place', async ({page}) => {
  const order = {
    orderId:'ORD-2026-8841', createdAt:'2026-12-18T14:22:10Z', updatedAt:'2026-12-19T09:15:44Z',
    orderStatus:'processing', customer:{firstName:'Jordan',shippingAddress:{city:'Toronto'}},
    items:[{sku:'JKT-009-NVY-L',name:'Insulated Parka',category:'Outerwear',quantity:1,unitPrice:240,
      discount:20,tags:['winter','waterproof','bestseller'],attributes:{color:'Navy',size:'L',weightGrams:1150}}],
    payment:{method:'credit_card',total:327.7}, fulfillment:{events:[{description:'Item processed at sorting facility'}]},
    notes:'Leave package with concierge.'
  };
  const response = {status:'success',requestId:'req_98f7a2c1-4b3e-41d0-8a12-7c9e0b1a4f55',timestamp:order.createdAt,
    pagination:{currentPage:1,perPage:3,totalItems:142,totalPages:48,hasNextPage:true,nextPageUrl:'https://example.com'},
    store:{storeId:'STR-TOR-04',name:'Northstar Outfitters',region:'CA-ON',currency:'CAD',taxRate:0.13,isOpen:true},
    data:[order,{...order,orderId:'ORD-2026-8842'}]};
  await page.setViewportSize({width:1920,height:965});
  await paste(page,JSON.stringify(response));
  await expect(page.locator('.editor-panel')).toBeHidden();
  const grid=page.locator('#container');
  const overflow=()=>grid.evaluate(el=>el.scrollWidth-el.clientWidth);
  expect(await overflow()).toBe(0);
  await expect(grid.locator('.preview')).toHaveCount(0);
  const payment=page.locator('[data-branch="/data/0/payment"]');
  const x=(await payment.boundingBox()).x;
  await page.locator('[data-branch="/data/0/items"]').click();
  await page.locator('[data-branch="/data/0/items/0/attributes"]').click();
  await expect(page.locator('[data-json-pointer="/data/0/items/0/attributes/color"]')).toHaveText('Navy');
  expect((await payment.boundingBox()).x).toBeCloseTo(x,0);
  expect(await overflow()).toBe(0);
  await page.setViewportSize({width:1366,height:768});
  expect(await overflow()).toBe(0);
  await page.locator('#search-input').fill('Toronto');
  await expect(page.locator('#container mark')).toHaveCount(2);
  await page.locator('#search-clear').click();
  await expect(page.locator('[data-json-pointer="/data/0/items/0/attributes/color"]')).toBeVisible();
});


test('paste into untouched Source replaces the sample and Apply restores full width', async ({page}) => {
  const source = page.locator('#editor-cm .cm-content');
  await source.click();
  await source.evaluate(el => {
    const data = new DataTransfer();
    data.setData('text/plain', '{"orderId":"ORD-2026-8841"}');
    el.dispatchEvent(new ClipboardEvent('paste', {clipboardData:data, bubbles:true, cancelable:true}));
  });
  await expect(source).not.toContainText('squadName');
  await expect(page.locator('#container')).toContainText('squadName');
  await page.locator('#btn-grid').click();
  await expect(page.locator('#editor-panel')).toBeHidden();
  await expect(page.locator('#container')).toContainText('ORD-2026-8841');
});


test('a clean address reloads locally and explicit share works in a new tab',async ({page, context}) => {
  await context.grantPermissions(['clipboard-read','clipboard-write']);
  const text = JSON.stringify({ orders: Array.from({length:75}, (_, id) => ({id, price:54, currency:'CAD'})) });
  await paste(page, text);
  expect(new URL(page.url()).hash).toBe('');
  await page.reload();
  await expect(page.locator('[data-branch="/orders"]')).toBeVisible();
  await page.locator('#more').click();
  await page.locator('#btn-share').click();
  await expect(page.locator('#app-toast')).toContainText('Link copied');
  const url = await page.evaluate(() => navigator.clipboard.readText());
  expect(url).toMatch(/#z=/);
  expect(new URL(page.url()).hash).toBe('');
  const fresh = await context.newPage();
  await fresh.goto(url);
  await fresh.locator('[data-branch="/orders"]').click();
  await expect(fresh.locator('[data-json-pointer="/orders/74/id"]')).toHaveText('74');
  await fresh.close();
});

test('paged worker preserves distant matches, focus and full export', async ({page, context}) => {
  await context.grantPermissions(['clipboard-read','clipboard-write']);
  const rows = Array.from({length:24000},(_,id)=>({ id, product:{price:id, status:id%2?'open':'closed'} }));
  await paste(page, JSON.stringify({rows}));
  await expect(page.locator('[data-branch="/rows"]')).toBeVisible();
  await page.locator('#search-input').fill('closed');
  await expect(page.locator('#container .pager')).toContainText('12,000');
  await page.locator('.pager button').last().click();
  await expect(page.locator('[data-json-pointer="/rows/240/product/status"]')).toHaveText('closed');
  await page.locator('#search-input').fill('23999');
  const value = page.locator('[data-json-pointer="/rows/23999/product/price"]');
  await expect(value).toBeVisible();
  await value.click({button:'right'});
  await page.locator('[data-action="focus"]').click();
  await expect(page.locator('#focus-bar')).toContainText('23999');
  await page.getByRole('button',{name:'root',exact:true}).click();
  await expect(page.locator('#focus-bar')).toBeHidden();
  await page.locator('#more').click();
  await page.locator('[data-export=clipboard]').click();
  await expect(page.locator('#app-toast')).toContainText('Copied');
  expect(await page.evaluate(async()=> JSON.parse(await navigator.clipboard.readText()).rows.at(-1).id)).toBe(23999);
});

test('a newer paste wins over an in-flight worker', async ({page}) => {
  await paste(page, JSON.stringify(Array(100000).fill({id:'previous'})));
  await paste(page, '{"newer":true}');
  await expect(page.locator('[data-json-pointer="/newer"]')).toBeVisible();
  await page.locator('#search-input').fill('newer');
  await expect(page.locator('mark')).toHaveText('newer');
});


test('legacy share links restore data and focus without retaining the payload in the address bar', async ({page}) => {
  const hash = new URLSearchParams({j:LZString.compressToEncodedURIComponent('{"a":{"price":12},"other":true}'),p:'["a"]'});
  await page.goto('/?link=legacy#' + hash);
  await expect(page.locator('#focus-bar')).toContainText('a');
  await expect(page.locator('#container')).toContainText('price');
  expect(new URL(page.url()).hash).toBe('');
  await page.reload();
  await expect(page.locator('#focus-bar')).toContainText('a');
});

test('rapid search while parsing, editing a distant record, and undo', async ({page}) => {
  await page.evaluate(() => {
    const rows = Array.from({length:44000}, (_,id)=>({id, label:'sample-'+id}));
    const data = new DataTransfer();
    data.setData('text/plain',JSON.stringify(rows));
    document.body.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));
    const input = document.querySelector('#search-input');
    input.value = 'sample-43';
    input.dispatchEvent(new Event('input'));
  });
  const input = page.locator('#search-input');
  await expect(page.locator('mark').first()).toBeVisible();
  await input.press('End');
  await input.pressSequentially('999',{delay:45});
  const last = page.locator('[data-json-pointer="/43999/id"]');
  await expect(last).toBeVisible();
  await last.dblclick();
  await page.keyboard.type('90000');
  await page.keyboard.press('Enter');
  await expect(last).toHaveText('90000');
  await page.locator('#search-clear').click();
  await expect(page.locator('[data-json-pointer="/0/id"]')).toHaveText('0');
  await page.locator('#undo').click();
  await expect(page.locator('#container')).toContainText('Bentley Clayton');
});

test('format keeps drafts private until Apply and preserves undo', async ({page}) => {
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: async text => { window.link = text; } }
  }));
  await page.locator('#editor-cm .cm-content').click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText('{"draft":true}');
  await page.click('#btn-format');
  await page.click('#more');
  await page.click('#btn-share');
  await page.waitForFunction(() => window.link);
  const fresh = await page.context().newPage();
  await fresh.goto(await page.evaluate(() => window.link));
  await expect(fresh.locator('[data-json-pointer="/members/0/name"]')).toBeVisible();
  await fresh.close();
  await page.click('#btn-grid');
  await expect(page.locator('[data-json-pointer="/draft"]')).toBeVisible();
  await page.click('#undo');
  await expect(page.locator('[data-json-pointer="/members/0/name"]')).toBeVisible();
});

test('large pages remain usable after cancel and commit', async ({page}) => {
  await paste(page, JSON.stringify(Array.from({length:130}, (_,id) => ({id, pad:'x'.repeat(8200)}))));
  const first = page.locator('[data-json-pointer="/0/id"]');
  await first.dblclick();
  await page.keyboard.press('Escape');
  await page.locator('.pager button').last().click();
  const next = page.locator('[data-json-pointer="/120/id"]');
  await next.dblclick();
  await page.keyboard.type('777');
  await page.keyboard.press('Enter');
  await page.locator('.pager button').first().click();
  await expect(first).toHaveText('0');
  await page.locator('.pager button').last().click();
  await expect(next).toHaveText('777');
});
