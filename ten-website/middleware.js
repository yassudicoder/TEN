// Password-protects the whole site on Vercel (pages, images, CSS, everything).
// The browser asks for a username and password once per session.
// Set both in Vercel: Project → Settings → Environment Variables
//   SITE_USER      the username visitors type
//   SITE_PASSWORD  the password visitors type
// then redeploy. If either is missing the site stays locked rather than open.
import { next } from '@vercel/functions';

export default function middleware(request) {
  const user = process.env.SITE_USER;
  const pass = process.env.SITE_PASSWORD;
  if (!user || !pass) {
    return new Response('Site password is not configured.', { status: 503 });
  }

  const [scheme, encoded] = (request.headers.get('authorization') || '').split(' ');
  if (scheme === 'Basic' && encoded) {
    try {
      const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
      const given = new TextDecoder().decode(bytes);
      const i = given.indexOf(':');
      if (i >= 0 && same(given.slice(0, i), user) && same(given.slice(i + 1), pass)) {
        return next();
      }
    } catch {
      // malformed header: fall through and ask again
    }
  }

  return new Response('Authentication required.', {
    status: 401,
    headers: {
      'WWW-Authenticate': 'Basic realm="The Executive Narrative", charset="UTF-8"',
      'Cache-Control': 'no-store',
    },
  });
}

// Compares in constant time so the password can't be guessed from response timing.
function same(a, b) {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] || 0) ^ (y[i] || 0);
  return diff === 0;
}
