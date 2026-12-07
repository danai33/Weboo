/* WeBoo — serverul site-ului (Cloudflare Worker).
   - Paginile (Acasă, Portofoliu) se servesc din folderul site/, cu textele și proiectele salvate din panoul de administrare.
   - /admin este panoul de administrare; /api/* sunt operațiile lui (protejate cu parolă).
   - /v/* sunt videoclipurile și copertele încărcate din panou.
   Datele se păstrează în Cloudflare KV (legătura CONTENT). Parola se setează în Cloudflare ca secret ADMIN_PASSWORD.

   Securitate: doar HTTPS (redirecționare + HSTS), antete de securitate și Content-Security-Policy pe toate răspunsurile,
   sesiuni păstrate pe server (se pot anula), cookie __Host- HttpOnly/Secure/SameSite=Strict, limită de încercări la login,
   protecție CSRF (Origin + antet propriu), validarea pe server a tot ce se trimite, fișierele nepublicate vizibile doar adminului. */

const PAGES = new Set(['/', '/index', '/index.html', '/portofoliu', '/portofoliu.html']);
const CHUNK = 8 * 1024 * 1024;          // videoclipurile se păstrează în bucăți de 8 MB
const MAX_VIDEO = 120 * 1024 * 1024;    // cel mult 120 MB pe videoclip
const MAX_POSTER = 3 * 1024 * 1024;
const COOKIE = '__Host-wb_session';
const SESSION_DAYS = 7;
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const RESERVED_IDS = new Set(['acasa', 'bun-venit', 'servicii', 'pachete', 'detalii', 'proces', 'portofoliu', 'despre', 'continut', 'header', 'privacy', 'terms', 'meniu-mobil', 'comp', 'year', 'to-top']);
const VIDEO_SRC = /^(\/v\/[a-z0-9]{6,40}\.mp4|media\/portofoliu\/[a-z0-9-]{1,60}\.mp4)$/;
const POSTER_SRC = /^(\/v\/[a-z0-9]{6,40}\.jpg|media\/portofoliu\/[a-z0-9-]{1,60}\.jpg)$/;
const enc = new TextEncoder();

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;
    const local = LOCAL_HOSTS.has(url.hostname);
    // doar HTTPS: orice cerere pe http:// e trimisă pe https://
    if (url.protocol === 'http:' && !local) {
      url.protocol = 'https:';
      return secure(new Response(null, { status: 301, headers: { location: url.toString() } }), local);
    }
    let res;
    try {
      if (path.startsWith('/api/')) res = await api(request, env, url, ctx);
      else if (path.startsWith('/v/')) res = await media(request, env, path, ctx);
      else if (PAGES.has(path) && (request.method === 'GET' || request.method === 'HEAD')) res = await page(request, env, url);
      else {
        res = await env.ASSETS.fetch(request);
        if (path === '/admin' || path.startsWith('/admin/')) res = withHeaders(res, { 'x-robots-tag': 'noindex, nofollow', 'cache-control': 'no-store' });
      }
    } catch (err) {
      console.error('eroare server:', err && err.message); // fără detalii trimise vizitatorului
      if (path.startsWith('/api/')) {
        res = err && err.message === 'prea mare' ? json({ error: 'Cererea este prea mare.' }, 413)
          : err instanceof SyntaxError ? json({ error: 'Date invalide.' }, 400)
          : json({ error: 'A apărut o eroare pe server. Încearcă din nou.' }, 500);
      } else res = await env.ASSETS.fetch(request);
    }
    return secure(res, local);
  }
};

/* =============================== pagini =============================== */

async function page(request, env, url) {
  const res = await env.ASSETS.fetch(request);
  if (res.status !== 200 || !(res.headers.get('content-type') || '').includes('text/html')) return res;
  const editing = url.searchParams.has('editare') && await isAdmin(request, env);
  const content = await readContent(env, editing ? 'draft' : 'live');
  const texts = (content && content.texts) || {};
  const images = (content && content.images) || {};
  const projects = (content && Array.isArray(content.projects)) ? content.projects : await defaultProjects(env, url);

  let rw = new HTMLRewriter()
    .on('[data-e]', {
      element(el) {
        const k = el.getAttribute('data-e');
        if (Object.prototype.hasOwnProperty.call(texts, k)) el.setInnerContent(cleanHtml(texts[k]), { html: true });
      }
    })
    .on('img[data-img]', {
      element(el) {
        const src = images[el.getAttribute('data-img')];
        if (src) { el.setAttribute('src', src); el.removeAttribute('srcset'); }
      }
    })
    .on('[data-slot="work-grid"]', { element(el) { el.setInnerContent(homeCards(projects), { html: true }); } })
    .on('[data-slot="pf-index"]', { element(el) { el.setInnerContent(pfIndex(projects), { html: true }); } })
    .on('[data-slot="pf-cases"]', { element(el) { el.setInnerContent(pfCases(projects), { html: true }); } });
  if (editing) {
    rw = rw
      .on('html', { element(el) { el.setAttribute('data-editing', ''); } })
      .on('head', { element(el) { el.append('<meta name="robots" content="noindex"><script src="/admin/editor.js" defer></script>', { html: true }); } });
  }
  const out = rw.transform(res);
  const headers = new Headers(out.headers);
  headers.delete('etag');
  headers.set('cache-control', editing ? 'no-store' : 'no-cache');
  return new Response(out.body, { status: 200, headers });
}

async function readContent(env, which) {
  if (!env.CONTENT) return null;
  if (which === 'draft') {
    const d = await env.CONTENT.get('content:draft', { type: 'json' });
    if (d) return d;
  }
  return env.CONTENT.get('content:live', { type: 'json' });
}

async function defaultProjects(env, url) {
  const r = await env.ASSETS.fetch(new Request(new URL('/data/portofoliu.json', url)));
  if (!r.ok) return [];
  return (await r.json()).map(cleanProject).filter(Boolean);
}

/* ---------- șabloanele portofoliului (aceeași structură ca în paginile statice) ---------- */
const ARROW = '<span class="arr" aria-hidden="true"><svg><use href="#i-arrow"/></svg><svg><use href="#i-arrow"/></svg></span>';
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = i => String(i).padStart(2, '0');
const typeLine = p => [p.kind, p.field].filter(Boolean).map(esc).join(' · ');

function player(p) {
  const poster = p.poster ? ` poster="${esc(p.poster)}"` : '';
  const dur = p.duration ? `, ${esc(p.duration)}` : '';
  return `<div class="player" data-player>
          <video preload="none" playsinline${poster} src="${esc(p.video)}" aria-label="Prezentarea video a proiectului ${esc(p.name)}"></video>
          <button class="play" type="button" aria-label="Pornește prezentarea video ${esc(p.name)}${dur}"><span class="play-ico" aria-hidden="true"></span><span class="play-time" aria-hidden="true">${esc(p.duration)}</span></button>
        </div>`;
}

function homeCards(projects) {
  return '\n' + projects.slice(0, 4).map((p, i) => `      <li class="work-item" data-reveal style="--d:${i % 2 * 120}" data-pid="${esc(p.id)}">
        <div class="work-frame">
        ${player(p)}
        </div>
        <div class="work-meta">
          <span class="work-num" aria-hidden="true">${num(i + 1)}</span>
          <div>
            <p class="work-type">${typeLine(p)}</p>
            <h3 class="work-name">${esc(p.name)}</h3>
            <p class="work-desc">${esc(p.short)}</p>
            <a class="work-link link-u" href="portofoliu.html#${esc(p.id)}">Detalii despre proiect</a>
          </div>
        </div>
      </li>`).join('\n') + '\n    ';
}

function pfIndex(projects) {
  return '\n' + projects.map((p, i) =>
    `        <li data-pid="${esc(p.id)}"><a href="#${esc(p.id)}"><span class="n">${num(i + 1)}</span><span class="t">${esc(p.name)}</span><span class="k">${esc(p.kind)}</span></a></li>`
  ).join('\n') + '\n      ';
}

function pfCases(projects) {
  return '\n' + projects.map((p, k) => {
    const i = k + 1;
    const feats = p.features.map(f => `              <li>${esc(f)}</li>`).join('\n');
    const inc = p.features.length ? `
        <div class="case-inc">
          <p class="inc-label">Ce include</p>
          <ul class="case-list">
${feats}
          </ul>
        </div>` : '';
    const facts = [['Tip', p.kind], ['Limbi', p.lang], ['Video', p.duration]].filter(f => f[1])
      .map(([t, v]) => `          <div><dt>${t}</dt><dd>${esc(v)}</dd></div>`).join('\n');
    const link = p.link ? `\n            <a class="btn btn--ghost magnetic case-link" href="${esc(p.link)}" target="_blank" rel="noopener">Vezi site-ul ${ARROW}</a>` : '';
    return `<section class="case${i % 2 === 0 ? ' case--alt' : ''}" id="${esc(p.id)}" aria-labelledby="c${i}-name" data-pid="${esc(p.id)}">
  <div class="wrap">
    <header class="case-head">
      <span class="case-num" aria-hidden="true">${num(i)}</span>
      <div>
        <p class="case-type">${typeLine(p)}</p>
        <h2 class="case-name" id="c${i}-name" data-reveal="split">${esc(p.name)}</h2>${p.tagline ? `
        <p class="case-tag">${esc(p.tagline)}</p>` : ''}
      </div>
    </header>
    <div class="case-body">
      <div class="case-media" data-reveal>
        <div class="work-frame">
        ${player(p)}
        </div>
      </div>
      <div class="case-info" data-reveal style="--d:120">
        <p class="case-about">${esc(p.about)}</p>${inc}
        <dl class="case-facts">
${facts}
        </dl>${link}
      </div>
    </div>
  </div>
</section>`;
  }).join('\n') + '\n';
}

/* =============================== API =============================== */

async function api(request, env, url, ctx) {
  const path = url.pathname, method = request.method;

  // CSRF: orice cerere care schimbă ceva trebuie să vină de pe același site și să poarte antetul panoului
  if (method !== 'GET' && method !== 'HEAD') {
    if (!sameOrigin(request, url) || request.headers.get('x-weboo') !== '1') return json({ error: 'Cerere respinsă.' }, 403);
  } else if (path !== '/api/session' && path !== '/api/content') {
    return json({ error: 'Metodă nepermisă.' }, 405);
  }

  if (path === '/api/session') {
    const admin = await isAdmin(request, env);
    return json({ configured: !!env.ADMIN_PASSWORD, storage: !!env.CONTENT, admin, weak: admin ? String(env.ADMIN_PASSWORD).length < 12 : undefined });
  }
  if (path === '/api/login' && method === 'POST') {
    if (!env.ADMIN_PASSWORD) return json({ error: 'Parola panoului nu este setată încă în Cloudflare.', code: 'no-password' }, 503);
    if (!env.CONTENT) return json({ error: 'Spațiul de stocare (KV) nu este conectat la site.', code: 'no-storage' }, 503);
    if (!isJson(request)) return json({ error: 'Cerere respinsă.' }, 415);
    // cel mult 5 încercări pe minut de pe aceeași adresă și 30 pe minut în total
    if (env.LOGIN_LIMIT && env.LOGIN_LIMIT_ALL) {
      const ip = request.headers.get('cf-connecting-ip') || 'necunoscut';
      const [one, all] = await Promise.all([env.LOGIN_LIMIT.limit({ key: 'login:' + ip }), env.LOGIN_LIMIT_ALL.limit({ key: 'login:toate' })]);
      if (!one.success || !all.success) return json({ error: 'Prea multe încercări. Așteaptă un minut și încearcă din nou.', code: 'rate' }, 429, { 'retry-after': '60' });
    }
    const body = await readJSON(request, 2000).catch(() => ({}));
    const pw = typeof body.password === 'string' ? body.password : '';
    const ok = pw.length > 0 && pw.length <= 200 && await samePassword(pw, env.ADMIN_PASSWORD);
    if (!ok) {
      await new Promise(r => setTimeout(r, 900)); // încetinește încercările de ghicire
      return json({ error: 'Parola nu este corectă.' }, 401);
    }
    const cookie = await createSession(env, request);
    return json({ ok: true }, 200, { 'set-cookie': cookie });
  }
  if (path === '/api/logout' && method === 'POST') {
    const sid = await sessionId(request, env);
    if (sid && env.CONTENT) await env.CONTENT.delete('sess:' + sid);
    return json({ ok: true }, 200, { 'set-cookie': `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0` });
  }

  // tot ce urmează cere autentificare
  if (!(await isAdmin(request, env))) return json({ error: 'Sesiunea a expirat. Intră din nou cu parola.', code: 'auth' }, 401);
  if (!env.CONTENT) return json({ error: 'Spațiul de stocare (KV) nu este conectat la site.', code: 'no-storage' }, 503);

  if (path === '/api/logout-all' && method === 'POST') {
    let cursor;
    do {
      const pg = await env.CONTENT.list({ prefix: 'sess:', cursor });
      await Promise.all(pg.keys.map(k => env.CONTENT.delete(k.name)));
      cursor = pg.list_complete ? null : pg.cursor;
    } while (cursor);
    return json({ ok: true }, 200, { 'set-cookie': `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0` });
  }

  if (path === '/api/content' && method === 'GET') {
    const [draft, live, defaults] = await Promise.all([
      env.CONTENT.get('content:draft', { type: 'json' }),
      env.CONTENT.get('content:live', { type: 'json' }),
      defaultProjects(env, url)
    ]);
    return json({ draft, live, defaults });
  }
  if (path === '/api/draft' && method === 'PUT') {
    if (!isJson(request)) return json({ error: 'Cerere respinsă.' }, 415);
    const body = await readJSON(request, 600000);
    const clean = cleanContent(body);
    clean.updatedAt = Date.now();
    await env.CONTENT.put('content:draft', JSON.stringify(clean));
    return json({ ok: true, updatedAt: clean.updatedAt, content: clean });
  }
  if (path === '/api/publish' && method === 'POST') {
    const draft = await env.CONTENT.get('content:draft', { type: 'json' });
    if (!draft) return json({ error: 'Nu există modificări de publicat.' }, 400);
    draft.publishedAt = Date.now();
    await env.CONTENT.put('content:live', JSON.stringify(draft));
    await env.CONTENT.put('content:draft', JSON.stringify(draft));
    ctx.waitUntil(cleanupMedia(env, draft).catch(e => console.error('curățare', e)));
    return json({ ok: true, publishedAt: draft.publishedAt });
  }
  if (path === '/api/discard' && method === 'POST') {
    const live = await env.CONTENT.get('content:live', { type: 'json' });
    if (live) await env.CONTENT.put('content:draft', JSON.stringify(live));
    else await env.CONTENT.delete('content:draft');
    return json({ ok: true });
  }

  // ---- încărcarea videoclipurilor: start → bucăți de 8 MB → gata
  if (path === '/api/video' && method === 'POST') {
    if (!isJson(request)) return json({ error: 'Cerere respinsă.' }, 415);
    const { size, type } = await readJSON(request, 2000);
    if (!Number.isInteger(size) || size <= 0) return json({ error: 'Fișier gol.' }, 400);
    if (size > MAX_VIDEO) return json({ error: `Videoclipul are peste ${MAX_VIDEO / 1048576} MB. Micșorează-l și încearcă din nou.` }, 400);
    if (type != null && (typeof type !== 'string' || (type && !/^video\/[a-z0-9.+-]{1,40}$/i.test(type)))) return json({ error: 'Fișierul ales nu este un videoclip.' }, 400);
    const id = newId('v');
    const meta = { size, type: type === 'video/webm' ? type : 'video/mp4', chunk: CHUNK, chunks: Math.ceil(size / CHUNK), done: false, created: Date.now() };
    await env.CONTENT.put(`vid:${id}:meta`, JSON.stringify(meta), { metadata: { created: meta.created } });
    return json({ id, chunk: CHUNK, chunks: meta.chunks });
  }
  let m;
  if ((m = path.match(/^\/api\/video\/([a-z0-9]{6,40})\/(\d{1,3})$/)) && method === 'PUT') {
    const [, id, nStr] = m, n = Number(nStr);
    const meta = await env.CONTENT.get(`vid:${id}:meta`, { type: 'json' });
    if (!meta || meta.done) return json({ error: 'Încărcarea nu mai este activă.' }, 409);
    if (n >= meta.chunks) return json({ error: 'Bucată în plus.' }, 400);
    const expected = n === meta.chunks - 1 ? meta.size - n * meta.chunk : meta.chunk;
    const buf = await request.arrayBuffer();
    if (buf.byteLength !== expected) return json({ error: 'O parte din fișier nu a ajuns întreagă. Încearcă din nou.' }, 400);
    if (n === 0 && !looksLikeVideo(new Uint8Array(buf, 0, Math.min(16, buf.byteLength)))) {
      await env.CONTENT.delete(`vid:${id}:meta`);
      return json({ error: 'Fișierul nu este un videoclip valid.' }, 400);
    }
    await env.CONTENT.put(`vid:${id}:${n}`, buf, { metadata: { created: meta.created } });
    return json({ ok: true });
  }
  if ((m = path.match(/^\/api\/video\/([a-z0-9]{6,40})\/gata$/)) && method === 'POST') {
    const id = m[1];
    const meta = await env.CONTENT.get(`vid:${id}:meta`, { type: 'json' });
    if (!meta) return json({ error: 'Încărcarea nu a fost găsită.' }, 404);
    const listed = await env.CONTENT.list({ prefix: `vid:${id}:` });
    const parts = listed.keys.filter(k => /:\d+$/.test(k.name)).length;
    if (parts !== meta.chunks) return json({ error: 'Videoclipul nu s-a încărcat complet. Încearcă din nou.' }, 400);
    meta.done = true;
    await env.CONTENT.put(`vid:${id}:meta`, JSON.stringify(meta), { metadata: { created: meta.created } });
    return json({ ok: true, src: `/v/${id}.mp4` });
  }
  if (path === '/api/poster' && method === 'POST') { // coperte și fotografii (JPEG)
    if (Number(request.headers.get('content-length') || 0) > MAX_POSTER) return json({ error: 'Imaginea este prea mare.' }, 413);
    const buf = await request.arrayBuffer();
    if (!buf.byteLength || buf.byteLength > MAX_POSTER) return json({ error: 'Coperta nu este validă.' }, 400);
    const b = new Uint8Array(buf, 0, 3);
    if (!(b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff)) return json({ error: 'Coperta trebuie să fie o imagine JPEG.' }, 400);
    const id = newId('c');
    await env.CONTENT.put(`img:${id}`, buf, { metadata: { created: Date.now() } });
    return json({ ok: true, src: `/v/${id}.jpg` });
  }

  return json({ error: 'Nu există.' }, 404);
}

/* ---------- curățarea fișierelor care nu mai sunt folosite (după publicare) ---------- */
function usedIds(...contents) {
  const used = new Set();
  for (const c of contents) {
    const srcs = Object.values((c && c.images) || {});
    for (const p of (c && c.projects) || []) srcs.push(p.video, p.poster);
    for (const src of srcs) { const mm = /^\/v\/([a-z0-9]+)\./.exec(src || ''); if (mm) used.add(mm[1]); }
  }
  return used;
}

async function cleanupMedia(env, current) {
  const used = usedIds(current);
  const oldEnough = Date.now() - 6 * 3600 * 1000; // nu atinge încărcările din ultimele 6 ore
  for (const prefix of ['vid:', 'img:']) {
    let cursor;
    do {
      const page = await env.CONTENT.list({ prefix, cursor });
      for (const k of page.keys) {
        const id = k.name.split(':')[1];
        const created = (k.metadata && k.metadata.created) || 0;
        if (!used.has(id) && created && created < oldEnough) await env.CONTENT.delete(k.name);
      }
      cursor = page.list_complete ? null : page.cursor;
    } while (cursor);
  }
}

/* =============================== videoclipuri și coperte =============================== */

async function mediaAllowed(env, request, id) {
  const live = await env.CONTENT.get('content:live', { type: 'json', cacheTtl: 30 });
  if (usedIds(live).has(id)) return true; // publicat: îl vede oricine
  return isAdmin(request, env);           // ciornă: doar adminul
}

async function media(request, env, path, ctx) {
  if (!env.CONTENT) return new Response('Nu există', { status: 404 });
  const idm = /^\/v\/([a-z0-9]{6,40})\.(jpg|mp4)$/.exec(path);
  if (!idm || !(await mediaAllowed(env, request, idm[1]))) return new Response('Nu există', { status: 404 });
  let m = /^\/v\/([a-z0-9]{6,40})\.jpg$/.exec(path);
  if (m) {
    const img = await env.CONTENT.get(`img:${m[1]}`, { type: 'arrayBuffer', cacheTtl: 86400 });
    if (!img) return new Response('Nu există', { status: 404 });
    return new Response(img, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=31536000, immutable' } });
  }
  m = /^\/v\/([a-z0-9]{6,40})\.mp4$/.exec(path);
  if (!m) return new Response('Nu există', { status: 404 });
  const id = m[1];
  const meta = await env.CONTENT.get(`vid:${id}:meta`, { type: 'json', cacheTtl: 300 });
  if (!meta || !meta.done) return new Response('Nu există', { status: 404 });

  const size = meta.size, C = meta.chunk;
  const headers = { 'content-type': meta.type || 'video/mp4', 'accept-ranges': 'bytes', 'cache-control': 'public, max-age=31536000, immutable' };
  let start = 0, end = size - 1, partial = false;
  const range = request.headers.get('range');
  if (range) {
    const r = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (!r || (r[1] === '' && r[2] === '')) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } });
    if (r[1] === '') start = Math.max(0, size - Number(r[2]));
    else { start = Number(r[1]); if (r[2] !== '') end = Math.min(Number(r[2]), size - 1); }
    if (start >= size || start > end) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } });
    partial = true;
    if (r[2] === '') end = Math.min(end, start + C - 1); // pentru „de aici până la capăt” trimitem cel mult 8 MB; browserul cere restul singur
  }
  const len = end - start + 1;
  headers['content-length'] = String(len);
  if (partial) headers['content-range'] = `bytes ${start}-${end}/${size}`;
  if (request.method === 'HEAD') return new Response(null, { status: partial ? 206 : 200, headers });

  const { readable, writable } = new FixedLengthStream(len);
  const first = Math.floor(start / C), last = Math.floor(end / C);
  ctx.waitUntil((async () => {
    const w = writable.getWriter();
    try {
      for (let n = first; n <= last; n++) {
        const buf = await env.CONTENT.get(`vid:${id}:${n}`, { type: 'arrayBuffer', cacheTtl: 86400 });
        if (!buf) throw new Error('lipsește o bucată din videoclip');
        const s = n === first ? start - n * C : 0;
        const e = n === last ? end - n * C + 1 : buf.byteLength;
        await w.write(new Uint8Array(buf, s, e - s));
      }
      await w.close();
    } catch (err) {
      console.error(err);
      await w.abort(err).catch(() => {});
    }
  })());
  return new Response(readable, { status: partial ? 206 : 200, headers });
}

/* =============================== curățarea datelor =============================== */

// păstrează doar textul și formatările simple ale site-ului (accentul italic „expr”, linie nouă, îngroșat)
function cleanHtml(input) {
  // spațiile speciale puse de browser în timpul scrierii devin spații obișnuite
  const s = String(input).slice(0, 6000).replace(/<!--[\s\S]*?-->/g, '').replace(/&nbsp;|\u00a0/g, ' ').replace(/ {2,}/g, ' ');
  const stack = [];
  let out = s.replace(/<(\/?)([a-zA-Z][a-zA-Z0-9]*)([^>]*)>/g, (all, close, tagName, attrs) => {
    const tag = tagName.toLowerCase();
    if (tag === 'br') return close ? '' : '<br>';
    if (!['span', 'em', 'strong', 'b', 'i', 'small'].includes(tag)) return '';
    if (close) {
      const at = stack.lastIndexOf(tag);
      if (at === -1) return '';
      const closing = stack.splice(at).reverse().map(t => `</${t}>`).join('');
      return closing;
    }
    stack.push(tag);
    if (tag === 'span') {
      const c = /class\s*=\s*["']([^"']*)["']/i.exec(attrs);
      const keep = c ? c[1].split(/\s+/).filter(x => ['expr', 'amp', 'archdot'].includes(x)) : [];
      return keep.length ? `<span class="${keep.join(' ')}">` : '<span>';
    }
    return `<${tag}>`;
  });
  out = out.replace(/<(?!\/?(span|em|strong|b|i|small|br)\b)/g, '&lt;');
  return out + stack.reverse().map(t => `</${t}>`).join('');
}

const str = (v, n) => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '';

function slug(s) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
}

function cleanProject(p) {
  if (!p || typeof p !== 'object') return null;
  const video = str(p.video, 200);
  if (!VIDEO_SRC.test(video)) return null;
  const poster = str(p.poster, 200);
  const link = str(p.link, 300);
  const name = str(p.name, 120) || 'Proiect nou';
  return {
    id: slug(str(p.id, 60)) || slug(name) || newId('p'),
    name,
    kind: str(p.kind, 80),
    field: str(p.field, 120),
    tagline: str(p.tagline, 200),
    short: str(p.short, 700),
    about: str(p.about, 2500),
    features: Array.isArray(p.features) ? p.features.map(f => str(f, 400)).filter(Boolean).slice(0, 24) : [],
    lang: str(p.lang, 80),
    duration: /^\d{1,2}:\d{2}$/.test(str(p.duration, 6)) ? str(p.duration, 6) : '',
    video,
    poster: POSTER_SRC.test(poster) ? poster : '',
    link: /^https:\/\/[^\s"'<>]+$/.test(link) ? link : ''
  };
}

function cleanContent(b) {
  const texts = {};
  if (b && b.texts && typeof b.texts === 'object') {
    for (const [k, v] of Object.entries(b.texts)) if (/^[a-z]\d{3}$/.test(k) && typeof v === 'string') texts[k] = cleanHtml(v);
  }
  let projects = null;
  if (b && Array.isArray(b.projects)) {
    const seen = new Set();
    projects = b.projects.slice(0, 60).map(cleanProject).filter(Boolean).map(p => {
      let id = RESERVED_IDS.has(p.id) ? p.id + '-proiect' : p.id, n = 2;
      while (seen.has(id)) id = `${p.id}-${n++}`;
      seen.add(id);
      return { ...p, id };
    });
  }
  const images = {};
  if (b && b.images && typeof b.images === 'object') {
    for (const [k, v] of Object.entries(b.images)) if (/^[a-z0-9-]{1,30}$/.test(k) && typeof v === 'string' && /^\/v\/[a-z0-9]{6,40}\.jpg$/.test(v)) images[k] = v;
  }
  return { texts, projects, images };
}

/* =============================== autentificare =============================== */

async function hmacKey(env) {
  return crypto.subtle.importKey('raw', enc.encode('weboo-admin:' + env.ADMIN_PASSWORD), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

// Sesiunea: un identificator aleator de 256 de biți, păstrat în KV (se poate anula la ieșire) și semnat cu o cheie
// derivată din parolă (dacă parola se schimbă în Cloudflare, toate sesiunile devin invalide).
async function createSession(env, request) {
  const sid = b64u(crypto.getRandomValues(new Uint8Array(32)));
  const now = Date.now();
  await env.CONTENT.put('sess:' + sid, JSON.stringify({ created: now, exp: now + SESSION_DAYS * 86400000, ua: (request.headers.get('user-agent') || '').slice(0, 120) }), { expirationTtl: SESSION_DAYS * 86400 });
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(env), enc.encode(sid));
  return `${COOKIE}=${sid}.${b64u(sig)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_DAYS * 86400}`;
}

const sessionCache = new WeakMap();
async function sessionId(request, env) {
  if (!env.ADMIN_PASSWORD) return null;
  const m = new RegExp(`(?:^|;\\s*)${COOKIE.replace(/[$]/g, '\\$&')}=([A-Za-z0-9_-]{43})\\.([A-Za-z0-9_-]{43})(?:;|$)`).exec(request.headers.get('cookie') || '');
  if (!m) return null;
  try {
    const b64 = m[2].replace(/-/g, '+').replace(/_/g, '/') + '=';
    const bytes = Uint8Array.from(atob(b64), ch => ch.charCodeAt(0));
    return (await crypto.subtle.verify('HMAC', await hmacKey(env), bytes, enc.encode(m[1]))) ? m[1] : null;
  } catch { return null; }
}

async function isAdmin(request, env) {
  if (sessionCache.has(request)) return sessionCache.get(request);
  let ok = false;
  const sid = env.CONTENT ? await sessionId(request, env) : null;
  if (sid) {
    const s = await env.CONTENT.get('sess:' + sid, { type: 'json' });
    ok = !!(s && s.exp > Date.now());
  }
  sessionCache.set(request, ok);
  return ok;
}

async function samePassword(a, b) {
  const [x, y] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(a)), crypto.subtle.digest('SHA-256', enc.encode(b))]);
  return crypto.subtle.timingSafeEqual(x, y);
}

/* =============================== utilitare =============================== */

function newId(prefix) {
  const r = crypto.getRandomValues(new Uint8Array(8));
  return prefix + Date.now().toString(36) + Array.from(r, x => (x % 36).toString(36)).join('');
}

async function readJSON(request, max) {
  const text = await request.text();
  if (text.length > max) throw new Error('prea mare');
  return JSON.parse(text);
}

// același site: antetul Origin (sau Sec-Fetch-Site) trebuie să corespundă adresei site-ului
function sameOrigin(request, url) {
  const origin = request.headers.get('origin');
  if (origin) return origin === url.origin;
  const site = request.headers.get('sec-fetch-site');
  return site === 'same-origin';
}

const isJson = request => /^application\/json\b/i.test(request.headers.get('content-type') || '');

// MP4/MOV/3GP (ftyp, moov…), WebM/MKV (EBML) sau AVI (RIFF…AVI)
function looksLikeVideo(b) {
  const tag = String.fromCharCode(...b.slice(4, 8));
  if (['ftyp', 'moov', 'mdat', 'wide', 'free', 'skip', 'pnot'].includes(tag)) return true;
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return true;
  return String.fromCharCode(...b.slice(0, 4)) === 'RIFF' && String.fromCharCode(...b.slice(8, 12)) === 'AVI ';
}

// antetele de securitate puse pe orice răspuns al serverului
function securityHeaders(local) {
  const csp = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    "connect-src 'self'",
    "worker-src 'self' blob:",
    "frame-src 'self'",
    "frame-ancestors 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'"
  ];
  if (!local) csp.push('upgrade-insecure-requests');
  return {
    'content-security-policy': csp.join('; '),
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'SAMEORIGIN',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    'cross-origin-opener-policy': 'same-origin',
    'strict-transport-security': 'max-age=31536000'
  };
}

function secure(res, local) {
  const r = new Response(res.body, res);
  for (const [k, v] of Object.entries(securityHeaders(local))) r.headers.set(k, v);
  return r;
}

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra } });
}

function withHeaders(res, extra) {
  const r = new Response(res.body, res);
  for (const [k, v] of Object.entries(extra)) r.headers.set(k, v);
  return r;
}
