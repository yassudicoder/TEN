/* TEN header: the bar stays fixed at the top.
   - At the very top it is part of the page; once the page scrolls it turns to frosted glass.
   - Reading down slides it out of the way; any scroll up brings it straight back.
   - Search, the categories list and the side menu work as soon as the page shows (the template only wired
     them up after every image and script had loaded). "/" opens search; Escape closes the categories list,
     search or the menu.
   - Phones and tablets: language and theme live in the menu (see placeTools). */
(function () {
    'use strict';
    var bar = document.querySelector('.navbar.style-1');
    if (!bar) return;

    var searchBtn = bar.querySelector('.search-btn');
    var popup = document.querySelector('.popup-search');
    var popupOverlay = document.querySelector('.popup-search-overlay');
    var toggler = bar.querySelector('.navbar-toggler');
    var side = document.querySelector('.sidebar-left');
    var sideOverlay = document.querySelector('.sidebar-overlay');

    /* ---- show / hide on scroll ---- */
    var last = window.pageYOffset;
    var queued = false;

    function keyboardFocus() {
        try { return !!bar.querySelector(':focus-visible'); } catch (err) { return false; }
    }

    function busy() {
        // never hide while something in the bar is open or a keyboard user is on it
        return keyboardFocus() ||
            !!bar.querySelector('[aria-expanded="true"]') ||
            !!(popup && popup.classList.contains('show'));
    }

    function update() {
        queued = false;
        var y = Math.max(0, window.pageYOffset);
        bar.classList.toggle('is-scrolled', y > 4);
        if (y <= bar.offsetHeight) {
            bar.classList.remove('is-hidden');
            last = y;
            return;
        }
        if (Math.abs(y - last) < 8) return; // ignore small jitters
        bar.classList.toggle('is-hidden', y > last && !busy());
        last = y;
    }

    window.addEventListener('scroll', function () {
        if (!queued) {
            queued = true;
            window.requestAnimationFrame(update);
        }
    }, { passive: true });
    bar.addEventListener('focusin', function () {
        if (keyboardFocus()) bar.classList.remove('is-hidden');
    });
    update();

    /* ---- search ---- */
    function searchOpen() { return !!(popup && popup.classList.contains('show')); }

    function openSearch(e) {
        if (e) e.preventDefault();
        if (!popup || !popupOverlay) return;
        popup.classList.add('show');
        popupOverlay.classList.add('active');
        document.body.style.overflow = 'hidden';
        var input = popup.querySelector('input[type="text"]');
        if (input) setTimeout(function () { input.focus(); }, 60);
    }

    function closeSearch(e) {
        if (e) e.preventDefault();
        if (!popup || !popupOverlay) return;
        popup.classList.remove('show');
        popupOverlay.classList.remove('active');
        document.body.style.overflow = '';
    }

    if (searchBtn) searchBtn.addEventListener('click', openSearch);
    if (popup) {
        var closeBtn = popup.querySelector('.close-popup');
        if (closeBtn) closeBtn.addEventListener('click', closeSearch);
        popup.addEventListener('click', function (e) { if (e.target === popup) closeSearch(); });
    }
    if (popupOverlay) popupOverlay.addEventListener('click', function () { closeSearch(); });

    /* ---- side menu ---- */
    function menuOpen() { return !!(side && side.classList.contains('active')); }

    function openMenu(e) {
        if (e) e.preventDefault();
        if (!side || !sideOverlay) return;
        side.classList.add('active');
        sideOverlay.classList.add('active');
        document.body.style.overflow = 'hidden';
        var first = side.querySelector('.close-sidebar, a[href]');
        if (first) setTimeout(function () { first.focus({ preventScroll: true }); }, 60);
    }

    function closeMenu(e) {
        if (e) e.preventDefault();
        if (!side || !sideOverlay) return;
        side.classList.remove('active');
        sideOverlay.classList.remove('active');
        document.body.style.overflow = '';
    }

    if (toggler) toggler.addEventListener('click', openMenu);
    if (sideOverlay) sideOverlay.addEventListener('click', function () { closeMenu(); });
    if (side) {
        var closeSide = side.querySelector('.close-sidebar');
        if (closeSide) closeSide.addEventListener('click', closeMenu);
    }

    /* ---- language and theme: in the bar on laptops; on phones and tablets the bar keeps only the logo, search
       and the menu, and these two move into the menu's Settings group. The same elements move (their scripts
       stay attached); CSS orders them inside the bar. ---- */
    var util = bar.querySelector('.ten-util');
    var lang = document.getElementById('tenLang');
    var theme = bar.querySelector('.dark-light-switcher');
    var langSlot = side && side.querySelector('[data-slot="lang"]');
    var themeSlot = side && side.querySelector('[data-slot="theme"]');
    var wide = window.matchMedia('(min-width: 992px)');

    function placeTools() {
        if (!util || !langSlot || !themeSlot) return;
        var inBar = wide.matches;
        [[lang, langSlot], [theme, themeSlot]].forEach(function (pair) {
            var el = pair[0], home = inBar ? util : pair[1];
            if (el && el.parentNode !== home) home.appendChild(el);
        });
        document.documentElement.classList.add('ten-tools-placed');
    }
    placeTools();
    if (wide.addEventListener) wide.addEventListener('change', placeTools);
    else if (wide.addListener) wide.addListener(placeTools);

    /* ---- categories: a disclosure list of the six sections ---- */
    var cats = bar.querySelector('.ten-cats');
    var catsBtn = cats && cats.querySelector('.ten-cats-btn');
    var catsMenu = cats && cats.querySelector('.ten-cats-menu');

    function catsOpen() { return !!(catsBtn && catsBtn.getAttribute('aria-expanded') === 'true'); }

    function setCats(open) {
        if (!catsBtn || !catsMenu) return;
        catsBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
        catsMenu.hidden = !open;
    }

    if (catsBtn && catsMenu) {
        catsBtn.addEventListener('click', function (e) {
            e.preventDefault();
            setCats(!catsOpen());
        });
        document.addEventListener('click', function (e) {
            if (catsOpen() && !cats.contains(e.target)) setCats(false);
        });
        cats.addEventListener('focusout', function (e) {
            if (catsOpen() && e.relatedTarget && !cats.contains(e.relatedTarget)) setCats(false);
        });
    }

    /* ---- keyboard ---- */
    // The language list closes itself on Escape (its own script runs first); note whether it was open, so that
    // the same key press does not also close the menu it sits in
    var langWasOpen = false;
    document.addEventListener('keydown', function () {
        langWasOpen = !!(lang && lang.querySelector('[aria-expanded="true"]'));
    }, true);
    document.addEventListener('keydown', function (e) {
        if (e.key === '/' && !searchOpen() && !menuOpen() && !e.ctrlKey && !e.metaKey && !e.altKey) {
            var t = e.target;
            if (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
            setCats(false);
            openSearch(e);
        } else if (e.key === 'Escape') {
            if (catsOpen()) {
                setCats(false);
                catsBtn.focus();
            } else if (searchOpen()) {
                closeSearch();
                if (searchBtn) searchBtn.focus();
            } else if (langWasOpen) {
                // handled by the language script
            } else if (menuOpen()) {
                closeMenu();
                if (toggler) toggler.focus();
            }
        }
    });
})();

/* Section pages: the header photo blurs as the page scrolls past it, like Spotify's artist pages. Sets --p on the
   photo from 0 (at the top) to 1 (most of it scrolled away); ten-brand.css fades in a blurred copy, drifts the photo
   and fades the name with it. */
(function () {
    'use strict';
    var media = document.querySelector('.cat-hero-media');
    if (!media) return;
    var queued = false, last = -1;
    function update() {
        queued = false;
        var r = media.getBoundingClientRect();
        var p = Math.min(1, Math.max(0, -r.top / (r.height * 0.7)));
        p = Math.round(p * 100) / 100;
        if (p !== last) { media.style.setProperty('--p', p); last = p; }
    }
    function ask() { if (!queued) { queued = true; window.requestAnimationFrame(update); } }
    window.addEventListener('scroll', ask, { passive: true });
    window.addEventListener('resize', ask);
    update();
})();
