    // =========================================================================
    // SAVE BUTTONS (Aiteswar, 18 Dec 2026): every card with something this person can change has a
    // Save button in its title row. Changes still save on their own a moment after each edit; Save
    // saves now and says so (the [data-sf-save] handler in meeting-features.js).
    // Cards with only search boxes, filters or view settings get none. A card that should never have
    // one carries data-no-save; a field that is not data (a filter, a month picker) carries data-view.
    // =========================================================================
    (function () {
      const FIELDS = 'input:not([type="hidden"]):not([type="search"]):not([type="file"]):not([type="button"]):not([type="submit"]), select, textarea';
      // Search, filter, view and menu controls are not data
      const NOT_DATA = '[data-view], details.sf-menu, details.sf-edit-menu, .sf-menu-pop, [role="search"], .sf-ledger-bar, .sf-chips, .mf-seg, .pp, .sf-dt-tools, .sf-th-filter, .dt-tools, [data-plan-d]';
      const VIEW_ID = /search|filter|month|zoom|density|picker|project$|-sel$/i;
      const isData = el => !el.disabled && !el.readOnly && !el.closest(NOT_DATA) && !VIEW_ID.test(el.id || '') && !el.closest('.hidden, [hidden]');
      const editable = card => [...card.querySelectorAll(FIELDS)].some(isData);
      const BUTTON = '<button type="button" class="sf-btn sf-btn-sm sf-primary sf-save-auto" data-sf-save title="Save your changes now (they also save on their own a moment after each edit)">Save</button>';

      function place(head) {
        const card = head.closest('.sf-collapsible, .dc-sec') || head.parentElement;
        if (!card || card.closest('[data-no-save]')) return;
        const mine = head.querySelector(':scope .sf-save-auto');
        // A card that already has its own Save keeps just that one
        const own = [...card.querySelectorAll('[data-sf-save]')].some(b => b !== mine);
        const want = !own && editable(card);
        if (want && !mine) {
          const slot = head.querySelector(':scope > .dc-sec-meta') || (head.children.length > 1 && /flex/.test(head.lastElementChild.className) ? head.lastElementChild : head);
          slot.insertAdjacentHTML('beforeend', BUTTON);
        } else if (!want && mine) mine.remove();
      }
      function run() {
        document.querySelectorAll('main .step-panel .sf-collapse-head, #design-card-modal .dc-sec-h').forEach(place);
      }
      window.placeSaveButtons = run;

      let queued = false;
      const queue = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; run(); }); };
      new MutationObserver(list => {
        // Our own buttons going in or out are not a reason to look again
        if (list.every(m => [...m.addedNodes, ...m.removedNodes].every(n => n.nodeType === 1 && n.classList.contains('sf-save-auto')))) return;
        queue();
      }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'readonly', 'hidden'] });
      queue();
    })();
