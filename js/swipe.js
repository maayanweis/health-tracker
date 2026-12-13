// Horizontal swipe between the main tabs, plus the slide animation on tab change.
// RTL layout: the tabs run right-to-left, so dragging the finger to the right
// brings in the next tab (the one to the left in the bar) and vice versa.

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

/** Animate a freshly rendered screen in. dir +1 = moved forward (enters from the left). */
export function slideIn(el, dir) {
  el.style.transform = '';
  el.style.opacity = '';
  if (!dir || reduceMotion.matches || !el.animate) return;
  el.animate(
    [{ transform: `translateX(${dir > 0 ? -24 : 24}%)`, opacity: 0 }, { transform: 'none', opacity: 1 }],
    { duration: 230, easing: 'cubic-bezier(.2,.8,.2,1)' },
  );
}

// Places where a sideways drag means something else.
function blocked(target) {
  for (let n = target; n && n !== document.body; n = n.parentElement) {
    if (n.matches?.('input, textarea, select, [data-noswipe], .sheet')) return true;
    if (n.scrollWidth > n.clientWidth + 2) {
      const ox = getComputedStyle(n).overflowX;
      if (ox === 'auto' || ox === 'scroll') return true;
    }
  }
  return false;
}

/**
 * el: the screen container.
 * canSwipe(): is the current screen a swipeable tab?
 * hasNeighbor(dir): is there a tab in that direction?
 * commit(dir): navigate (the next render calls slideIn).
 */
export function initSwipe(el, { canSwipe, hasNeighbor, commit }) {
  let s = null;
  let swallowClick = false;

  const reset = () => { el.style.transform = ''; el.style.opacity = ''; el.style.transition = ''; };

  el.addEventListener('pointerdown', (e) => {
    s = null;
    if (e.pointerType !== 'touch' || !e.isPrimary) return;
    if (!canSwipe() || document.querySelector('.sheet') || blocked(e.target)) return;
    s = { x0: e.clientX, y0: e.clientY, t0: e.timeStamp, id: e.pointerId, lock: null, dx: 0, dir: 0 };
  });

  el.addEventListener('pointermove', (e) => {
    if (!s || e.pointerId !== s.id) return;
    const dx = e.clientX - s.x0;
    const dy = e.clientY - s.y0;
    if (!s.lock) {
      if (Math.abs(dx) < 12 && Math.abs(dy) < 12) return;
      if (Math.abs(dx) < Math.abs(dy) * 1.3) { s = null; return; } // vertical scroll
      s.lock = true;
      try { el.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    }
    s.dir = dx > 0 ? 1 : -1;
    // Rubber band at the ends (no tab further that way).
    s.dx = hasNeighbor(s.dir) ? dx : dx / 4;
    const w = el.clientWidth || innerWidth;
    el.style.transform = `translateX(${s.dx}px)`;
    el.style.opacity = String(1 - Math.min(Math.abs(s.dx) / w, 1) * 0.6);
  });

  const end = (e) => {
    if (!s || e.pointerId !== s.id) return;
    const st = s;
    s = null;
    if (!st.lock) return;
    swallowClick = true;
    setTimeout(() => { swallowClick = false; }, 350);
    const w = el.clientWidth || innerWidth;
    const v = Math.abs(st.dx) / Math.max(1, e.timeStamp - st.t0); // px/ms
    const go = e.type === 'pointerup' && hasNeighbor(st.dir)
      && (Math.abs(st.dx) > w * 0.25 || (Math.abs(st.dx) > 40 && v > 0.35));
    if (reduceMotion.matches) { if (go) commit(st.dir); else reset(); return; }
    el.style.transition = 'transform .16s ease-out, opacity .16s ease-out';
    if (go) {
      el.style.transform = `translateX(${st.dir * w}px)`;
      el.style.opacity = '0';
      setTimeout(() => { el.style.transition = ''; commit(st.dir); }, 150);
    } else {
      el.style.transform = '';
      el.style.opacity = '';
      setTimeout(() => { el.style.transition = ''; }, 170);
    }
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);

  // A drag that ends over a button must not also press it.
  el.addEventListener('click', (e) => {
    if (swallowClick) { e.preventDefault(); e.stopPropagation(); swallowClick = false; }
  }, true);
}
