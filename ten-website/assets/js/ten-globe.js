/* TEN home: the globe behind the headline, drawn in code (no image).
   Land comes from Natural Earth (public domain), packed by make_globe.py into one bit per dot: dots sit on
   rings of latitude 1.5 degrees apart, evenly spaced along each ring, so they cover the sphere evenly.
   Gold points mark the TEN offices (New Jersey, Riyadh, Mumbai).
   It turns slowly west to east, like the Earth. It only draws while it is on screen and the tab is in view,
   and holds still for readers who ask for reduced motion. */
(function () {
    'use strict';
    var canvas = document.querySelector('.ten-globe canvas');
    if (!canvas || !canvas.getContext) return;
    var ctx = canvas.getContext('2d');
    if (!ctx) return;

    var LAND = '////+///z///+P+///wP9n///h/8L////A/+A////+A//wH////4ABP4A/////4AAAEAP/////wAAAGAAf/7///gAAADAAAD/P//4AAAAAAAAAH8//+AAAAAAQAAAAMAFlgAAAAAAIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAGAAAAAAAAAAAAAAAAAAAAAADgAAAAAAAAAAAAAAAAAAAAAABxgAAAAAAAAAAAAAAAAAAAAAABwAAAAAAAAAAAAAAAAAAAAAAAADwAAAAAAAAAAAAAAAAAAAAAAAAAPAAAAAAAAAAAAAAAAAAAAAAAAAADgAAAAAAAAAAAAAAAAAMAAAAAAAAD4AAAAAAAAAAAAAAAAAAwAAAAAAAAD4AAAAAAAAAAAAAAAAEACAAAAAAAAAeAAAAAAAAAAAAAAAAAMADAAAAAAAAAH4AAAAAAAAAAAAAAAAAAACAAAAAAAAAH+AAAAAAAAAAAAAAAAAUAAwAAAAAAAAA/4AAAAAAAAAAAAAAAAA+AAAAAAAAAAAAP8AAAAAAAAAAAAAAAAAP4AEAAAAAAAAAAf+AAAAAAHgAAAAAAAHwL+AAAAAAAAAAAAD/4AAAAAAfgAAAAAAAPw/+AAAAAAAAAAAAD/8AAAAAAfwAAAAAAAH///gAAAAAAAAAAAAf/wAAAAAD/gAAAAAAAf///AAAAAAAAAAAAAf/wAAAAAD/wAAAAAAAP///gAAAAAAAAAAAAD/+AAAAAAf/AAAAAAAA////AAAAAAAAAAAAAD//AAAAAAP/wMAAAAAAP///gAAAAAAAAAAAAAf/+AAAAAB//BwAAAAAA///+AAAAAAAAAAAAAAf//gAAAAB//BwAAAAAAP//+AEAAAAAAAAAAAAH//4AAAAAf/wOAAAAAAAf//gAAAAAAAAAAAAAA///gAAAAD//g8AAAAAAAf/+AAAAAAAAAAAAAAB///wAAAAD//4cAAAAAAAP/uAAAAAAAAAAAAAAB///8AAAAA///DAAAAAAAA/xwAAAAAAAAAAAAAAf///gAAAAD//+CAAAAAAAAvDAAAAAAAAAAAAAAA////gAAAAB//8AAAAAAAAAHiAAAAAAAAAAAAAAA////wAAAAB//+AAAAAAAAAABAAAAAAAAAAAAAAAf///+AAAAAf//gAAAAAAABIAAgAAAAAAAAAAAAAD////4AAAAB//8AAAAAAADAAHkBAAAAAAAAAAAAAf////gAAAAP//wAAAAAADQAAPgQAAAAAAAAAAAAB////+AAAAA///AAAAAAAIAAA+AAAAAAAAAAAAAAD////wAAAAB///AAAAAABwAgP4AAAAAAAAAAAAAAH///4AAAAAH///AAAAAADj7ALAAAAAAAAAAAAAAAH///wAAAAAH///gAAAAADD4CQAAAAAAAAAAAAAAAD///AAAAAAH///wAAAAAHD9yAAAAAAAAAAAAAAAAB//+AAAAAAH///8AAAAANB8AAAAAAAAAAAAAAAAAB//+AAAAAAH///8AAAAAWA4AAAAAAAAAAAAAAAAAD//4AAAAfh////8AAAABMA4AAAAAAAAAAAAAAAAAH/8AAAAD//////4AABAAgBDAAAAAAAAAAAAAAAAC//gAAAAf//////gAAUAEAAcAAAAAAAAAAAAAAABg34AAAAD//////+AADAAhASAAAAAAAAAAAAAAAAYDgAAAAB//////xgABwAJwFQAAAAAAAAAAAAAAAcAAAAAAB//////4AABwAL4AgAAAAAAAAAAAAAAD8AAAAAAD//////eAADgAfwCAAAAAAAAAAAAAABfgAAAAAAH/////5+AAeAD+AwAAAAAAAAAAAAAB/gAAAAAAB/////8/4APwD/AIAAAAAAAAAAAAAD4wAwAAAAB/////5/4Af4H8gAAAAAAAAAAAAAAfhgYAAAAAH/////n/wB/x/wAAAAAAAAAAAAAAD4AMAAAAAB/////z/8B/+//gAAAAAAAAAAAAAD4AAAAAAAA/////n/8D////5AAAAAAAAAAAABPwAAAAAAAD////8/yA/////oAAAAAAAAAAAAv4AQAAAAAB////9/g//////gAAAAAAAAAAAC/wDAAAAAAH////v8//////8AAAAAAAAAAAA/8RAAAAAAA/////5//////8AAAAAAAAAAAD//8AAAAAAH//v/////////AAAAAAAAAAAD///AAAAAAD//GB////////BAAAAAAAAAAf//+AAAAAAH/gAH///////wWAAAAAAAAAf///wAAAAAC/gIH///////CeAAAAAAAAD///+AAAAAAx4A7///////zDAAAAAAAAH///8AAAAAPgA3/5/////4wIAAAAAAAD///+AAAAAHggn/5/////6gQAAAAAAAP///8AAAAA+DPO+f/////4IAAAAAAAf///4AAAAD458Dj//////DAAAAAAAH///+gAAAAf38HP//////iAAAAAAA/////AAAAH/+Xz//////gAAAAAAD////hgAAB//////////4AAAAAAD////mAAAH//////////wAAAAAD////KAAAB/////////9AAAAAAf//3/AAAHf////////+CAAAAD//+/8AADz////////8DAAIAH//9/gAAKA///////8AwACAH//h+AAAQp///////AcAAwP/+B8AAAgx//////8DAA4P/+B0AAAHz//////5IAPv//g4BAAHv//////94B///4IBgADn///////4D///Qw4EA7///////0///+4eDAd3//////x///znwAH9/f////P/5eY/AB+v////8PldDH8AOBf//8UAFnw/gABP/7wAAbMH4AAl/4AABAB/AAQeAAACIPwAEHCAAAX+AAAAAAH/hAAAAAf4QCAAD/AAAABAAAAAAAAAAAA';
    var STEP = 1.5;
    var RAD = Math.PI / 180;

    // Unit vectors: x right, y up, z toward the viewer at longitude 0
    function vec(lat, lon) {
        var c = Math.cos(lat * RAD);
        return [c * Math.sin(lon * RAD), Math.sin(lat * RAD), c * Math.cos(lon * RAD)];
    }

    var bin = window.atob(LAND), list = [], bit = 0;
    var rings = Math.round(180 / STEP);
    for (var i = 0; i < rings; i++) {
        var lat = -90 + STEP / 2 + i * STEP;
        var n = Math.max(1, Math.round(360 * Math.cos(lat * RAD) / STEP));
        for (var j = 0; j < n; j++, bit++) {
            if (bin.charCodeAt(bit >> 3) & (128 >> (bit & 7))) list.push(vec(lat, -180 + (j + 0.5) * 360 / n));
        }
    }
    var N = list.length, P = new Float32Array(N * 3);
    for (var k = 0; k < N; k++) { P[k * 3] = list[k][0]; P[k * 3 + 1] = list[k][1]; P[k * 3 + 2] = list[k][2]; }

    var OFFICES = [vec(40.2, -74.6), vec(24.71, 46.68), vec(19.08, 72.88)]; // New Jersey (HQ), Riyadh, Mumbai
    var reduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
    var TILT = 20 * RAD;              // seen from a little above the equator
    var SPEED = 360 / 110;            // degrees a second: one turn in a little under two minutes
    var lon0 = 20;                    // longitude facing the viewer: Europe, Africa and the Gulf on load
    var W = 0, H = 0, R = 0, CX = 0, CY = 0, dpr = 1;
    var ink = '0,16,38', gold = '192,128,0', dark = false;

    function palette() {
        dark = document.documentElement.getAttribute('data-bs-theme') === 'dark';
        ink = dark ? '255,255,255' : '0,16,38';
        gold = dark ? '236,164,16' : '192,128,0';
    }

    function size() {
        var w = canvas.clientWidth, h = canvas.clientHeight;
        if (!w || !h) return false;
        dpr = Math.min(window.devicePixelRatio || 1, 2);
        W = w; H = h;
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        R = Math.min(w, h) / 2 - 2;
        CX = w / 2; CY = h / 2;
        return true;
    }

    // Rotate a point into view: spin about the axis, then tip the north pole toward the viewer
    var cl = 1, sl = 0, ct = Math.cos(TILT), st = Math.sin(TILT);
    var out = [0, 0, 0];
    function view(x, y, z) {
        var x1 = x * cl - z * sl, z1 = x * sl + z * cl;
        out[0] = x1;
        out[1] = y * ct - z1 * st;
        out[2] = y * st + z1 * ct;
        return out;
    }

    var LEVELS = 7;
    var paths = [];
    function draw(time) {
        cl = Math.cos(-lon0 * RAD); sl = Math.sin(-lon0 * RAD);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, W, H);

        // The sphere: a faint body and rim, so the ocean reads as part of the globe
        var body = ctx.createRadialGradient(CX - R * 0.3, CY - R * 0.35, R * 0.1, CX, CY, R);
        body.addColorStop(0, 'rgba(' + ink + ',0)');
        body.addColorStop(1, 'rgba(' + ink + ',' + (dark ? 0.05 : 0.035) + ')');
        ctx.fillStyle = body;
        ctx.beginPath(); ctx.arc(CX, CY, R, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(' + ink + ',' + (dark ? 0.14 : 0.1) + ')';
        ctx.lineWidth = 1;
        ctx.stroke();

        // Land: dots fade and shrink toward the rim; grouped by depth so each group is one fill
        var r = Math.max(0.9, R / 205);
        for (var l = 0; l < LEVELS; l++) paths[l] = new Path2D();
        for (var p = 0; p < N; p++) {
            var v = view(P[p * 3], P[p * 3 + 1], P[p * 3 + 2]);
            if (v[2] <= 0.02) continue;
            var lvl = Math.min(LEVELS - 1, (v[2] * LEVELS) | 0);
            var sx = CX + v[0] * R, sy = CY - v[1] * R, rr = r * (0.55 + 0.45 * v[2]);
            paths[lvl].moveTo(sx + rr, sy);
            paths[lvl].arc(sx, sy, rr, 0, Math.PI * 2);
        }
        var top = dark ? 0.55 : 0.7;
        for (var q = 0; q < LEVELS; q++) {
            ctx.fillStyle = 'rgba(' + ink + ',' + (top * (0.14 + 0.86 * (q + 1) / LEVELS)).toFixed(3) + ')';
            ctx.fill(paths[q]);
        }

        // The offices
        var pulse = reduce.matches ? 0 : (time / 2400) % 1;
        OFFICES.forEach(function (o, idx) {
            var v = view(o[0], o[1], o[2]);
            if (v[2] <= 0.05) return;
            var x = CX + v[0] * R, y = CY - v[1] * R, fade = Math.min(1, v[2] * 1.6), dotR = Math.max(2.2, R / 110);
            var ph = (pulse + idx / 3) % 1;
            if (!reduce.matches) {
                ctx.strokeStyle = 'rgba(' + gold + ',' + (0.55 * (1 - ph) * fade).toFixed(3) + ')';
                ctx.lineWidth = 1;
                ctx.beginPath(); ctx.arc(x, y, dotR + ph * dotR * 4, 0, Math.PI * 2); ctx.stroke();
            }
            ctx.fillStyle = 'rgba(' + gold + ',' + fade.toFixed(3) + ')';
            ctx.beginPath(); ctx.arc(x, y, dotR, 0, Math.PI * 2); ctx.fill();
        });
    }

    var running = false, visible = true, last = 0, raf = 0;
    function frame(t) {
        raf = 0;
        if (!running) return;
        if (last) lon0 -= SPEED * Math.min(0.1, (t - last) / 1000);
        last = t;
        draw(t);
        raf = window.requestAnimationFrame(frame);
    }
    function start() {
        if (running || reduce.matches || !visible || document.hidden) return;
        running = true; last = 0;
        raf = window.requestAnimationFrame(frame);
    }
    function stop() {
        running = false;
        if (raf) { window.cancelAnimationFrame(raf); raf = 0; }
    }
    function still() { if (!running && W) draw(0); }

    palette();
    if (!size()) return;
    draw(0);
    canvas.classList.add('is-on');
    start();

    if ('IntersectionObserver' in window) {
        new IntersectionObserver(function (entries) {
            visible = entries[0].isIntersecting;
            if (visible) start(); else stop();
        }).observe(canvas);
    }
    document.addEventListener('visibilitychange', function () { if (document.hidden) stop(); else start(); });
    if (reduce.addEventListener) reduce.addEventListener('change', function () { if (reduce.matches) { stop(); still(); } else start(); });
    new MutationObserver(function () { palette(); still(); })
        .observe(document.documentElement, { attributes: true, attributeFilter: ['data-bs-theme'] });
    var resizeTimer;
    window.addEventListener('resize', function () {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(function () { if (size()) still(); }, 120);
    });
})();
