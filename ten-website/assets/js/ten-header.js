/* TEN header: the bar stays fixed at the top.
   - At the very top it is part of the page; once the page scrolls it turns to frosted glass.
   - Reading down slides it out of the way; any scroll up brings it straight back.
   - Search, the categories list and the side menu work as soon as the page shows (the template only wired
     them up after every image and script had loaded). "/" opens search; Escape closes the categories list,
     search or the menu. */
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
            } else if (menuOpen()) {
                closeMenu();
                if (toggler) toggler.focus();
            }
        }
    });
})();
