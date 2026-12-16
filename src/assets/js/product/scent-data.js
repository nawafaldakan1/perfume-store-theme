/**
 * Reads what the merchant wrote about a perfume and turns it into values the
 * product page can draw. Pure functions, no DOM: see test/scent-data.test.js.
 * Anything that cannot be read with confidence returns null and is not shown.
 */

const latin = (s) => String(s ?? '')
  .replace(/<[^>]*>/g, ' ')
  .replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x0660)
  .replace(/[۰-۹]/g, (d) => d.charCodeAt(0) - 0x06F0)
  .replace(/[ً-ْ]/g, '') // Arabic vowel marks
  .trim()
  .toLowerCase();

const KINDS = [
  ['longevity', /longevity|lasting|ثبات/],
  ['sillage', /sillage|projection|فوحان/],
  ['season', /season|موسم|مواسم/],
  ['sample', /sample|عين[ةه]/],
  ['top', /\btop\b|\bhead\b|opening|عليا|مقدم[ةه]|افتتاح/],
  ['heart', /heart|middle|قلب|وسط/],
  ['base', /\bbase\b|قاعد[ةه]|[أا]ساس/],
];

export const kindOf = (name) => KINDS.find(([, re]) => re.test(latin(name)))?.[0] || null;

/** "8-10 hours" -> { min: 8, max: 10 } */
export function parseLongevity(value) {
  const n = (latin(value).match(/\d+(?:\.\d+)?/g) || []).map(Number).filter((h) => h > 0 && h <= 72);
  return n.length ? { min: Math.min(...n.slice(0, 2)), max: Math.max(...n.slice(0, 2)) } : null;
}

/** Level 1 (close to the skin) to 4 (fills the room), from a word, "3/5", "70%" or 1-4. */
export function parseSillage(value) {
  const s = latin(value);
  const level = (share) => (share > 0 && share <= 1 ? Math.max(1, Math.round(share * 4)) : null);
  const ratio = s.match(/(\d+(?:\.\d+)?)\s*\/\s*(\d+)/);
  if (ratio) return level(ratio[1] / ratio[2]);
  const percent = s.match(/(\d+(?:\.\d+)?)\s*[%٪]/);
  if (percent) return level(percent[1] / 100);
  if (/^[1-4]$/.test(s)) return Number(s);
  if (/enormous|beast|very strong|قوي(ة)? جدا|عالي(ة)? جدا/.test(s)) return 4;
  if (/moderate|medium|average|متوسط|معتدل/.test(s)) return 2;
  if (/strong|heavy|قوي|عالي/.test(s)) return 3;
  if (/intimate|soft|light|close|خفيف|هادئ|قريب/.test(s)) return 1;
  return null;
}

const SEASONS = [
  ['spring', /spring|ربيع/], ['summer', /summer|صيف/], ['autumn', /autumn|\bfall\b|خريف/], ['winter', /winter|شتا/],
  ['day', /\bday\b|morning|نهار|صباح/], ['night', /night|evening|ليل|مساء/],
];

/** "Winter / Night" -> ['winter', 'night'] */
export function parseSeason(value) {
  const s = latin(value);
  const found = SEASONS.filter(([, re]) => re.test(s)).map(([k]) => k);
  const all = /all seasons|all year|year.round|(كل|جميع) (الفصول|المواسم)|طوال (السنة|العام)/.test(s);
  const out = all ? ['spring', 'summer', 'autumn', 'winter', ...found.filter((k) => k === 'day' || k === 'night')] : found;
  return out.length ? out : null;
}

/** "Bergamot, Lemon" -> ['Bergamot', 'Lemon'] */
export function parseNotes(value) {
  const list = String(value ?? '').replace(/<[^>]*>/g, ' ').split(/[,،;؛|\n+]/)
    .map((n) => n.replace(/\s+/g, ' ').trim()).filter((n) => n && n.length <= 40);
  return list.length ? list.slice(0, 6) : null;
}

const PARSE = { longevity: parseLongevity, sillage: parseSillage, season: parseSeason, top: parseNotes, heart: parseNotes, base: parseNotes };

/** @param {{name: string, value: string}[]} fields first readable field of each kind wins */
export function readProfile(fields) {
  const profile = {};
  (fields || []).forEach(({ name, value }) => {
    const kind = kindOf(name);
    if (!PARSE[kind] || profile[kind]) return;
    const parsed = PARSE[kind](value);
    if (parsed) profile[kind] = parsed;
  });
  return profile;
}

/** Product tags written as "Longevity: 8-10" work too, for stores without custom fields. */
export const fieldsFromTags = (tags) => (tags || [])
  .map((t) => String(t).split(/[:：]/))
  .filter((p) => p.length === 2)
  .map(([name, value]) => ({ name, value }));

export const isFiveMl = (name) => /(^|[^\d.])5\s*(ml|مل|ملل)(?![a-zء-ي])/.test(latin(name));

/**
 * If the product itself is sold in 5ml, return the payload that adds it in one click.
 * Null when another required choice would make one click impossible.
 */
export function sampleFromOptions(options, productId) {
  const list = Array.isArray(options) ? options : [];
  for (const option of list) {
    const detail = (option.details || []).find((d) => isFiveMl(d.name) && !d.is_out);
    if (!detail) continue;
    const blocked = list.some((o) => o !== option && o.required && !o.visibility_condition);
    return blocked ? null : { id: productId, quantity: 1, options: { [option.id]: detail.id } };
  }
  return null;
}
