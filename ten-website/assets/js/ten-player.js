/* TEN player: reads stories aloud with the browser's own voice and shows what is playing in a small glass bar
   at the bottom of the screen, like a music app's mini player: the story's photo, its headline, the section and
   position, play/pause, next, close, and a thin progress line along the bottom. The bar takes its tint from
   the photo. On phones it sits just above the tab bar.
   One queue plays at a time. A page hands it a queue with window.tenPlayer.play(items, options) and hears back
   which item is playing (onIndex), how far through it is (onProgress), play/pause (onState) and the end (onStop).
   Section pages: the play button on the section photo reads the headlines of the stories on the page.
   Articles: the play button on the cover reads the story itself; it stays hidden where the browser cannot speak. */
(function () {
    'use strict';
    var synth = window.speechSynthesis;
    var api = { supported: !!(synth && typeof window.SpeechSynthesisUtterance !== 'undefined') };
    window.tenPlayer = api;
    if (!api.supported) {
        api.play = api.toggle = api.next = api.stop = function () {};
        api.owner = function () { return null; };
        var dead = document.getElementById('catHeroPlayBtn');
        if (dead) dead.hidden = true;
        return;
    }

    var voices = synth.getVoices();
    if (synth.addEventListener) synth.addEventListener('voiceschanged', function () { voices = synth.getVoices(); });
    function voiceFor(i) {
        var want = i % 2 === 0 ? 'Google UK English Female' : 'Google UK English Male';
        for (var k = 0; k < voices.length; k++) { if (voices[k].name === want) return voices[k]; }
        return null;
    }

    var SVG = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">';
    var ICON_PLAY = '<svg class="i-play" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M8 5.6v12.8c0 .8.9 1.3 1.6.8l9.7-6.4c.6-.4.6-1.2 0-1.6L9.6 4.8C8.9 4.3 8 4.8 8 5.6Z"/></svg>';
    var ICON_PAUSE = '<svg class="i-pause" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="6.5" y="5" width="3.8" height="14" rx="1.2"/><rect x="13.7" y="5" width="3.8" height="14" rx="1.2"/></svg>';
    var ICON_NEXT = SVG + '<path d="M6 6.2v11.6c0 .8.9 1.2 1.5.8l8.2-5.8c.5-.4.5-1.2 0-1.6L7.5 5.4C6.9 5 6 5.4 6 6.2Z"/><rect x="16.6" y="5" width="2.4" height="14" rx="1.2"/></svg>';
    var ICON_CLOSE = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M7 7l10 10M17 7L7 17"/></svg>';

    /* ---- the bar ---- */
    var bar = document.createElement('div');
    bar.className = 'ten-player';
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', 'Now playing');
    bar.hidden = true;
    bar.innerHTML =
        '<span class="ten-player-art"><img alt="" decoding="async"></span>' +
        '<div class="ten-player-text"><a class="ten-player-title" href="#"></a><span class="ten-player-sub"></span></div>' +
        '<button type="button" class="ten-player-btn ten-player-toggle" aria-label="Pause">' + ICON_PLAY + ICON_PAUSE + '</button>' +
        '<button type="button" class="ten-player-btn ten-player-next" aria-label="Next story">' + ICON_NEXT + '</button>' +
        '<button type="button" class="ten-player-btn ten-player-close" aria-label="Stop and close">' + ICON_CLOSE + '</button>' +
        '<span class="ten-player-track" aria-hidden="true"><span class="ten-player-fill"></span></span>' +
        '<span class="ten-sr" aria-live="polite"></span>';
    document.body.appendChild(bar);
    var artImg = bar.querySelector('.ten-player-art img');
    var titleEl = bar.querySelector('.ten-player-title');
    var subEl = bar.querySelector('.ten-player-sub');
    var toggleBtn = bar.querySelector('.ten-player-toggle');
    var fill = bar.querySelector('.ten-player-fill');
    var live = bar.querySelector('.ten-sr');

    // On phones the bar docks onto the top of the tab bar: the same width, its foot on the tab bar's top edge, so the
    // two read as one panel (the tab bar squares its top corners while it is there). Wider screens: it floats.
    var tabs = document.querySelector('.mobile-nav-container');
    function place() {
        var docked = false, lift = 0, width = 0;
        if (tabs) {
            var cs = getComputedStyle(tabs);   // fixed, so offsetParent cannot tell whether it shows
            var r = tabs.getBoundingClientRect();
            if (cs.display !== 'none' && r.height) {
                docked = true;
                lift = (parseFloat(cs.bottom) || 0) + r.height - 1;   // 1px over the tab bar's top border: no seam
                width = r.width;
            }
        }
        bar.classList.toggle('is-docked', docked);
        bar.style.setProperty('--ten-player-lift', docked ? lift + 'px' : '');
        bar.style.setProperty('--ten-player-w', docked ? width + 'px' : '');
    }
    function dock(on) { if (tabs) tabs.classList.toggle('has-player', on && bar.classList.contains('is-docked')); }
    window.addEventListener('resize', function () { if (!bar.hidden) { place(); dock(true); } });

    // The bar's tint: the photo's average colour, deepened so white type always reads on it
    var tintCanvas = document.createElement('canvas');
    tintCanvas.width = tintCanvas.height = 8;
    function tint() {
        try {
            var c = tintCanvas.getContext('2d');
            c.drawImage(artImg, 0, 0, 8, 8);
            var d = c.getImageData(0, 0, 8, 8).data, r = 0, g = 0, b = 0;
            for (var k = 0; k < d.length; k += 4) { r += d[k]; g += d[k + 1]; b += d[k + 2]; }
            r /= 64; g /= 64; b /= 64;
            var max = Math.max(r, g, b, 1), scale = Math.min(1, 70 / max);   // brightest channel at most 70 of 255
            var mix = function (v) { return Math.round(v * scale * 0.85 + 10 * 0.15); };
            bar.style.setProperty('--ten-player-tint', 'rgba(' + mix(r) + ',' + mix(g) + ',' + mix(b) + ',0.78)');
        } catch (err) {
            bar.style.removeProperty('--ten-player-tint');
        }
    }
    artImg.addEventListener('load', tint);

    /* ---- playback ---- */
    var queue = [], opts = {}, at = -1, state = 'idle', run = 0, hideTimer;

    function emitState() {
        var playing = state === 'playing';
        toggleBtn.setAttribute('aria-label', playing ? 'Pause' : 'Play');
        bar.dataset.state = state;
        if (opts.onState) opts.onState(state);
    }

    function show() {
        clearTimeout(hideTimer);
        place();
        bar.hidden = false;
        document.documentElement.classList.add('ten-has-player');
        dock(true);
        window.requestAnimationFrame(function () { window.requestAnimationFrame(function () { bar.classList.add('is-on'); }); });
    }

    function hide() {
        bar.classList.remove('is-on');
        document.documentElement.classList.remove('ten-has-player');
        hideTimer = setTimeout(function () { bar.hidden = true; dock(false); }, 320);
    }

    function progress(p) {
        fill.style.transform = 'scaleX(' + Math.max(0, Math.min(1, p)).toFixed(4) + ')';
        if (opts.onProgress) opts.onProgress(at, p);
    }

    function finish() {
        var done = opts;
        run++;
        synth.cancel();
        state = 'idle';
        at = -1;
        queue = [];
        opts = {};
        bar.dataset.state = 'idle';
        hide();
        if (done.onStop) done.onStop();
    }

    function speak(i) {
        while (i < queue.length && queue[i].skip) i++;
        if (i >= queue.length) { finish(); return; }
        var my = ++run;
        synth.cancel();
        at = i;
        var item = queue[i];
        if (item.img) { if (artImg.getAttribute('src') !== item.img) artImg.src = item.img; artImg.parentNode.hidden = false; }
        else artImg.parentNode.hidden = true;
        titleEl.textContent = item.title || '';
        titleEl.href = item.url || '#';
        var part = item.part || opts.label;
        subEl.textContent = (part ? part + ' \u00b7 ' : '') + (i + 1) + ' of ' + queue.length;
        live.textContent = 'Now playing: ' + (item.part || item.title || '');
        if (opts.onIndex) opts.onIndex(i);
        progress(0.02);
        var text = String(item.text || item.title || '').replace(/\s+/g, ' ').trim();
        // Many voices send no word events, so progress also moves on an estimate (about 15 characters a second)
        // and holds while paused; word events, when they come, move it to the true position.
        var estimate = Math.max(2, text.length / 15), spent = 0, heard = 0;
        var clock = setInterval(function () {
            if (my !== run) { clearInterval(clock); return; }
            if (state !== 'playing') return;
            spent += 0.25;
            progress(Math.max(heard, Math.min(spent / estimate, 0.97)));
        }, 250);
        // Spoken a few sentences at a time: Chrome's voices stop a long utterance part-way through
        var parts = chunks(text), k = 0, from = 0;
        var v = voiceFor(i);
        function say() {
            var piece = parts[k], base = from;
            var u = new SpeechSynthesisUtterance(piece);
            if (v) u.voice = v;
            u.lang = 'en-US';
            u.rate = 1.05;
            u.onboundary = function (ev) {
                if (my === run && text.length) { heard = Math.min((base + ev.charIndex) / text.length, 0.97); progress(Math.max(heard, Math.min(spent / estimate, 0.97))); }
            };
            u.onend = function () {
                if (my !== run) { clearInterval(clock); return; }
                from += piece.length + 1;
                if (++k < parts.length) { say(); return; }
                clearInterval(clock);
                progress(1);
                speak(i + 1);
            };
            u.onerror = function (ev) { clearInterval(clock); if (my === run && ev.error !== 'interrupted' && ev.error !== 'canceled') finish(); };
            synth.speak(u);
        }
        synth.resume();
        say();
        if (state !== 'playing') { state = 'playing'; emitState(); }
    }

    // Text in pieces of whole sentences, about 220 characters at most; a longer sentence breaks at its commas
    function chunks(text) {
        var out = [], cur = '';
        function add(s) {
            if (cur && (cur + ' ' + s).length > 220) { out.push(cur); cur = s; }
            else cur = cur ? cur + ' ' + s : s;
        }
        // breaks only where the stop is followed by a space, so figures such as $29.8 stay whole
        text.replace(/([.!?]+["'\u201d\u2019)]*) /g, '$1\n').split('\n').forEach(function (s) {
            s = s.trim();
            if (!s) return;
            if (s.length <= 260) { add(s); return; }
            s.replace(/([,;:\u2013\u2014])\s+/g, '$1\n').split('\n').forEach(add);
        });
        if (cur) out.push(cur);
        return out.length ? out : [text];
    }

    api.play = function (items, options) {
        if (state !== 'idle') finish();
        queue = items || [];
        opts = options || {};
        if (!queue.length) return;
        state = 'playing';
        emitState();
        show();
        speak(opts.start || 0);
    };
    api.toggle = function () {
        if (state === 'playing') { synth.pause(); state = 'paused'; emitState(); }
        else if (state === 'paused') { synth.resume(); state = 'playing'; emitState(); }
    };
    api.next = function () { if (state !== 'idle') { if (state === 'paused') { state = 'playing'; emitState(); } speak(at + 1); } };
    api.stop = function () { if (state !== 'idle') finish(); };
    api.owner = function () { return state === 'idle' ? null : (opts.owner || null); };

    toggleBtn.addEventListener('click', api.toggle);
    bar.querySelector('.ten-player-next').addEventListener('click', api.next);
    bar.querySelector('.ten-player-close').addEventListener('click', api.stop);
    window.addEventListener('pagehide', function () { synth.cancel(); });

    /* ---- section pages: the play button on the section photo reads the headlines on the page ---- */
    var playBtn = document.getElementById('catHeroPlayBtn');
    if (playBtn) {
        playBtn.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 24 24" class="play-icon pause-icon" aria-hidden="true"><rect x="6" y="4.5" width="4" height="15" rx="1.2"></rect><rect x="14" y="4.5" width="4" height="15" rx="1.2"></rect></svg>');
        var name = (document.getElementById('catTitle') || {}).textContent || '';
        var playLabel = playBtn.getAttribute('aria-label') || 'Play';
        var cards = Array.prototype.slice.call(document.querySelectorAll('.ten-tgrid .ten-tcard'));
        if (!cards.length) playBtn.hidden = true;
        var paintBtn = function (s) {
            playBtn.dataset.state = s;
            playBtn.setAttribute('aria-pressed', s === 'playing' ? 'true' : 'false');
            playBtn.setAttribute('aria-label', s === 'playing' ? 'Pause' : (s === 'paused' ? 'Resume' : playLabel));
        };
        playBtn.addEventListener('click', function () {
            if (api.owner() === playBtn) { api.toggle(); return; }
            api.play(cards.map(function (card) {
                var a = card.querySelector('.ten-title a'), img = card.querySelector('img');
                var t = a ? a.textContent.replace(/\s+/g, ' ').trim() : '';
                return { title: t, text: t + '.', url: a ? a.href : '', img: img ? (img.currentSrc || img.src) : '' };
            }), {
                owner: playBtn,
                label: name,
                onIndex: function (i) { cards.forEach(function (c, k) { c.classList.toggle('is-speaking', k === i); }); },
                onState: paintBtn,
                onStop: function () { cards.forEach(function (c) { c.classList.remove('is-speaking'); }); paintBtn('idle'); }
            });
        });
        paintBtn('idle');
    }

    /* ---- articles: the play button on the cover reads the story, the opening then one part per crosshead ---- */
    var listenBtn = document.getElementById('blogPlayBtn');
    var story = document.getElementById('articleBody');
    if (listenBtn && story) {
        var clean = function (s) { return String(s || '').replace(/\s+/g, ' ').trim(); };
        var sentence = function (s) { s = clean(s); return s && !/[.!?:"'\u201d\u2019)]$/.test(s) ? s + '.' : s; };
        var textOf = function (el) {
            if (/^(UL|OL)$/.test(el.tagName)) return Array.prototype.map.call(el.querySelectorAll('li'), function (li) { return sentence(li.textContent); }).join(' ');
            return sentence(el.textContent);
        };
        var headline = clean((document.getElementById('articleHeadline') || {}).textContent) || document.title;
        var dek = document.querySelector('.blog-dek');
        var cover = document.querySelector('.blog-featured-wrap .blog-banner-img');
        var pieces = [{ part: 'Introduction', text: sentence(headline) + (dek ? ' ' + sentence(dek.textContent) : '') }];
        Array.prototype.forEach.call(story.children, function (el) {
            if (/^H[2-4]$/.test(el.tagName)) { pieces.push({ part: clean(el.textContent), text: sentence(el.textContent) }); return; }
            // the pull quote repeats a line of the text, so it is not read twice
            if (el.matches('blockquote.ten-pull, figure, img, script, style, aside')) return;
            var t = textOf(el);
            if (t) pieces[pieces.length - 1].text += ' ' + t;
        });
        var listenLabel = listenBtn.getAttribute('aria-label') || 'Listen to this article';
        var paintListen = function (s) {
            listenBtn.dataset.state = s;
            listenBtn.setAttribute('aria-pressed', s === 'playing' ? 'true' : 'false');
            listenBtn.setAttribute('aria-label', s === 'playing' ? 'Pause' : (s === 'paused' ? 'Resume' : listenLabel));
        };
        listenBtn.addEventListener('click', function () {
            if (api.owner() === listenBtn) { api.toggle(); return; }
            var img = cover ? (cover.currentSrc || cover.src) : '';
            api.play(pieces.map(function (p) {
                return { title: headline, part: p.part, text: p.text, url: '#articleHeadline', img: img };
            }), { owner: listenBtn, onState: paintListen, onStop: function () { paintListen('idle'); } });
        });
        paintListen('idle');
        listenBtn.hidden = false;
    }
})();
