# 3D / motion redesign spec

Base: Salla official theme **Raed** (Twilight, Twig, webpack, Tailwind+SCSS). The live store runs Raed 1.240 + merchant customizations.
Goal: novapharm.com.au-style precision + one WebGL moment, without touching commerce logic.

## Hard rules (all agents)
1. Never modify or wrap the internals of `salla-*` web components (cart, add-product-button, products-list, search, modals, filters, payments, ratings). Only place them in markup and style them from outside.
2. Never block clicks: every canvas/overlay gets `pointer-events: none` unless it is the interactive object itself; CTAs and buy buttons sit above canvases (`z-index`).
3. RTL + LTR: prefer logical properties, BUT the build (postcss-preset-env) compiles them to fixed LTR sides. One-sided ones (`*-inline-start/end`, `text-align: start`) need an explicit `[dir="rtl"]` mirror; omit `text-align: start` (it is the default). Symmetric ones (`margin-inline`, `padding-inline`) are fine. Direction-dependent motion reads `document.documentElement.dir`.
4. All visible text comes from merchant fields (`multilanguage: true`) or `trans('...')` keys. No hard-coded copy in Twig.
5. Performance: Three.js only via dynamic `import()` (separate chunk), only when the section exists AND the device passes the capability check. Pause render loops off-screen (`IntersectionObserver`) and on `visibilitychange`. Cap DPR at 1.75 (1.25 on mobile).
6. Fallback: `prefers-reduced-motion: reduce`, no WebGL, `navigator.connection.saveData`, or `navigator.deviceMemory < 4` → static image/CSS version, fully usable. Lenis disabled on touch devices and reduced motion.
7. New files only, in the paths given to you. Shared files (twilight.json, package.json, webpack.config.js, home.js, app.scss, master.twig, locales) are edited by the lead only — return the snippets you need.
8. Libraries available (lead adds to package.json): `three@^0.170`, `gsap@^3.12` (incl. `gsap/ScrollTrigger`), `lenis@^1.1`.

## Design tokens ("resin & glass")
Perfume is resin, alcohol and glass. The palette is the bottle, not a luxury cliché (no cream+serif, no black+gold).

| Token | Hex | Use |
|---|---|---|
| `--mp-ink` | `#221D26` | text, dark section bg (aubergine-black, from oud smoke) |
| `--mp-mist` | `#EEF0EC` | page/section bg (cool bergamot mist, not cream) |
| `--mp-glass` | `#C9D3D6` | hairlines, grid guides, glass tint |
| `--mp-resin` | `#B07A2E` | accent: liquid, active slot, progress |
| `--mp-musk` | `#B98F8A` | secondary accent, sparingly |
| `--color-primary` | merchant | buttons stay merchant-controlled |

Type: store font (`var(--font-main)`) for everything; display headlines use **Reem Kufi** (Google Fonts, Arabic+Latin, geometric kufic — echoes perfume heritage) at weights 500/600, tight tracking (-0.01em), line-height 1.05. Scale: 14 / 16 / 20 / 28 / 44 / 72 (clamp for hero). No all-caps labels, no eyebrow labels, no "→" in buttons.

Layout: 12-column grid, `max-width: 1320px`, gutters 24px (16px mobile). Precise alignment, generous white space, faint 1px column guides (`--mp-glass` at 35% opacity) visible only in the hero. Content aligned to start (right in AR, left in EN).

Motion principles: ONE orchestrated moment = the hero bottle turning with scroll and the three note layers (top/heart/base) appearing as the liquid level passes them. Bundle section: slots filling 1→3 / 1→5 as it scrolls in (a real sequence). Everything else: quiet. No fade-up on every section. Ease `power3.out`, durations 0.6–1.2s. Hover only where it shows a state (tilt of a bundle card on pointer devices).

## Contracts
- Motion core: `src/assets/js/motion/index.js` → `export function initMotion(): { lenis|null, gsap, ScrollTrigger, reduced:boolean }` and attaches `window.mpMotion`.
- Hero: `src/views/components/home/hero-3d.twig`, `src/assets/js/three/bottle-hero.js` → `export async function mountBottleHero(rootEl, motion)`, `src/assets/styles/04-components/hero-3d.scss`.
- Bundles: `src/views/components/home/bundle-builder.twig`, `src/assets/js/home/bundle-builder.js` → `export function initBundleBuilder(rootEl, motion)`, `src/assets/styles/04-components/bundle-builder.scss`.
- Capability check shared: `src/assets/js/motion/capability.js` → `export function canRun3D(): boolean`, `export const prefersReducedMotion: () => boolean`.


## Scent identity (hero-scent, product page, cart drawer)
Alabaster `#F9F6F0`, charcoal `#2B2826`, gold `#C5A059` (lines and fills only, too light for text), Playfair Display with Amiri for Arabic.

Merchant data for the product page (custom fields on the product, or tags written as "الثبات: 8-10"):
| Field name | Accepted values |
|---|---|
| الثبات / Longevity | hours: `8`, `8-10` |
| الفوحان / Sillage | `1`-`4`, `3/5`, `70%`, or خفيف / متوسط / قوي / قوي جدا |
| الموسم / Season | any of الربيع الصيف الخريف الشتاء النهار الليل, or كل المواسم |
| عينة / Sample | product id of that perfume's 5ml sample |

The 5ml card uses, in order: a 5ml option on the product itself, the custom field above, the theme setting `sample_product_id`. With none of them it stays hidden.
The cart drawer is the theme setting `enable_cart_drawer`; turning it off brings back Raed's add-to-cart toast. Free-shipping progress comes from Salla's `free_shipping_bar` and hides when the store has no such rule.
Previews: `node preview/render-shop.js <twig package>` (home, summer, winter; Arabic and English).

## Night mode
Button in the header (`enable_night_mode`), starts in day mode, the choice is saved on the visitor's device and applied before first paint.
`webpack/night-css.js` derives `public/night.css` from the theme's and Salla components' light colours on every build; `night.scss` holds tokens, logo plate and the button. New sections: use the `--mp-*` tokens, or literal neutral colours, and they get a night version by themselves. Canvas scenes listen to the `mp:night` event.

## Store sections
- `home.price-list` (anchor `#prices`): names, prices, discounts and stock from Salla by category or chosen products.
- `home.two-perfumes`: summer and winter perfume, each linking to its product page.
- Side menu (`enable_side_menu`, on every device): store sections from Salla's menu, price list, questions (`menu_faq`), contact and social accounts from the store settings. Turning it off brings back Raed's menu.
- Back button on inner pages: previous page of this store, otherwise home.
- `enable_whatsapp_button`: floating button on every page. `bottle_label`: the word on every drawn bottle.
- Product page notes: custom fields `النفحات العليا`, `نفحات القلب`, `النفحات الأساسية` (or Top / Heart / Base notes), separated by commas.
