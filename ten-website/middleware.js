// Password-protects the whole site on Vercel with a TEN sign-in page.
// Set both in Vercel (Project > Settings > Environment Variables), then redeploy:
//   SITE_USER      the username visitors type
//   SITE_PASSWORD  the password visitors type
// A correct sign-in sets a signed cookie for 30 days. Changing either value signs everyone out.
// /signout signs the current browser out. If either value is missing the site stays locked.
import { next } from '@vercel/functions';

const COOKIE = 'ten_session';
const MAX_AGE = 60 * 60 * 24 * 30; // 30 days, in seconds
// Only the brand images and fonts the sign-in page itself needs are public
const PUBLIC = [/^\/assets\/imgs\/brand\/[\w-]+\.png$/, /^\/assets\/fonts\/[\w-]+\.woff2$/];

export default async function middleware(request) {
  const url = new URL(request.url);
  const path = url.pathname;
  if (PUBLIC.some((re) => re.test(path))) return next();

  const user = process.env.SITE_USER;
  const pass = process.env.SITE_PASSWORD;
  if (!user || !pass) return page({ status: 503, configured: false });

  const key = await signingKey(user, pass);

  if (path === '/signout') return redirect('/', cookie(url, '', 0));

  if (path === '/signin' && request.method === 'POST') {
    const form = await readForm(request);
    const to = safePath(form.get('next'));
    const name = form.get('username') || '';
    if (same(name, user) && same(form.get('password') || '', pass)) {
      return redirect(to, cookie(url, await makeToken(key), MAX_AGE));
    }
    await new Promise((r) => setTimeout(r, 400)); // slows down guessing
    return page({ status: 401, next: to, error: true, username: name });
  }

  if (await validToken(readCookie(request), key)) {
    return path === '/signin' ? redirect('/') : next();
  }
  return page({ status: 401, next: path === '/signin' ? '/' : path + url.search });
}

/* ---------- session ---------- */

const enc = new TextEncoder();

function signingKey(user, pass) {
  return crypto.subtle.importKey('raw', enc.encode(`ten-session\0${user}\0${pass}`),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

async function makeToken(key) {
  const exp = String(Math.floor(Date.now() / 1000) + MAX_AGE);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(exp)));
  return `${exp}.${b64url(sig)}`;
}

async function validToken(token, key) {
  const m = /^(\d{1,12})\.([\w-]{43})$/.exec(token || '');
  if (!m || Number(m[1]) < Date.now() / 1000) return false;
  try {
    return await crypto.subtle.verify('HMAC', key, fromB64url(m[2]), enc.encode(m[1]));
  } catch {
    return false;
  }
}

function b64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(s) {
  return Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='), (c) => c.charCodeAt(0));
}

function readCookie(request) {
  const all = request.headers.get('cookie') || '';
  const m = new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]*)`).exec(all);
  return m ? m[1] : '';
}

function cookie(url, value, maxAge) {
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  return `${COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${local ? '' : '; Secure'}`;
}

async function readForm(request) {
  const text = await request.text();
  return new URLSearchParams(text.length > 8192 ? '' : text);
}

// Only paths on this site, so the sign-in form can't be used to send people elsewhere
function safePath(p) {
  if (typeof p !== 'string' || !p.startsWith('/') || p.startsWith('//') || /[\\\r\n]/.test(p)) return '/';
  if (p === '/signin' || p === '/signout') return '/';
  return p;
}

// Compares in constant time so the password can't be guessed from response timing
function same(a, b) {
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] || 0) ^ (y[i] || 0);
  return diff === 0;
}

function redirect(to, setCookie) {
  const headers = { Location: to, 'Cache-Control': 'no-store' };
  if (setCookie) headers['Set-Cookie'] = setCookie;
  return new Response(null, { status: 303, headers });
}

/* ---------- the sign-in page ---------- */

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function page({ status, next: to = '/', error = false, username = '', configured = true }) {
  const nonce = b64url(crypto.getRandomValues(new Uint8Array(16)));
  const body = configured ? signinForm(to, error, username) : `
        <h1>Sign-in is not set up yet</h1>
        <p class="lede">Site owner: add <b>SITE_USER</b> and <b>SITE_PASSWORD</b> under Settings &rsaquo; Environment Variables in Vercel, then redeploy.</p>`;
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <title>Sign in &middot; The Executive Narrative</title>
  <link rel="icon" type="image/png" href="/assets/imgs/brand/favicon.png">
  <link rel="apple-touch-icon" href="/assets/imgs/brand/apple-touch-icon.png">
  <script nonce="${nonce}">try{if(localStorage.getItem('theme')==='dark')document.documentElement.dataset.theme='dark'}catch(e){}</script>
  <style nonce="${nonce}">${CSS}</style>
</head>
<body>
  <main class="wrap">
    <img class="logo logo--light" src="/assets/imgs/brand/ten-logo.png" width="856" height="160" alt="TEN – The Executive Narrative">
    <img class="logo logo--dark" src="/assets/imgs/brand/ten-logo-white.png" width="856" height="160" alt="TEN – The Executive Narrative">
    <div class="card">
      <hr class="rule">${body}
    </div>
    <p class="foot">&copy; ${new Date().getFullYear()} The Executive Narrative</p>
  </main>
  <script nonce="${nonce}">${JS}</script>
</body>
</html>`;
  return new Response(html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': `default-src 'none'; img-src 'self'; font-src 'self' https://fonts.gstatic.com; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`,
      'Referrer-Policy': 'same-origin',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'X-Robots-Tag': 'noindex',
    },
  });
}

function signinForm(to, error, username) {
  return `
        <h1>Sign in</h1>
        <p class="lede">Enter the username and password you were given to read The Executive Narrative.</p>
        <form id="signin" method="post" action="/signin" novalidate>
          <input type="hidden" name="next" value="${esc(to)}">
          ${error ? `<p class="error" id="signin-error" role="alert"><svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8.25"/><path d="M10 6v4.5M10 13.6v.1"/></svg>That username or password isn&rsquo;t right. Please try again.</p>` : ''}
          <div class="field">
            <label for="username">Username</label>
            <input id="username" name="username" type="text" value="${esc(username)}" autocomplete="username" autocapitalize="none" spellcheck="false" required${error ? ' aria-describedby="signin-error"' : ''}${username ? '' : ' autofocus'}>
          </div>
          <div class="field pw">
            <label for="password">Password</label>
            <input id="password" name="password" type="password" autocomplete="current-password" required${error ? ' aria-describedby="signin-error" aria-invalid="true"' : ''}${username ? ' autofocus' : ''}>
            <button type="button" class="show" id="show" aria-controls="password" aria-pressed="false">Show</button>
          </div>
          <button type="submit" class="go"><span>Sign in</span><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10h11.5M11 5.5 15.5 10 11 14.5"/></svg></button>
        </form>`;
}

const CSS = `
@font-face{font-family:"Playfair Display";font-style:normal;font-weight:400 900;font-display:swap;src:url(/assets/fonts/nuFiD-vYSZviVYUb_rj3ij__anPXDTzYgA.woff2) format("woff2")}
@font-face{font-family:"Geist";font-style:normal;font-weight:100 900;font-display:swap;src:url(https://fonts.gstatic.com/s/geist/v5/gyByhwUxId8gMEwcGFU.woff2) format("woff2")}
:root{color-scheme:light;--bg:#f7f8fa;--card:#fff;--ink:#001026;--muted:#4e596a;--line:#e3e6eb;--line-hover:#cbd1d9;--field:#fff;--gold:#C08000;--ring:rgba(192,128,0,.18);--btn:#001026;--btn-ink:#fff;--soft:rgba(0,16,38,.05);--err:#b42318;--err-bg:rgba(180,35,24,.07)}
[data-theme=dark]{color-scheme:dark;--bg:#000;--card:#111;--ink:#fff;--muted:#a6a6a6;--line:#262626;--line-hover:#3a3a3a;--field:#0a0a0a;--gold:#ECA410;--ring:rgba(236,164,16,.22);--btn:#ECA410;--btn-ink:#000;--soft:rgba(255,255,255,.07);--err:#ff9b8f;--err-bg:rgba(255,155,143,.1)}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;min-height:100dvh;display:grid;place-items:center;padding:40px 20px;background:var(--bg);color:var(--ink);font-family:Geist,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;font-size:16px;line-height:1.55;-webkit-font-smoothing:antialiased}
.wrap{width:100%;max-width:420px;animation:rise .6s cubic-bezier(.16,1,.3,1) both}
@keyframes rise{from{opacity:0;transform:translateY(10px)}}
.logo{display:block;width:214px;height:auto;margin:0 auto 32px}
.logo--dark,[data-theme=dark] .logo--light{display:none}
[data-theme=dark] .logo--dark{display:block}
.card{padding:40px;border:1px solid var(--line);border-radius:24px;background:var(--card);box-shadow:0 1px 2px rgba(0,16,38,.04),0 24px 60px rgba(0,16,38,.08)}
[data-theme=dark] .card{box-shadow:none}
.rule{width:40px;height:2px;margin:0 0 22px;border:0;background:var(--gold)}
h1{margin:0 0 8px;font-family:"Playfair Display",Georgia,serif;font-size:2rem;font-weight:600;line-height:1.15;letter-spacing:-.01em}
.lede{margin:0 0 28px;color:var(--muted);font-size:.96875rem}
.lede b{color:var(--ink);font-weight:600}
label{display:block;margin:0 0 8px;font-size:.875rem;font-weight:500}
.field{position:relative;margin:0 0 18px}
input{display:block;width:100%;height:50px;padding:0 16px;border:1px solid var(--line);border-radius:12px;background:var(--field);color:var(--ink);font:inherit;transition:border-color .2s,box-shadow .2s}
input:hover{border-color:var(--line-hover)}
input:focus{outline:none;border-color:var(--gold);box-shadow:0 0 0 4px var(--ring)}
input[aria-invalid=true]{border-color:var(--err)}
.pw input{padding-right:78px}
.show{position:absolute;right:6px;bottom:6px;height:38px;padding:0 12px;border:0;border-radius:9px;background:transparent;color:var(--muted);font-family:inherit;font-size:.8125rem;font-weight:600;cursor:pointer;transition:color .2s,background-color .2s}
.show:hover{color:var(--ink);background:var(--soft)}
.error{display:flex;gap:10px;align-items:flex-start;margin:0 0 20px;padding:12px 14px;border-radius:12px;background:var(--err-bg);color:var(--err);font-size:.875rem;line-height:1.45}
.error svg{flex:none;width:18px;height:18px;margin-top:1px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round}
.go{display:flex;align-items:center;justify-content:center;gap:10px;width:100%;height:52px;margin:26px 0 0;border:0;border-radius:999px;background:var(--btn);color:var(--btn-ink);font-family:inherit;font-size:1rem;font-weight:600;cursor:pointer;transition:transform .15s,opacity .2s}
.go svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;transition:transform .25s cubic-bezier(.16,1,.3,1)}
.go:hover svg{transform:translateX(3px)}
.go:active{transform:scale(.985)}
.go[disabled]{opacity:.72;cursor:progress}
:focus-visible{outline:2px solid var(--gold);outline-offset:3px}
input:focus-visible{outline:none}
.foot{margin:28px 0 0;text-align:center;color:var(--muted);font-size:.8125rem}
@media (max-width:480px){body{padding:28px 16px;place-items:start center}.wrap{padding-top:6vh}.card{padding:28px 22px;border-radius:20px}h1{font-size:1.75rem}.logo{width:180px;margin-bottom:24px}}
@media (prefers-reduced-motion:reduce){.wrap{animation:none}*{transition:none!important}}
`;

const JS = `
(function(){
  var f=document.getElementById('signin');if(!f)return;
  var pw=document.getElementById('password'),sh=document.getElementById('show'),go=f.querySelector('.go');
  sh.addEventListener('click',function(){var on=pw.type==='password';pw.type=on?'text':'password';sh.textContent=on?'Hide':'Show';sh.setAttribute('aria-pressed',String(on));pw.focus()});
  f.addEventListener('submit',function(e){
    var u=document.getElementById('username');
    if(!u.value){e.preventDefault();u.focus();return}
    if(!pw.value){e.preventDefault();pw.focus();return}
    go.disabled=true;go.querySelector('span').textContent='Signing in\\u2026';
  });
  addEventListener('pageshow',function(){go.disabled=false;go.querySelector('span').textContent='Sign in'});
})();
`;
