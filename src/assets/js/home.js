import "lite-youtube-embed";
import BasePage from "./base-page";
import Lightbox from "fslightbox";
import { initMotion } from "./motion/index";
import { initBundleBuilder } from "./home/bundle-builder";
import { initPriceList } from "./home/price-list";
window.fslightbox = Lightbox;

class Home extends BasePage {
    onReady() {
        this.initFeaturedTabs();
        document.querySelectorAll('[data-mp-prices]').forEach(initPriceList);
        this.initRedesign();
    }

    /**
     * Redesign: motion layer + 3D hero + bundle section.
     * Purely presentational — never touches cart / product logic, which stays in salla-* components.
     * Any failure here is swallowed so the store keeps working without the effects.
     */
    initRedesign() {
        let motion = {};
        try {
            motion = initMotion();
        } catch (e) {
            console.warn('[theme] motion disabled', e);
        }

        document.querySelectorAll('[data-mp-bundles]').forEach(el => {
            try { initBundleBuilder(el, motion); } catch (e) { console.warn('[theme] bundles', e); }
        });

        const scents = document.querySelectorAll('[data-mp-scent]');
        if (scents.length) {
            import(/* webpackChunkName: "scent-hero" */ "./three/scent-hero")
                .then(({ mountScentHero }) => scents.forEach(el => mountScentHero(el, motion)))
                .catch(e => {
                    console.warn('[theme] scent hero disabled', e);
                    scents.forEach(el => { el.classList.add('is-fallback'); el.classList.remove('is-live'); });
                });
        }

        const heroes = document.querySelectorAll('[data-mp-hero]');
        if (heroes.length) {
            // Separate chunk: three.js is only downloaded when a hero exists on the page.
            import(/* webpackChunkName: "bottle-hero" */ "./three/bottle-hero")
                .then(({ mountBottleHero }) => heroes.forEach(el => mountBottleHero(el, motion)))
                .catch(e => {
                    console.warn('[theme] 3D hero disabled', e);
                    heroes.forEach(el => el.classList.add('is-fallback'));
                });
        }
    }

    /**
     * used in views/components/home/featured-products-style*.twig
     */
    initFeaturedTabs() {
        app.all('.tab-trigger', el => {
            el.addEventListener('click', ({ currentTarget: btn }) => {
                let id = btn.dataset.componentId;
                // btn.setAttribute('fill', 'solid');
                app.toggleClassIf(`#${id} .tabs-wrapper>div`, 'is-active opacity-0 translate-y-3', 'inactive', tab => tab.id == btn.dataset.target)
                    .toggleClassIf(`#${id} .tab-trigger`, 'is-active', 'inactive', tabBtn => tabBtn == btn);

                // fadeIn active tabe
                setTimeout(() => app.toggleClassIf(`#${id} .tabs-wrapper>div`, 'opacity-100 translate-y-0', 'opacity-0 translate-y-3', tab => tab.id == btn.dataset.target), 100);
            })
        });
        document.querySelectorAll('.s-block-tabs').forEach(block => block.classList.add('tabs-initialized'));
    }
}

Home.initiateWhenReady(['index']);
