const test = require('node:test');
const assert = require('node:assert');
const load = import('../src/assets/js/product/scent-data.js');

test('reads Arabic and English profiles', async () => {
  const { readProfile } = await load;
  assert.deepStrictEqual(readProfile([
    { name: 'الثبات', value: '٨ - ١٠ ساعات' }, { name: 'الفوحان', value: 'قوي جداً' }, { name: 'الموسم', value: 'الشتاء / ليل' },
  ]), { longevity: { min: 8, max: 10 }, sillage: 4, season: ['winter', 'night'] });
  assert.deepStrictEqual(readProfile([
    { name: 'Longevity', value: '<p>12 hours</p>' }, { name: 'Sillage', value: '3/5' }, { name: 'Best season', value: 'All seasons, day' },
  ]), { longevity: { min: 12, max: 12 }, sillage: 2, season: ['spring', 'summer', 'autumn', 'winter', 'day'] });
});

test('reads the three note layers', async () => {
  const { readProfile } = await load;
  assert.deepStrictEqual(readProfile([
    { name: 'النفحات العليا', value: 'برغموت، ليمون' }, { name: 'نفحات القلب', value: '<p>ورد</p>' }, { name: 'النفحات الأساسية', value: 'عود ، مسك' },
  ]), { top: ['برغموت', 'ليمون'], heart: ['ورد'], base: ['عود', 'مسك'] });
  assert.deepStrictEqual(readProfile([{ name: 'Top notes', value: 'Mint, Fig' }, { name: 'Base', value: 'Musk' }, { name: 'Stopper', value: 'x' }]),
    { top: ['Mint', 'Fig'], base: ['Musk'] });
});

test('unreadable or unrelated values are dropped, never guessed', async () => {
  const { readProfile } = await load;
  assert.deepStrictEqual(readProfile([
    { name: 'Longevity', value: 'long' }, { name: 'Sillage', value: '7' }, { name: 'Season', value: '-' }, { name: 'Country', value: '8' },
  ]), {});
});

test('tags work as a source', async () => {
  const { readProfile, fieldsFromTags } = await load;
  assert.deepStrictEqual(readProfile(fieldsFromTags(['عود', 'الثبات: 9', ''])), { longevity: { min: 9, max: 9 } });
});

test('5ml is told apart from 15ml, 50ml and 0.5ml', async () => {
  const { isFiveMl } = await load;
  ['5ml', '5 ML', '٥ مل', 'عينة 5مل', 'Sample (5 ml)'].forEach((n) => assert.ok(isFiveMl(n), n));
  ['15ml', '50ml', '٥٠ مل', '0.5ml', '100ml', '5'].forEach((n) => assert.ok(!isFiveMl(n), n));
});

test('sample payload only when one click is enough', async () => {
  const { sampleFromOptions } = await load;
  const size = { id: 7, required: true, details: [{ id: 71, name: '100ml' }, { id: 72, name: '5ml' }] };
  assert.deepStrictEqual(sampleFromOptions([size], 1), { id: 1, quantity: 1, options: { 7: 72 } });
  assert.strictEqual(sampleFromOptions([size, { id: 8, required: true, details: [] }], 1), null);
  assert.strictEqual(sampleFromOptions([{ ...size, details: [{ id: 72, name: '5ml', is_out: true }] }], 1), null);
});
