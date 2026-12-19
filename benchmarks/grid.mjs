// Run after npm run build. Each case gets a fresh browser process.
import { chromium } from '@playwright/test';
import { resolve } from 'node:path';

const sizes = process.argv.slice(2).map(Number);
for (const mib of sizes.length ? sizes : [1, 10, 50, 100]) {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const page = await browser.newPage();
    await page.route('http://localhost/**', route => {
      const pathname = new URL(route.request().url()).pathname;
      return route.fulfill({ path: resolve('dist', pathname === '/' ? 'index.html' : pathname.slice(1)) });
    });
    await page.goto('http://localhost/');
    await page.waitForSelector('.cm-content');
    const result = await page.evaluate(async ({size, varied, file}) => {
      const row = JSON.stringify({id:123456, orderStatus:'processing', customer:{name:'Jordan', city:'Toronto'},
        items:[{sku:'JKT-009-NVY-L',unitPrice:240,quantity:1}], payment:{status:'paid',amount:327.7}});
      const rows = Math.floor(size * 1048576 / (row.length + 1));
      const data = new DataTransfer();
      let body = '';
      if (varied) {
        const chunks = [];
        for (let start=0; start < rows-1; start+=5000) {
          const end = Math.min(start + 5000, rows - 1);
          const block = [];
          for (let i=start; i<end; i++) {
            const id = String(100000 + i);
            block.push(row.replace('123456', id).replace('Jordan', id).replace('009', id.slice(-3)));
          }
          chunks.push(block.join(',') + ',');
        }
        body = chunks.join('');
      } else body = (row + ',').repeat(rows - 1);
      const parts = ['{"orders":[', body, row.replace('Jordan','Needle'), ']}'];
      if (file) data.items.add(new File(parts, 'orders.json', {type:'application/json'}));
      else data.setData('text/plain', parts.join(''));
      parts.length = 0;
      body = '';
      const pause = () => new Promise(resolve => requestAnimationFrame(resolve));
      const until = async predicate => {
        const start = performance.now();
        while (!predicate()) {
          if (performance.now() - start > 60000) throw Error('Benchmark timed out');
          await pause();
        }
        await pause();
        return Math.round(performance.now() - start);
      };
      let longest = 0;
      const observer = new PerformanceObserver(list => {
        for (const entry of list.getEntries()) longest = Math.max(longest, entry.duration);
      });
      observer.observe({type:'longtask'});
      await pause();
      const start = performance.now();
      document.body.dispatchEvent(file ?
        new DragEvent('drop',{dataTransfer:data,bubbles:true,cancelable:true}) :
        new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));
      await until(() => document.querySelector('[data-branch="/orders"]'));
      const loadMs = Math.round(performance.now() - start);
      const input = document.querySelector('#search-input');
      async function find(query, expected) {
        input.value = query;
        input.dispatchEvent(new Event('input'));
        return until(() => document.querySelector('mark')?.textContent === expected);
      }
      const lastMs = await find('needle','Needle');
      if (!document.querySelector('[data-json-pointer="/orders/' + (rows-1) + '/customer/name"] mark')) throw Error('Wrong match');
      const commonMs = await find('paid','paid');
      const repeatMs = await find('needle','Needle');
      await pause();
      return {rows,loadMs,lastMs,commonMs,repeatMs,longest, nodes:document.querySelectorAll('*').length};
    }, {size:mib, varied:!!process.env.VARIED, file:!!process.env.DROP});
    console.log(JSON.stringify({mib,...result}));
  } finally { await browser.close(); }
}
