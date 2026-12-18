    // =========================================================================
    // INFO TIPS (Aiteswar, 18 Dec 2026): explanations sit behind a small "!" next to what they
    // explain, and show while the pointer is on it or it has keyboard focus (a tap shows it on a
    // touch screen). window.tip(text) gives the markup for one.
    // Across the site, a muted description line straight under a heading (and the page's standing
    // notes) is turned into a tip on that heading, so pages show their figures rather than prose.
    // A line that should stay as text carries data-keep-text.
    // =========================================================================
    (function () {
      const attr = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      window.tip = (text, label = 'About this') => (text ? `<button type="button" class="sf-i" data-info="${attr(text)}" aria-label="${attr(label)}: ${attr(text)}"></button>` : '');
      function tipButton(text) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'sf-i';
        b.dataset.info = text;
        b.setAttribute('aria-label', `About this: ${text}`);
        return b;
      }

      // ---- The one pop-up every tip uses ----
      const pop = document.createElement('div');
      pop.id = 'sf-i-pop';
      pop.setAttribute('role', 'tooltip');
      pop.hidden = true;
      document.body.append(pop);
      let current = null;
      function place(b) {
        const r = b.getBoundingClientRect();
        const w = pop.offsetWidth, h = pop.offsetHeight;
        const x = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), window.innerWidth - w - 8);
        let y = r.top - h - 8;
        if (y < 8) y = r.bottom + 8;
        pop.style.left = `${Math.round(x)}px`;
        pop.style.top = `${Math.round(y)}px`;
      }
      function show(b) {
        if (current && current !== b) current.removeAttribute('aria-describedby');
        current = b;
        pop.textContent = b.dataset.info || '';
        pop.hidden = false;
        b.setAttribute('aria-describedby', 'sf-i-pop');
        place(b);
      }
      function hide() {
        if (current) current.removeAttribute('aria-describedby');
        current = null;
        pop.hidden = true;
      }
      const tipOf = el => (el && el.closest ? el.closest('.sf-i') : null);
      document.addEventListener('mouseover', e => {
        const b = tipOf(e.target);
        if (b) { if (b !== current) show(b); } else if (current && document.activeElement !== current) hide();
      });
      document.addEventListener('focusin', e => { const b = tipOf(e.target); if (b) show(b); else if (current) hide(); });
      document.addEventListener('focusout', e => { if (e.target === current) hide(); });
      // A tap or click shows or hides it, and does nothing else (a tip can sit inside a heading that folds)
      document.addEventListener('click', e => {
        const b = tipOf(e.target);
        if (!b) return;
        e.preventDefault();
        e.stopPropagation();
        if (current === b && !pop.hidden && e.detail) hide(); else show(b);
      }, true);
      document.addEventListener('keydown', e => { if (e.key === 'Escape' && current) hide(); }, true);
      window.addEventListener('scroll', () => { if (current) hide(); }, true);
      window.addEventListener('resize', () => { if (current) hide(); });

      // ---- Description lines become tips ----
      const MUTED = /(^|\s)text-slate-500(\s|$)/;
      const NOTE = '.mf-note, .sf-bd-hint, .sf-hint';
      const plain = el => !el.id && !el.hasAttribute('data-keep-text') && !el.querySelector('[id], input, select, textarea, button, a, table');
      const textOf = el => el.textContent.trim().replace(/\s+/g, ' ');
      function addTip(heading, text) {
        if (!heading || !text) return;
        const had = [...heading.querySelectorAll(':scope > .sf-i')].find(b => b.dataset.info === text);
        if (!had) heading.append(tipButton(text));
      }
      function tipify() {
        // A muted line right after a heading, or after the row that holds a heading (with its badges)
        document.querySelectorAll('p').forEach(p => {
          if (!MUTED.test(p.className) || !plain(p)) return;
          const prev = p.previousElementSibling;
          if (!prev) return;
          let heading = /^H[2-4]$/.test(prev.tagName) ? prev : null;
          if (!heading) { const hs = prev.querySelectorAll('h2, h3, h4'); if (hs.length === 1) heading = hs[0]; }
          if (!heading) return;
          addTip(heading, textOf(p));
          p.remove();
        });
        document.querySelectorAll(NOTE).forEach(p => {
          if (!plain(p) || !textOf(p)) return;
          const box = p.closest('.mf-card, .sf-collapsible, .dc-sec, section, .rounded-xl');
          const heading = box && box.querySelector('h2, h3, h4');
          if (!heading || heading.compareDocumentPosition(p) & Node.DOCUMENT_POSITION_PRECEDING) return;
          addTip(heading, textOf(p));
          p.remove();
        });
      }
      let queued = false;
      const run = () => { queued = false; tipify(); };
      new MutationObserver(() => { if (!queued) { queued = true; requestAnimationFrame(run); } }).observe(document.body, { childList: true, subtree: true });
      tipify();
    })();
