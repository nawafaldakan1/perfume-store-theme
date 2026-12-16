/**
 * bundle offers section.
 * Presentational only: slots fill in sequence on scroll-in, and a subtle tilt on pointer devices.
 * Never touches clicks or cart logic (salla-add-product-button handles purchase).
 *
 * @param {HTMLElement} rootEl  section[data-mp-bundles]
 * @param {{gsap?:any, ScrollTrigger?:any, reduced?:boolean}} [motion]
 * @returns {{destroy: Function}}
 */
export function initBundleBuilder(rootEl, motion = {}) {
    const noop = { destroy() {} };
    if (!rootEl) return noop;

    const { gsap, ScrollTrigger } = motion || {};
    const reduced = Boolean(motion && motion.reduced)
        || window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const cards = Array.from(rootEl.querySelectorAll('[data-mp-bundle]'));
    const cleanups = [];

    // ---- Slot fill sequence ----
    const fillAll = () => rootEl.querySelectorAll('[data-mp-slot]').forEach(s => s.classList.add('is-filled'));

    if (!gsap || !ScrollTrigger || reduced) {
        fillAll();
    } else {
        cards.forEach(card => {
            // DOM order + logical (flex) layout = reading order in both RTL and LTR.
            const slots = Array.from(card.querySelectorAll('[data-mp-slot]'));
            if (!slots.length) return;

            gsap.set(slots, { scale: 0.9, transformOrigin: '50% 100%' });

            const tl = gsap.timeline({ paused: true });
            slots.forEach((slot, i) => {
                tl.to(slot, {
                    scale: 1,
                    duration: 0.6,
                    ease: 'power3.out',
                    onStart: () => slot.classList.add('is-filled'),
                }, i * 0.12);
            });

            const st = ScrollTrigger.create({
                trigger: card,
                start: 'top 80%',
                once: true,
                onEnter: () => tl.play(),
            });

            cleanups.push(() => {
                st.kill();
                tl.kill();
                gsap.set(slots, { clearProps: 'transform' });
            });
        });
    }

    // ---- Pointer tilt (mouse/pen with hover only) ----
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    if (finePointer && !reduced) {
        const MAX = 6;
        const dir = document.documentElement.dir === 'rtl' ? -1 : 1;

        cards.forEach(card => {
            let frame = 0;
            let px = 0;
            let py = 0;

            const apply = () => {
                frame = 0;
                const ry = px * 2 * MAX * dir;   // mirrored in RTL
                const rx = -py * 2 * MAX;
                card.style.transform = `perspective(900px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
            };

            const onMove = e => {
                if (e.pointerType === 'touch') return;
                const r = card.getBoundingClientRect();
                if (!r.width || !r.height) return;
                px = Math.min(Math.max((e.clientX - r.left) / r.width - 0.5, -0.5), 0.5);
                py = Math.min(Math.max((e.clientY - r.top) / r.height - 0.5, -0.5), 0.5);
                card.classList.add('is-tilting');
                if (!frame) frame = requestAnimationFrame(apply);
            };

            const onLeave = () => {
                if (frame) cancelAnimationFrame(frame);
                frame = 0;
                card.classList.remove('is-tilting');
                card.style.transform = '';
            };

            card.addEventListener('pointermove', onMove, { passive: true });
            card.addEventListener('pointerleave', onLeave, { passive: true });

            cleanups.push(() => {
                card.removeEventListener('pointermove', onMove);
                card.removeEventListener('pointerleave', onLeave);
                onLeave();
            });
        });
    }

    return {
        destroy() {
            while (cleanups.length) {
                try { cleanups.pop()(); } catch (e) { /* ignore */ }
            }
        },
    };
}

export default initBundleBuilder;
