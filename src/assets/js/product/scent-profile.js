/**
 * Product page: wear profile (longevity, sillage, best season) and the 5ml
 * discovery sample card. Markup and copy live in Twig; this file fills values.
 */
import { readProfile, fieldsFromTags, kindOf, sampleFromOptions } from './scent-data';

const HOURS_SCALE = 12;

async function merchantFields(productId, hasMetadata) {
  if (!hasMetadata) return [];
  try {
    const res = await window.salla.api.metadata.fetchValues('product', productId);
    return (res?.data?.[0]?.sections || []).flatMap((s) => s.fields || []);
  } catch (e) {
    return [];
  }
}

function fillProfile(root, profile) {
  const row = (kind) => root.querySelector(`[data-kind="${kind}"]`);
  const show = (kind, value, text) => {
    const el = row(kind);
    el.hidden = false;
    el.querySelector('[data-value]').textContent = text;
    if (value !== null) el.style.setProperty('--fill', value);
  };

  const { longevity, sillage, season } = profile;
  if (longevity) {
    const { min, max } = longevity;
    const range = min === max ? String(max) : `${min}–${max}`;
    show('longevity', Math.min(1, max / HOURS_SCALE), (max > 10 ? row('longevity').dataset.unitMany : row('longevity').dataset.unit).replace(':n', `⁦${range}⁩`));
  }
  if (sillage) show('sillage', sillage / 4, row('sillage').dataset.levels.split('|')[sillage - 1]);
  if (season) {
    const names = season.map((key) => {
      const cell = row('season').querySelector(`[data-season="${key}"]`);
      cell.classList.add('is-on');
      return cell.textContent.trim();
    });
    show('season', null, names.join(' / '));
  }

  const any = longevity || sillage || season;
  root.hidden = !any;
  root.classList.remove('is-loading');
  if (!any) return;
  // Bars draw once, when they are actually looked at.
  if (!('IntersectionObserver' in window)) { root.classList.add('is-in'); return; }
  const io = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return;
    root.classList.add('is-in');
    io.disconnect();
  }, { threshold: 0.35 });
  io.observe(root);
}

/** Notes over the bottle: choosing a row lights its layer, so the reader sees where each note sits. */
function fillNotes(root, profile) {
  const shown = ['top', 'heart', 'base'].filter((key) => {
    if (!profile[key]) return false;
    const row = root.querySelector(`[data-note="${key}"]`);
    row.hidden = false;
    row.querySelector('[data-names]').textContent = profile[key].join(document.documentElement.lang === 'ar' ? '، ' : ', ');
    return true;
  });
  root.hidden = !shown.length;
  if (!shown.length) return;

  const season = profile.season || [];
  if (season.includes('summer') && !season.includes('winter')) root.classList.add('is-summer');

  let chosen = null;
  const light = (key) => { if (key) root.dataset.active = key; else delete root.dataset.active; };
  const choose = (key) => {
    chosen = chosen === key ? null : key;
    root.querySelectorAll('.mp-notes__row').forEach((b) => b.setAttribute('aria-pressed', String(b.parentNode.dataset.note === chosen)));
    light(chosen);
  };
  shown.forEach((key) => {
    const row = root.querySelector(`[data-note="${key}"]`);
    const layer = root.querySelector(`[data-layer="${key}"]`);
    row.firstElementChild.addEventListener('click', () => choose(key));
    layer.addEventListener('click', () => choose(key));
    [row, layer].forEach((el) => {
      el.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && light(key));
      el.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && light(chosen));
    });
  });
}

async function resolveSample(card, fields) {
  const productId = Number(card.dataset.productId);
  let options = [];
  try {
    options = JSON.parse(document.querySelector('.product-form salla-product-options')?.getAttribute('options') || '[]');
  } catch (e) { /* no readable options */ }

  const own = sampleFromOptions(options, productId);
  if (own) {
    // request() rather than getPrice(): getPrice() would also change the price shown for the main bottle.
    const price = await window.salla.api.product.request(['getPrice', productId], own)
      .then((r) => r?.data?.price).catch(() => null);
    return { payload: own, price };
  }

  const linked = fields.find((f) => kindOf(f.name) === 'sample')?.value || card.dataset.sampleProduct;
  const id = Number(String(linked || '').match(/\d+/)?.[0]);
  if (!id || id === productId) return null;
  const product = (await window.salla.product.api.getDetails(id, ['options']))?.data;
  const unavailable = !product || product.is_out_of_stock || product.is_available === false;
  if (unavailable || (product.options || []).some((o) => o.required)) return null;
  return { payload: { id, quantity: 1 }, price: product.price, image: product.image?.url };
}

function fillSample(card, sample) {
  const button = card.querySelector('button');
  const label = button.querySelector('[data-label]');
  const idle = label.textContent;
  if (Number(sample.price) > 0) card.querySelector('[data-price]').innerHTML = window.salla.money(sample.price);
  if (sample.image) {
    const img = card.querySelector('img');
    img.src = sample.image;
    img.hidden = false;
    card.querySelector('svg').remove();
  }
  card.hidden = false;

  let timer = 0;
  button.addEventListener('click', async () => {
    if (button.getAttribute('aria-disabled') === 'true') return;
    clearTimeout(timer);
    button.setAttribute('aria-disabled', 'true'); // keeps focus, unlike `disabled`
    button.classList.add('is-busy');
    try {
      await window.salla.cart.addItem({ ...sample.payload });
      label.textContent = button.dataset.added;
      timer = setTimeout(() => { label.textContent = idle; }, 2400);
    } catch (e) {
      // Salla already shows the reason (out of stock, limits...).
    } finally {
      button.classList.remove('is-busy');
      button.removeAttribute('aria-disabled');
    }
  });
}

export async function initScentProfile() {
  const root = document.querySelector('[data-mp-profile]');
  const card = document.querySelector('[data-mp-sample]');
  if (!root && !card) return;

  const host = root || card;
  const fields = await merchantFields(Number(host.dataset.productId), host.dataset.metadata === '1');
  if (root) {
    const tags = fieldsFromTags((root.dataset.tags || '').split('|'));
    const profile = readProfile([...fields, ...tags]);
    fillProfile(root, profile);
    const notes = document.querySelector('[data-mp-notes]');
    if (notes) fillNotes(notes, profile);
    // Salla's own table would only repeat these values.
    if (fields.length && fields.every((f) => kindOf(f.name))) {
      document.querySelector('.container--product-details salla-metadata')?.setAttribute('hidden', '');
    }
  }
  if (card) {
    const sample = await resolveSample(card, fields).catch(() => null);
    if (sample) fillSample(card, sample);
  }
}
