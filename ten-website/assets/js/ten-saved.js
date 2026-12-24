/* TEN saved stories: one list for the whole site, kept on this device (localStorage; the site has no accounts).
   - Bookmark buttons on cards (.ten-save, with data-url and data-title) and the save button on an article's cover
     (#blogSaveBtn) add or remove the story.
   - saved.html (the "Saved" tab) lists them as story cards (#tenSavedList), or says how to save one (#tenSavedEmpty).
   - window.tenSaved lets the player's save button save whatever is playing.
   Each entry: { u: path, t: title, i: image path, k: section, d: time saved }. Older entries were bare paths. */
(function () {
    'use strict';
    var KEY = 'ten:saved';
    var KINDS = { brief: 'Brief', thinking: 'Thinking', deep_dive: 'Deep Dive', playbook: 'Playbook', descisions: 'Decisions',
                  decisions: 'Decisions', room: 'Room', blog: 'Story' };
    var MARK = '<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M5.625 5.625c0-.92.746-1.667 1.667-1.667h5.416c.92 0 1.667.746 1.667 1.667v10.417L10 12.292l-4.375 3.75V5.625Z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    var ARROW = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M13.75 6.75L19.25 12L13.75 17.25M19 12H4.75" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';

    // Paths on this site only (a stored value can never point elsewhere)
    function path(u) {
        try {
            var url = new URL(u, location.href);
            return url.origin === location.origin ? url.pathname : '';
        } catch (e) { return ''; }
    }
    function same(a, b) { return a.replace(/\.html$/, '') === b.replace(/\.html$/, ''); }
    function read() {
        var v;
        try { v = JSON.parse(localStorage.getItem(KEY)); } catch (e) { v = null; }
        if (!Array.isArray(v)) return [];
        return v.map(function (x) {
            if (typeof x === 'string') return { u: '/' + x.replace(/^\/+/, '') };
            return x && typeof x === 'object' && typeof x.u === 'string' ? x : null;
        }).filter(Boolean);
    }
    function write(list) { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) {} }
    function find(list, u) {
        for (var i = 0; i < list.length; i++) if (same(list[i].u, u)) return i;
        return -1;
    }
    function kind(u) { return KINDS[u.replace(/^\/+/, '').split('/')[0]] || 'Story'; }
    function slugTitle(u) {
        var s = decodeURIComponent(u.split('/').pop() || '').replace(/\.html$/, '').replace(/-+/g, ' ').trim();
        return s ? s.charAt(0).toUpperCase() + s.slice(1) : 'Saved story';
    }

    var toastEl = null, timer = null;
    function toast(msg) {
        toastEl = toastEl || document.getElementById('tenToast');
        if (!toastEl) {
            toastEl = document.createElement('div');
            toastEl.className = 'ten-toast';
            toastEl.setAttribute('role', 'status');
            toastEl.setAttribute('aria-live', 'polite');
            document.body.appendChild(toastEl);
        }
        toastEl.textContent = msg;
        toastEl.classList.add('is-on');
        clearTimeout(timer);
        timer = setTimeout(function () { toastEl.classList.remove('is-on'); }, 2200);
    }

    function urlOf(btn) { return btn.id === 'blogSaveBtn' ? location.pathname : path(btn.getAttribute('data-url') || ''); }
    function entry(btn) {
        var u = urlOf(btn), t = '', img = null, label = '';
        if (btn.id === 'blogSaveBtn') {
            var h = document.getElementById('articleHeadline');
            t = h ? h.textContent : document.title;
            img = document.querySelector('.blog-banner-img');
        } else {
            t = btn.getAttribute('data-title') || '';
            var card = btn.closest('.ten-card');
            img = card ? card.querySelector('img') : null;
            var pill = card && card.querySelector('.ten-pill:not(.ten-pill--img)');   // the card's own section label
            label = btn.getAttribute('data-kind') || (pill ? pill.textContent.trim() : '');
        }
        var i = btn.getAttribute('data-img') || (img ? img.getAttribute('src') : '');
        return { u: u, t: t.replace(/\s+/g, ' ').trim(), i: i ? path(i) : '', k: label || kind(u) };
    }

    var hooks = [];
    function paint() {
        var list = read();
        document.querySelectorAll('.ten-save, #blogSaveBtn').forEach(function (b) {
            var u = urlOf(b), on = !!u && find(list, u) !== -1;
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
            if (b.id === 'blogSaveBtn') {
                b.classList.toggle('saved', on);
                b.setAttribute('aria-label', on ? 'Remove from saved' : 'Save article for later');
            }
        });
        hooks.forEach(function (fn) { try { fn(); } catch (e) {} });
    }

    // saved.html
    var listEl = document.getElementById('tenSavedList');
    function esc(s) {
        return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
    }
    function card(x) {
        var u = path(x.u), t = x.t || slugTitle(u), img = x.i ? path(x.i) : '', k = x.k || kind(u);
        if (!u) return '';
        return '<article class="ten-card ten-tcard">' +
            '<div class="ten-tcard-media">' +
                '<a href="' + esc(u) + '" class="ten-tcard-img ten-media ten-cut" tabindex="-1" aria-hidden="true">' +
                    (img ? '<img src="' + esc(img) + '" alt="" loading="lazy" decoding="async">' : '') + '</a>' +
                '<span class="ten-pill ten-pill--img">' + esc(k) + '</span>' +
                '<button type="button" class="ten-save ten-save--img" data-url="' + esc(u) + '" data-title="' + esc(t) + '" data-img="' + esc(img) + '"' +
                    ' aria-pressed="true" aria-label="Remove from saved: ' + esc(t) + '">' + MARK + '</button>' +
                '<div class="ten-notch"><a href="' + esc(u) + '" class="ten-arrow" aria-label="Read: ' + esc(t) + '">' + ARROW + '</a></div>' +
            '</div>' +
            '<h2 class="ten-title ten-tcard-title"><a href="' + esc(u) + '">' + esc(t) + '</a></h2>' +
        '</article>';
    }
    function render() {
        if (!listEl) return;
        var list = read();
        var empty = document.getElementById('tenSavedEmpty');
        var count = document.getElementById('tenSavedCount');
        listEl.innerHTML = list.map(card).join('');
        listEl.hidden = !list.length;
        if (empty) empty.hidden = !!list.length;
        if (count) {
            count.textContent = list.length
                ? (list.length === 1 ? '1 story' : list.length + ' stories') + ' saved on this device.'
                : 'Stories you save are kept on this device.';
        }
    }

    // Adds the story if it is not saved, removes it if it is; true when it is now saved
    function flip(item) {
        var list = read(), at = find(list, item.u);
        if (at === -1) {
            item.d = Date.now();
            list.unshift(item);
        } else {
            list.splice(at, 1);
        }
        write(list);
        return at === -1;
    }

    // For other scripts (the player's save button): has(url), toggle({u, t, i, k}), onChange(fn)
    window.tenSaved = {
        has: function (u) { u = path(u || ''); return !!u && find(read(), u) !== -1; },
        toggle: function (x) {
            var u = path((x && x.u) || '');
            if (!u) return false;
            var on = flip({ u: u, t: String(x.t || '').replace(/\s+/g, ' ').trim(), i: x.i ? path(x.i) : '', k: x.k || kind(u) });
            render();
            paint();
            toast(on ? 'Saved for later' : 'Removed from saved');
            return on;
        },
        onChange: function (fn) { if (typeof fn === 'function') hooks.push(fn); }
    };

    document.addEventListener('click', function (e) {
        var b = e.target.closest('.ten-save, #blogSaveBtn');
        if (!b) return;
        e.preventDefault();
        var item = entry(b);
        if (!item.u) return;
        var at = flip(item) ? -1 : 0, list = read();
        if (listEl && listEl.contains(b)) {
            // On the Saved page, keep focus in the list after a card goes
            var cards = Array.prototype.slice.call(listEl.querySelectorAll('.ten-save'));
            var next = cards[cards.indexOf(b) + 1] || cards[cards.indexOf(b) - 1];
            var nextUrl = next ? next.getAttribute('data-url') : null;
            render();
            var target = nextUrl && listEl.querySelector('.ten-save[data-url="' + nextUrl.replace(/"/g, '\\"') + '"]');
            if (target) target.focus();
            else if (!list.length) { var cta = document.querySelector('.ten-saved-cta'); if (cta) cta.focus(); }
        }
        paint();
        toast(at === -1 ? 'Saved for later' : 'Removed from saved');
    });
    // Another tab saved or removed something; or the page came back from the browser's cache
    window.addEventListener('storage', function (e) { if (e.key === KEY) { paint(); render(); } });
    window.addEventListener('pageshow', function (e) { if (e.persisted) { paint(); render(); } });

    render();
    paint();
})();
