const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const load = (f) => import('data:text/javascript,' + encodeURIComponent(fs.readFileSync(path.join(__dirname, '../src/assets/js/home', f), 'utf8')));

test('price row: normal, discounted, with options, sold out', async () => {
  const { priceRow } = await load('price-list.js');
  assert.deepStrictEqual(priceRow({ price: 100, status: 'sale' }), { price: 100, was: null, from: false, action: 'add' });
  assert.deepStrictEqual(priceRow({ price: 80, sale_price: 80, regular_price: 100, is_on_sale: true, status: 'sale' }), { price: 80, was: 100, from: false, action: 'add' });
  assert.deepStrictEqual(priceRow({ price: 300, starting_price: 50, status: 'sale', has_options: true }), { price: 50, was: null, from: true, action: 'choose' });
  assert.strictEqual(priceRow({ price: 80, status: 'out' }).action, 'out');
  assert.strictEqual(priceRow({ price: 80, status: 'sale', is_out_of_stock: true }).action, 'out');
});
