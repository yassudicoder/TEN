/* TEN player: reads stories aloud with the browser's own voice and shows what is playing in a small glass bar
   at the bottom of the screen, like a music app's mini player: the story's photo, its headline, the section and
   position, play/pause, next, close, and a thin progress line along the bottom. The bar takes its tint from
   the photo. On phones it sits just above the tab bar.
   One queue plays at a time. A page hands it a queue with window.tenPlayer.play(items, options) and hears back
   which item is playing (onIndex), how far through it is (onProgress), play/pause (onState) and the end (onStop).
   Banners (section photo, article cover) carry the play button, a button that steps through what to read
   (.ten-read: just the headline, the brief, or the full story, fetched from its page) and the voice menu (.ten-voice).
   The bar has a small round read button in place of a close button (one click a step; its four lines light gold
   as more is read); the bar goes when the queue ends or is pulled down. Section pages read
   every story on the page; articles read themselves. The bar's save button keeps what is playing in Saved.
   A story with an approved recording (assets/data/audio.json, published by the TEN Audio Studio) plays that
   recording when the full story is asked for; every other reading uses the browser's voice.
   A speed button on each banner and in the bar steps through 1x, 1.25x, 1.5x and 2x for both.
   Nothing shows where the browser cannot speak. */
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
    if (synth.addEventListener) synth.addEventListener('voiceschanged', function () { voices = synth.getVoices(); paintVoices(); });

    /* ---- the narrator's voice: "Automatic" (stories alternate a female and a male voice where the browser has
       them), or one voice the reader picks from the banner's face button, kept on this device for every page ---- */
    var VKEY = 'ten:voice';
    var chosen = '';
    try { chosen = localStorage.getItem(VKEY) || ''; } catch (e) {}
    var NOVELTY = /^(Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Good News|Jester|Organ|Superstar|Trinoids|Whisper|Wobble|Zarvox)\b/i;
    var REGION = { GB: 'UK', US: 'US', IN: 'India', AU: 'Australia', IE: 'Ireland', ZA: 'South Africa', CA: 'Canada', NZ: 'New Zealand', SG: 'Singapore' };
    function picked() {
        if (!chosen) return null;
        for (var k = 0; k < voices.length; k++) { if (voices[k].name === chosen) return voices[k]; }
        return null;
    }
    function voiceFor(i) {
        var mine = picked();
        if (mine) return mine;
        var want = i % 2 === 0 ? 'Google UK English Female' : 'Google UK English Male';
        for (var k = 0; k < voices.length; k++) { if (voices[k].name === want) return voices[k]; }
        return null;
    }
    // A voice's name as people read it: "Zira (US)", "UK English Female", "Daniel (UK)"
    function voiceName(v, n) {
        var s = v.name.replace(/^(Microsoft|Google|Apple)\s+/i, '').replace(/\s*\((Natural|Enhanced|Premium)\)/ig, '')
            .replace(/\s+Online\b/i, '').replace(/\s*[-\u2013]\s*English\b.*$/i, '').trim();
        if (!s || /^(english|en[-_])|x-|_/i.test(s)) s = 'Voice ' + n;
        var r = REGION[(v.lang.split(/[-_]/)[1] || '').toUpperCase()];
        return r && s.indexOf(r) === -1 ? s + ' (' + r + ')' : s;
    }
    function english() {
        var seen = {}, out = [];
        voices.forEach(function (v) {
            if (!/^en([-_]|$)/i.test(v.lang) || NOVELTY.test(v.name)) return;
            var name = voiceName(v, out.length + 1);
            if (seen[name]) return;
            seen[name] = 1;
            out.push({ v: v, name: name });
        });
        return out;
    }

    /* ---- the speed: 1x, 1.25x, 1.5x or 2x, kept on this device for every page ---- */
    var SKEY = 'ten:speed', SPEEDS = [1, 1.25, 1.5, 2], speed = 1;
    try { speed = parseFloat(localStorage.getItem(SKEY)) || 1; } catch (e) {}
    if (SPEEDS.indexOf(speed) < 0) speed = 1;

    var SVG = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">';
    var ICON_PLAY = '<svg class="i-play" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M8 5.6v12.8c0 .8.9 1.3 1.6.8l9.7-6.4c.6-.4.6-1.2 0-1.6L9.6 4.8C8.9 4.3 8 4.8 8 5.6Z"/></svg>';
    var ICON_PAUSE = '<svg class="i-pause" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="6.5" y="5" width="3.8" height="14" rx="1.2"/><rect x="13.7" y="5" width="3.8" height="14" rx="1.2"/></svg>';
    var ICON_NEXT = SVG + '<path d="M6 6.2v11.6c0 .8.9 1.2 1.5.8l8.2-5.8c.5-.4.5-1.2 0-1.6L7.5 5.4C6.9 5 6 5.4 6 6.2Z"/><rect x="16.6" y="5" width="2.4" height="14" rx="1.2"/></svg>';
    var ICON_SAVE = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6.75 6.5c0-1.1.9-2 2-2h6.5c1.1 0 2 .9 2 2v13L12 15l-5.25 4.5v-13Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>';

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
        '<button type="button" class="ten-player-btn ten-player-save" aria-label="Save story" aria-pressed="false" hidden>' + ICON_SAVE + '</button>' +
        '<button type="button" class="ten-player-speed ten-speed-btn" title="Change speed"><span class="ten-speed-name"></span></button>' +
        '<button type="button" class="ten-player-read" title="Change what is read"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke-width="2" stroke-linecap="round"><path d="M4 6.5h16"/><path d="M4 11h16"/><path d="M4 15.5h10"/><path d="M4 20h6"/></svg></button>' +
        '<span class="ten-player-track" aria-hidden="true"><span class="ten-player-fill"></span></span>' +
        '<span class="ten-sr" aria-live="polite"></span>';
    document.body.appendChild(bar);
    var artImg = bar.querySelector('.ten-player-art img');
    var titleEl = bar.querySelector('.ten-player-title');
    var subEl = bar.querySelector('.ten-player-sub');
    var toggleBtn = bar.querySelector('.ten-player-toggle');
    var fill = bar.querySelector('.ten-player-fill');
    var live = bar.querySelector('.ten-sr');
    var saveBtn = bar.querySelector('.ten-player-save');

    // Save what is playing to the Saved list (assets/js/ten-saved.js); the button fills gold once it is saved
    var hooked = false;
    function saveData() {
        var item = queue[at];
        if (!item) return null;
        var u = item.saveUrl || item.url || '';
        if (!u || u === '#') return null;
        return { u: u, t: item.title || '', i: item.img || '', k: item.kind || opts.label || '' };
    }
    function paintSave() {
        var saved = window.tenSaved, d = saveData();
        if (saved && !hooked) { saved.onChange(paintSave); hooked = true; }
        saveBtn.hidden = !(saved && d);
        if (saveBtn.hidden) return;
        var on = saved.has(d.u);
        saveBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
        saveBtn.setAttribute('aria-label', on ? 'Remove from saved' : 'Save story');
    }
    saveBtn.addEventListener('click', function () {
        var d = saveData();
        if (d && window.tenSaved) window.tenSaved.toggle(d);
        paintSave();
    });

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
    // retime: says the current sentence again at the new speed (set by speak); retimeLater: do that on resume
    var retime = null, retimeLater = false;

    /* ---- recorded narration. audio.json maps a page (brief/....html) to its story and the story to its
       approved recording; it is read once per page load and kept fresh by the server's no-cache header. ---- */
    var here = document.currentScript && document.currentScript.src;
    var ROOT = here ? here.replace(/assets\/js\/ten-player\.js(?:[?#].*)?$/, '') : '';
    var recordings = null, tape = null;
    if (ROOT && window.fetch) {
        fetch(ROOT + 'assets/data/audio.json', { credentials: 'same-origin', cache: 'no-cache' })
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(function (m) { if (m && m.pages && m.stories) recordings = m; }, function () {});
    }
    function recordingFor(url) {
        if (!recordings || !url) return null;
        try {
            var page = new URL(url, location.href), root = new URL(ROOT);
            if (page.origin !== root.origin || page.pathname.indexOf(root.pathname) !== 0) return null;
            var story = recordings.stories[recordings.pages[decodeURIComponent(page.pathname.slice(root.pathname.length))]];
            var takes = story && story.audio, take = takes && (takes.en || takes[Object.keys(takes)[0]]);
            return take && take.src ? { src: ROOT + take.src } : null;
        } catch (e) { return null; }
    }
    function stopTape() {
        if (!tape) return;
        tape.ontimeupdate = tape.onended = tape.onerror = null;
        tape.pause();
    }
    // Plays item i's recording in the bar. If the file cannot play, the story is read by the browser's voice instead.
    function playTape(i, my) {
        var item = queue[i];
        if (!tape) { tape = new Audio(); tape.preload = 'none'; }
        tape.src = item.audio.src;
        tape.defaultPlaybackRate = tape.playbackRate = speed;
        tape.ontimeupdate = function () { if (my === run && tape.duration) progress(tape.currentTime / tape.duration); };
        tape.onended = function () { if (my === run) { progress(1); speak(i + 1); } };
        tape.onerror = function () {
            if (my !== run) return;
            var alt = item.fallback ? item.fallback() : [];
            queue.splice.apply(queue, [i, 1].concat(alt));
            speak(alt.length ? i : i + 1);
        };
        var started = tape.play();
        // a browser that wants a tap first leaves it paused; the play button then starts it
        if (started && started.catch) started.catch(function (e) { if (my === run && e && e.name === 'NotAllowedError') { state = 'paused'; emitState(); } });
        if (state !== 'playing') { state = 'playing'; emitState(); }
        lockScreen(item);
    }
    // The phone's lock screen and the keyboard's media keys show the recording and control it
    function lockScreen(item) {
        var ms = navigator.mediaSession;
        if (!ms || typeof window.MediaMetadata !== 'function') return;
        try {
            ms.metadata = new MediaMetadata({ title: item.title || '', artist: 'The Executive Narrative', album: item.kind || opts.label || '', artwork: item.img ? [{ src: item.img }] : [] });
            ms.setActionHandler('play', function () { if (state === 'paused') api.toggle(); });
            ms.setActionHandler('pause', function () { if (state === 'playing') api.toggle(); });
            ms.setActionHandler('nexttrack', function () { api.next(); });
        } catch (e) {}
    }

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
        stopTape();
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
        stopTape();
        retimeLater = false;
        at = i;
        var item = queue[i];
        if (item.img) { if (artImg.getAttribute('src') !== item.img) artImg.src = item.img; artImg.parentNode.hidden = false; }
        else artImg.parentNode.hidden = true;
        titleEl.textContent = item.title || '';
        titleEl.href = item.url || '#';
        var part = item.part || opts.label;
        subEl.textContent = (part ? part + ' \u00b7 ' : '') + (i + 1) + ' of ' + queue.length;
        live.textContent = 'Now playing: ' + (item.part || item.title || '');
        paintSave();
        if (opts.onIndex) opts.onIndex(i);
        progress(0.02);
        if (item.audio) { playTape(i, my); return; }
        // A full story is fetched from its page when its turn comes (the next one is fetched while this one plays)
        if (item.text == null && typeof item.load === 'function') {
            if (state !== 'playing') { state = 'playing'; emitState(); }
            item.load().then(function (t) { item.text = t; }, function () {}).then(function () {
                if (item.text == null) item.text = item.title ? item.title + '.' : '';
                if (my !== run) return;
                var wasPaused = state === 'paused';
                speak(i);
                if (wasPaused) api.toggle();
            });
            return;
        }
        var next = queue[i + 1];
        if (next && next.text == null && typeof next.load === 'function') next.load().then(function (t) { if (next.text == null) next.text = t; }, function () {});
        var text = String(item.text || item.title || '').replace(/\s+/g, ' ').trim();
        // Many voices send no word events, so progress also moves on an estimate (about 15 characters a second)
        // and holds while paused; word events, when they come, move it to the true position.
        var estimate = Math.max(2, text.length / 15), spent = 0, heard = 0;
        var clock = setInterval(function () {
            if (my !== run) { clearInterval(clock); return; }
            if (state !== 'playing') return;
            spent += 0.25 * speed;
            progress(Math.max(heard, Math.min(spent / estimate, 0.97)));
        }, 250);
        // Spoken a few sentences at a time: Chrome's voices stop a long utterance part-way through
        var parts = chunks(text), k = 0, from = 0, cur = null;
        var v = voiceFor(i);
        function say() {
            var piece = parts[k], base = from;
            var u = cur = new SpeechSynthesisUtterance(piece);
            if (v) u.voice = v;
            u.lang = v ? v.lang : 'en-US';
            // Chrome's online voices go quiet above 2
            u.rate = Math.min(2, 1.05 * speed);
            u.onboundary = function (ev) {
                if (u !== cur) return;
                if (my === run && text.length) { heard = Math.min((base + ev.charIndex) / text.length, 0.97); progress(Math.max(heard, Math.min(spent / estimate, 0.97))); }
            };
            u.onend = function () {
                if (u !== cur) return;
                if (my !== run) { clearInterval(clock); return; }
                from += piece.length + 1;
                if (++k < parts.length) { say(); return; }
                clearInterval(clock);
                progress(1);
                speak(i + 1);
            };
            u.onerror = function (ev) { if (u !== cur) return; clearInterval(clock); if (my === run && ev.error !== 'interrupted' && ev.error !== 'canceled') finish(); };
            synth.speak(u);
        }
        // A new speed: the sentence being said starts again at it (the cut one's end and error are ignored)
        retime = function () {
            if (my !== run) return;
            cur = null;
            synth.cancel();
            synth.resume();
            say();
        };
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
        var onTape = !!(tape && queue[at] && queue[at].audio);
        if (state === 'playing') { if (onTape) tape.pause(); else synth.pause(); state = 'paused'; emitState(); }
        else if (state === 'paused') {
            if (onTape) tape.play();
            else if (retimeLater && retime) { retimeLater = false; retime(); }
            else synth.resume();
            state = 'playing'; emitState();
        }
    };
    api.next = function () { if (state !== 'idle') { if (state === 'paused') { state = 'playing'; emitState(); } speak(at + 1); } };
    api.stop = function () { if (state !== 'idle') finish(); };
    api.owner = function () { return state === 'idle' ? null : (opts.owner || null); };

    toggleBtn.addEventListener('click', api.toggle);
    bar.querySelector('.ten-player-next').addEventListener('click', api.next);
    bar.querySelector('.ten-player-read').addEventListener('click', function () { cycleRead(); });
    bar.querySelector('.ten-player-speed').addEventListener('click', function () { cycleSpeed(); });
    // No close button: the bar goes when the last story ends, or when it is pulled down (or Escape is pressed in it)
    var pull = null;
    bar.addEventListener('pointerdown', function (e) {
        if (e.button > 0 || e.target.closest('button')) return;
        pull = { y: e.clientY, id: e.pointerId };
        bar.classList.add('is-pulling');
        try { bar.setPointerCapture(e.pointerId); } catch (err) {}
    });
    bar.addEventListener('pointermove', function (e) {
        if (!pull || e.pointerId !== pull.id) return;
        bar.style.transform = 'translate(-50%, ' + Math.max(0, e.clientY - pull.y) + 'px)';
    });
    function letGo(e) {
        if (!pull || e.pointerId !== pull.id) return;
        var dy = e.clientY - pull.y;
        pull = null;
        bar.classList.remove('is-pulling');
        bar.style.transform = '';
        // a drag that began on the headline does not also open the story
        if (Math.abs(dy) > 8) {
            bar.addEventListener('click', swallow, true);
            setTimeout(function () { bar.removeEventListener('click', swallow, true); }, 0);
        }
        if (e.type === 'pointerup' && dy > 36) api.stop();
    }
    function swallow(e) { e.preventDefault(); e.stopPropagation(); }
    bar.addEventListener('pointerup', letGo);
    bar.addEventListener('pointercancel', letGo);
    bar.addEventListener('keydown', function (e) { if (e.key === 'Escape') api.stop(); });
    window.addEventListener('pagehide', function () { synth.cancel(); stopTape(); });

    /* ---- what the play button reads: just the headline, the brief (headline and standfirst) or the full story.
       The reader picks it on the banner (.ten-read); the choice is kept on this device for every page. ---- */
    var RKEY = 'ten:read', MODES = ['headline', 'brief', 'full'], kept = '', readFallback = 'brief';
    var NAMES = { headline: 'Headline', brief: 'Brief', full: 'Full' };
    function readMode(fallback) {
        var m = kept;
        try { m = localStorage.getItem(RKEY) || m; } catch (e) {}
        return MODES.indexOf(m) > -1 ? m : (fallback || readFallback);
    }
    // Every read button shows the setting: its name and three dots, the one that is on long and gold
    function paintRead(fresh) {
        var m = readMode();
        Array.prototype.forEach.call(document.querySelectorAll('.ten-read, .ten-player-read'), function (btn) {
            var names = btn.classList.contains('ten-player-read') ? [NAMES.headline, NAMES.brief, NAMES.full]
                : (btn.getAttribute('data-names') || 'Headlines|Brief|Full stories').split('|');
            var shown = btn.querySelector('.ten-pick-mode');
            var name = names[MODES.indexOf(m)] || '';
            btn.setAttribute('data-mode', m);
            if (btn.classList.contains('ten-player-read')) { btn.setAttribute('aria-label', 'Read: ' + name + '. Change what is read'); btn.title = 'Read: ' + name; }
            if (shown) {
                shown.textContent = name;
                if (fresh) { shown.classList.remove('is-new'); void shown.offsetWidth; shown.classList.add('is-new'); }
            }
        });
    }
    // A new setting is heard at once: what is playing starts its story again, read the new way
    function setRead(m) {
        kept = m;
        try { localStorage.setItem(RKEY, m); } catch (e) {}
        paintRead(true);
        announce('Read: ' + NAMES[m]);
        if (state === 'idle') return;
        if (opts.onMode) { opts.onMode(m); return; }
        var stories = queue.filter(function (it) { return it.story; });
        if (stories.length) { stories.forEach(function (it) { storyText(it, m); }); speak(Math.max(0, at)); }
    }
    function cycleRead() { setRead(MODES[(MODES.indexOf(readMode()) + 1) % MODES.length]); }
    function wireRead(fallback) {
        readFallback = fallback;
        Array.prototype.forEach.call(document.querySelectorAll('.ten-read, .ten-speed'), function (btn) {
            btn.addEventListener('click', btn.classList.contains('ten-speed') ? cycleSpeed : cycleRead);
            btn.hidden = false;
        });
        paintRead(false);
    }
    // A story in a queue (a card on the home page or a section page): its headline, its brief (headline and
    // standfirst, the card's data-say) or the whole story, fetched from its page when its turn comes
    function storyText(item, mode, voiceOnly) {
        item.text = null;
        item.load = null;
        item.audio = null;
        var rec = mode === 'full' && !voiceOnly ? recordingFor(item.url) : null;
        if (mode === 'headline') item.text = sentence(item.title);
        else if (mode === 'brief') item.text = item.say || sentence(item.title);
        else if (rec) {
            item.audio = rec;
            item.fallback = function () { return [storyText(item, 'full', true)]; };
        } else {
            var asked = null;
            item.load = function () {
                asked = asked || fetch(item.url, { credentials: 'same-origin' }).then(function (r) {
                    if (!r.ok) throw new Error(String(r.status));
                    return r.text();
                }).then(function (html) {
                    var parts = storyParts(new DOMParser().parseFromString(html, 'text/html')).parts;
                    return parts.map(function (p) { return p.text; }).join(' ');
                });
                return asked;
            };
        }
        return item;
    }
    api.story = function (o) {
        var item = { story: true, title: clean(o.title), say: o.say || '', url: o.url || '', img: o.img || '', kind: o.kind || '' };
        return storyText(item, readMode());
    };
    api.readMode = function () { return readMode(); };

    // Said once by a screen reader when the reading changes
    var said = document.createElement('div');
    said.className = 'ten-sr';
    said.setAttribute('aria-live', 'polite');
    document.body.appendChild(said);
    function announce(s) { said.textContent = ''; setTimeout(function () { said.textContent = s; }, 60); }
    paintRead(false);

    /* ---- the voice menu: the face button on a banner opens a short themed list, Automatic and the device's
       English voices; it closes on a choice, Escape, a tap elsewhere or a scroll ---- */
    var faces = Array.prototype.slice.call(document.querySelectorAll('.ten-voice'));
    var ICON_CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
    var menu = null, menuFor = null;
    function paintVoices() {
        if (!faces) return;
        var list = english(), mine = picked(), label = 'Voice: Automatic';
        list.forEach(function (x) { if (mine && x.v.name === mine.name) label = 'Voice: ' + x.name; });
        faces.forEach(function (b) {
            b.hidden = list.length < 2;
            b.setAttribute('aria-label', label);
            b.title = label;
        });
    }
    function closeMenu(back) {
        if (!menu) return;
        var btn = menuFor;
        menu.parentNode.removeChild(menu);
        menu = menuFor = null;
        btn.setAttribute('aria-expanded', 'false');
        document.removeEventListener('pointerdown', outside, true);
        window.removeEventListener('scroll', drop, true);
        window.removeEventListener('resize', drop);
        if (back) btn.focus();
    }
    function outside(e) { if (menu && !menu.contains(e.target) && !menuFor.contains(e.target)) closeMenu(false); }
    function drop() { closeMenu(false); }
    function choose(name) {
        chosen = name;
        try { if (chosen) localStorage.setItem(VKEY, chosen); else localStorage.removeItem(VKEY); } catch (e) {}
        paintVoices();
        closeMenu(true);
        // heard at once: what is playing starts again in the new voice
        if (state === 'playing') speak(at);
    }
    function openMenu(btn) {
        var list = english(), mine = picked();
        menu = document.createElement('div');
        menu.className = 'ten-voice-menu';
        menu.setAttribute('role', 'menu');
        menu.setAttribute('aria-label', 'Voice');
        var head = document.createElement('p');
        head.className = 'ten-voice-head';
        head.setAttribute('aria-hidden', 'true');
        head.textContent = 'Voice';
        menu.appendChild(head);
        [{ v: null, name: 'Automatic' }].concat(list).forEach(function (x) {
            var on = x.v ? !!(mine && mine.name === x.v.name) : !mine;
            var opt = document.createElement('button');
            opt.type = 'button';
            opt.className = 'ten-voice-opt';
            opt.setAttribute('role', 'menuitemradio');
            opt.setAttribute('aria-checked', on ? 'true' : 'false');
            opt.tabIndex = -1;
            opt.innerHTML = '<span></span>' + ICON_CHECK;
            opt.firstChild.textContent = x.name;
            opt.addEventListener('click', function () { choose(x.v ? x.v.name : ''); });
            menu.appendChild(opt);
        });
        document.body.appendChild(menu);
        menuFor = btn;
        btn.setAttribute('aria-expanded', 'true');
        // below the button, or above it when there is more room there; kept inside the screen
        var r = btn.getBoundingClientRect(), w = menu.offsetWidth, vw = document.documentElement.clientWidth, vh = window.innerHeight;
        var below = vh - r.bottom - 12, above = r.top - 12, up = below < 220 && above > below;
        menu.style.maxHeight = Math.max(160, Math.min(440, up ? above : below) - 8) + 'px';
        menu.style.left = Math.max(12, Math.min(r.left, vw - w - 12)) + 'px';
        if (up) { menu.style.bottom = (vh - r.top + 8) + 'px'; menu.classList.add('is-up'); } else menu.style.top = (r.bottom + 8) + 'px';
        var opts = Array.prototype.slice.call(menu.querySelectorAll('.ten-voice-opt'));
        var start = opts.filter(function (o) { return o.getAttribute('aria-checked') === 'true'; })[0] || opts[0];
        start.focus();
        if (start.scrollIntoView) start.scrollIntoView({ block: 'nearest' });
        menu.addEventListener('keydown', function (e) {
            var k = opts.indexOf(document.activeElement);
            if (e.key === 'ArrowDown') { e.preventDefault(); opts[(k + 1) % opts.length].focus(); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); opts[(k - 1 + opts.length) % opts.length].focus(); }
            else if (e.key === 'Home') { e.preventDefault(); opts[0].focus(); }
            else if (e.key === 'End') { e.preventDefault(); opts[opts.length - 1].focus(); }
            else if (e.key === 'Escape') { e.preventDefault(); closeMenu(true); }
            else if (e.key === 'Tab') closeMenu(false);
        });
        setTimeout(function () {
            if (!menu) return;
            document.addEventListener('pointerdown', outside, true);
            window.addEventListener('scroll', drop, true);
            window.addEventListener('resize', drop);
        }, 0);
    }
    faces.forEach(function (btn) {
        btn.addEventListener('click', function () {
            var mine = menuFor === btn;
            closeMenu(false);
            if (!mine) openMenu(btn);
        });
    });
    paintVoices();

    /* ---- the speed button, beside the voice face on each banner (made here, so the pages need no change) and in
       the bar. A recording changes speed at once; the browser's voice says its current sentence again at the new
       speed (when paused, on resume). ---- */
    Array.prototype.forEach.call(document.querySelectorAll('.ten-read'), function (read) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'ten-pick ten-speed ten-speed-btn';
        b.title = 'Change speed';
        b.hidden = true;
        b.innerHTML = '<span class="ten-speed-name"></span>';
        var face = read.parentNode.querySelector('.ten-voice');
        read.parentNode.insertBefore(b, (face || read).nextSibling);
    });
    function paintSpeed(fresh) {
        Array.prototype.forEach.call(document.querySelectorAll('.ten-speed-btn'), function (btn) {
            var n = btn.querySelector('.ten-speed-name');
            n.textContent = String(speed);
            btn.setAttribute('aria-label', 'Speed ' + speed + ' times. Change speed');
            if (fresh) { n.classList.remove('is-new'); void n.offsetWidth; n.classList.add('is-new'); }
        });
    }
    function setSpeed(s) {
        speed = s;
        try { if (s === 1) localStorage.removeItem(SKEY); else localStorage.setItem(SKEY, String(s)); } catch (e) {}
        paintSpeed(true);
        announce('Speed ' + s + ' times');
        if (state === 'idle') return;
        if (tape && queue[at] && queue[at].audio) { tape.defaultPlaybackRate = tape.playbackRate = s; return; }
        if (state === 'playing' && retime) retime(); else retimeLater = true;
    }
    function cycleSpeed() { setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]); }
    paintSpeed(false);

    var clean = function (s) { return String(s || '').replace(/\s+/g, ' ').trim(); };
    var sentence = function (s) { s = clean(s); return s && !/[.!?:"'\u201d\u2019)]$/.test(s) ? s + '.' : s; };
    var textOf = function (el) {
        if (/^(UL|OL)$/.test(el.tagName)) return Array.prototype.map.call(el.querySelectorAll('li'), function (li) { return sentence(li.textContent); }).join(' ');
        return sentence(el.textContent);
    };
    // A story page's text: the opening (headline, standfirst and lead) then one part per crosshead.
    // The pull quote repeats a line of the text, so it is not read twice.
    function storyParts(doc) {
        var body = doc.getElementById('articleBody');
        var headline = clean((doc.getElementById('articleHeadline') || {}).textContent);
        var dekEl = doc.querySelector('.blog-dek'), dek = dekEl ? clean(dekEl.textContent) : '';
        var parts = [{ part: 'Introduction', text: sentence(headline) + (dek ? ' ' + sentence(dek) : '') }];
        if (body) Array.prototype.forEach.call(body.children, function (el) {
            if (/^H[2-4]$/.test(el.tagName)) { parts.push({ part: clean(el.textContent), text: sentence(el.textContent) }); return; }
            if (el.matches('blockquote.ten-pull, figure, img, script, style, aside')) return;
            var t = textOf(el);
            if (t) parts[parts.length - 1].text += ' ' + t;
        });
        return { headline: headline, dek: dek, parts: parts };
    }
    function paintPlay(btn, label) {
        return function (s) {
            btn.dataset.state = s;
            btn.setAttribute('aria-pressed', s === 'playing' ? 'true' : 'false');
            btn.setAttribute('aria-label', s === 'playing' ? 'Pause' : (s === 'paused' ? 'Resume' : label));
        };
    }

    /* ---- section pages: the play button on the section photo reads the stories on the page ---- */
    var playBtn = document.getElementById('catHeroPlayBtn');
    if (playBtn) {
        playBtn.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 24 24" class="play-icon pause-icon" aria-hidden="true"><rect x="6" y="4.5" width="4" height="15" rx="1.2"></rect><rect x="14" y="4.5" width="4" height="15" rx="1.2"></rect></svg>');
        var name = (document.getElementById('catTitle') || {}).textContent || '';
        var paintBtn = paintPlay(playBtn, playBtn.getAttribute('aria-label') || 'Play');
        var cards = Array.prototype.slice.call(document.querySelectorAll('.ten-tgrid .ten-tcard'));
        if (!cards.length) playBtn.hidden = true;
        var sectionItems = function () {
            return cards.map(function (card) {
                var a = card.querySelector('.ten-title a'), img = card.querySelector('img');
                return api.story({ title: a ? a.textContent : '', say: card.getAttribute('data-say'), url: a ? a.href : '', img: img ? (img.currentSrc || img.src) : '', kind: name });
            });
        };
        var playSection = function (from) {
            api.play(sectionItems(), {
                owner: playBtn,
                label: name,
                start: from || 0,
                onIndex: function (i) { cards.forEach(function (c, k) { c.classList.toggle('is-speaking', k === i); }); },
                onState: paintBtn,
                onStop: function () { cards.forEach(function (c) { c.classList.remove('is-speaking'); }); paintBtn('idle'); }
            });
        };
        playBtn.addEventListener('click', function () {
            if (api.owner() === playBtn) { api.toggle(); return; }
            playSection(0);
        });
        wireRead('brief');
        paintBtn('idle');
    }

    /* ---- articles: the play button on the cover reads the headline, the brief or the whole story ---- */
    var listenBtn = document.getElementById('blogPlayBtn');
    if (listenBtn && document.getElementById('articleBody')) {
        var info = storyParts(document);
        var headline = info.headline || document.title;
        var cover = document.querySelector('.blog-featured-wrap .blog-banner-img');
        var paintListen = paintPlay(listenBtn, listenBtn.getAttribute('aria-label') || 'Listen to this article');
        var articleItems = function (mode, voiceOnly) {
            var img = cover ? (cover.currentSrc || cover.src) : '';
            var rec = mode === 'full' && !voiceOnly ? recordingFor(location.href) : null;
            if (rec) return [{ title: headline, part: 'Narrated', audio: rec, url: '#articleHeadline', saveUrl: location.pathname, img: img,
                fallback: function () { return articleItems('full', true); } }];
            var list = mode === 'headline' ? [{ part: 'Headline', text: sentence(headline) }]
                : mode === 'brief' ? [{ part: 'Brief', text: sentence(headline) + (info.dek ? ' ' + sentence(info.dek) : '') }]
                : info.parts;
            return list.map(function (p) {
                return { title: headline, part: p.part, text: p.text, url: '#articleHeadline', saveUrl: location.pathname, img: img };
            });
        };
        var playArticle = function () {
            api.play(articleItems(readMode('full')), { owner: listenBtn, onState: paintListen, onStop: function () { paintListen('idle'); }, onMode: function () { playArticle(); } });
        };
        listenBtn.addEventListener('click', function () {
            if (api.owner() === listenBtn) { api.toggle(); return; }
            playArticle();
        });
        wireRead('full');
        paintListen('idle');
        listenBtn.hidden = false;
    }
})();
