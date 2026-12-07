/* WeBoo — panoul de administrare (JavaScript simplu, fără biblioteci).
   Pagina site-ului se deschide într-un cadru în modul editare (editor.js). Textele și proiectele
   se salvează automat ca ciornă; vizitatorii le văd după „Publică”. */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = i => String(i).padStart(2, '0');
  const abs = src => !src ? '' : (src.startsWith('/') ? src : '/' + src);
  const plain = html => { const d = document.createElement('div'); d.innerHTML = html; return d.textContent.replace(/\s+/g, ' ').trim(); };
  const clone = o => JSON.parse(JSON.stringify(o));
  const fmtDur = d => { const t = Math.max(1, Math.round(d || 0)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
  const slug = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50);
  const KINDS = ['Site de prezentare', 'Magazin online', 'Aplicație web', 'Landing page', 'Portofoliu', 'Blog'];
  const MAX_MB = 120;

  const S = {
    draft: { texts: {}, projects: [], images: {} }, live: { texts: {}, projects: [], images: {} }, defaults: [],
    ver: 0, savedVer: 0, saveError: false,
    page: 'acasa', device: 'desktop', tab: 'texte', open: null,
    history: [], lastKey: null, pendingSnap: null, focusAfterLoad: null
  };

  /* ================= server ================= */
  async function api(method, url, body) {
    const opts = { method, headers: { 'x-weboo': '1' }, credentials: 'same-origin' };
    if (body !== undefined) { opts.headers['content-type'] = 'application/json'; opts.body = JSON.stringify(body); }
    let res;
    try { res = await fetch(url, opts); } catch { throw new Error('Nu există conexiune la internet. Încearcă din nou.'); }
    let data = {};
    try { data = await res.json(); } catch {}
    if (res.status === 401 && data.code === 'auth') { showGate(data.error); throw new Error(data.error); }
    if (!res.ok) throw new Error(data.error || 'Ceva nu a mers. Încearcă din nou.');
    return data;
  }

  function sendBlob(method, url, blob, onProgress) {
    return new Promise((resolve, reject) => {
      const x = new XMLHttpRequest();
      x.open(method, url);
      x.setRequestHeader('x-weboo', '1');
      x.setRequestHeader('content-type', blob.type || 'application/octet-stream');
      if (onProgress) x.upload.onprogress = e => onProgress(e.loaded);
      x.onload = () => {
        let data = {};
        try { data = JSON.parse(x.responseText); } catch {}
        if (x.status >= 200 && x.status < 300) resolve(data);
        else reject(new Error(data.error || 'Încărcarea nu a reușit.'));
      };
      x.onerror = () => reject(new Error('Conexiunea s-a întrerupt în timpul încărcării.'));
      x.send(blob);
    });
  }

  /* ================= intrare ================= */
  async function start() {
    let s;
    try { s = await (await fetch('/api/session', { credentials: 'same-origin' })).json(); }
    catch { s = { configured: true, admin: false }; }
    $('#boot').hidden = true;
    if (!s.configured) { $('#gate').hidden = false; $('#login').hidden = true; $('#setup').hidden = false; return; }
    if (!s.storage) {
      $('#gate').hidden = false; $('#login').hidden = true; $('#setup').hidden = false;
      $('#setup h1').textContent = 'Lipsește spațiul de stocare';
      $('#setup-lead').textContent = 'Site-ul nu are încă legat spațiul în care se păstrează textele și videoclipurile (Cloudflare KV, legătura CONTENT). Republică proiectul în Cloudflare sau scrie-mi și te ajut.';
      $('#setup-steps').hidden = true;
      return;
    }
    if (!s.admin) { showGate(); return; }
    $('#weak-pw').hidden = !s.weak;
    await boot();
  }

  function showGate(msg) {
    $('#app').hidden = true;
    $('#gate').hidden = false; $('#login').hidden = false; $('#setup').hidden = true;
    $('#login-err').textContent = msg || '';
    setTimeout(() => $('#pw').focus(), 50);
  }

  $('#pw-toggle').addEventListener('click', e => {
    const show = $('#pw').type === 'password';
    $('#pw').type = show ? 'text' : 'password';
    e.currentTarget.textContent = show ? 'Ascunde' : 'Arată';
    e.currentTarget.setAttribute('aria-pressed', String(show));
  });

  $('#login-form').addEventListener('submit', async e => {
    e.preventDefault();
    const pw = $('#pw').value;
    if (!pw) { $('#login-err').textContent = 'Scrie parola.'; return; }
    const btn = $('#login-btn');
    btn.disabled = true; btn.textContent = 'Se verifică…'; $('#login-err').textContent = '';
    try {
      const r = await fetch('/api/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-weboo': '1' }, body: JSON.stringify({ password: pw }), credentials: 'same-origin' });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Nu am putut verifica parola.');
      $('#pw').value = '';
      $('#gate').hidden = true;
      try { const st = await (await fetch('/api/session', { credentials: 'same-origin' })).json(); $('#weak-pw').hidden = !st.weak; } catch {}
      await boot();
    } catch (err) {
      $('#login-err').textContent = err.message;
    } finally { btn.disabled = false; btn.textContent = 'Intră'; }
  });

  async function boot() {
    const d = await api('GET', '/api/content');
    S.defaults = d.defaults || [];
    const base = c => ({ texts: (c && c.texts) || {}, projects: (c && Array.isArray(c.projects)) ? c.projects : clone(S.defaults), images: (c && c.images) || {} });
    S.live = base(d.live);
    S.draft = base(d.draft || d.live);
    S.ver = S.savedVer = 0; S.history = []; S.open = null;
    $('#app').hidden = false;
    renderTexts(); renderProjects(); showPhoto(); setTab(S.tab); updateStatus();
    loadFrame();
  }

  /* ================= ciornă, salvare, publicare ================= */
  let saveTimer = 0, saving = null;
  const isUnpublished = () => JSON.stringify(S.draft) !== JSON.stringify(S.live);

  function snapshot() {
    S.history.push(JSON.stringify(S.draft));
    if (S.history.length > 60) S.history.shift();
  }
  function changed({ reload = false } = {}) {
    S.ver++;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => saveNow().then(() => { if (reload) loadFrame(); }).catch(() => {}), reload ? 250 : 700);
    updateStatus();
  }
  async function saveNow() {
    clearTimeout(saveTimer);
    while (saving) await saving.catch(() => {});
    if (S.ver === S.savedVer) return;
    const v = S.ver;
    const body = clone({ texts: S.draft.texts, projects: S.draft.projects, images: S.draft.images || {} });
    saving = api('PUT', '/api/draft', body);
    updateStatus();
    try {
      await saving;
      S.savedVer = Math.max(S.savedVer, v); S.saveError = false;
    } catch (err) {
      if (!S.saveError) toast(err.message);
      S.saveError = true;
      saveTimer = setTimeout(() => saveNow().catch(() => {}), 5000);
      throw err;
    } finally { saving = null; updateStatus(); }
    if (S.ver !== S.savedVer) return saveNow();
  }
  async function flush() { while (S.ver !== S.savedVer) await saveNow(); }

  function updateStatus() {
    const st = $('#status'), t = $('span', st);
    const busy = !!saving || S.ver !== S.savedVer;
    const unpub = isUnpublished();
    st.className = 'status' + (S.saveError ? ' is-error' : busy ? ' is-saving' : unpub ? ' is-draft' : '');
    t.textContent = S.saveError ? 'Nu s-a putut salva, reîncerc…' : busy ? 'Se salvează…' : unpub ? 'Ciornă salvată, nepublicată' : 'Totul e publicat';
    $('#publish').disabled = !unpub;
    $('#publish').classList.toggle('has-dot', unpub);
    $('#undo').disabled = $('#undo-m').disabled = !S.history.length;
  }

  $('#publish').addEventListener('click', async () => {
    const btn = $('#publish');
    btn.disabled = true; btn.textContent = 'Se publică…';
    try {
      await flush();
      await api('POST', '/api/publish');
      S.live = clone(S.draft);
      toast('Gata! Modificările sunt acum pe site.');
    } catch (err) { toast(err.message); }
    finally { btn.textContent = 'Publică'; updateStatus(); }
  });

  function undo() {
    const prev = S.history.pop();
    if (!prev) return;
    S.draft = JSON.parse(prev);
    S.lastKey = null; S.pendingSnap = null;
    if (S.open && !S.draft.projects.some(p => p.id === S.open)) S.open = null;
    renderTexts(); renderProjects(); if (S.open) renderDetail(); endCrop();
    changed({ reload: true });
    toast('Am anulat ultima modificare.');
  }
  $('#undo').addEventListener('click', undo);
  $('#undo-m').addEventListener('click', undo);

  $('#discard').addEventListener('click', async () => {
    closeMenu();
    if (!isUnpublished()) { toast('Nu ai modificări nepublicate.'); return; }
    if (!(await ask('Renunți la modificări?', 'Textele și proiectele revin la ce este acum publicat pe site. Nu se poate anula.', 'Da, renunță'))) return;
    try { clearTimeout(saveTimer); await api('POST', '/api/discard'); await boot(); toast('Am revenit la versiunea publicată.'); }
    catch (err) { toast(err.message); }
  });
  $('#logout').addEventListener('click', async () => {
    closeMenu();
    try { await flush(); } catch {}
    await fetch('/api/logout', { method: 'POST', headers: { 'x-weboo': '1' }, credentials: 'same-origin' }).catch(() => {});
    location.reload();
  });
  $('#logout-all').addEventListener('click', async () => {
    closeMenu();
    if (!(await ask('Ieși de pe toate dispozitivele?', 'Toate sesiunile deschise (telefon, calculator) se închid. Va trebui să intri din nou cu parola.', 'Da, ieși peste tot'))) return;
    try { await flush(); } catch {}
    try { await api('POST', '/api/logout-all'); } catch {}
    location.reload();
  });
  $('#reload-btn').addEventListener('click', () => location.reload());
  addEventListener('beforeunload', e => { if (S.ver !== S.savedVer) { e.preventDefault(); e.returnValue = ''; } });

  /* ================= meniu, file, pagină, dispozitiv ================= */
  const menuBtn = $('#menu-btn'), menuPop = $('#menu-pop');
  function closeMenu() { menuPop.hidden = true; menuBtn.setAttribute('aria-expanded', 'false'); }
  menuBtn.addEventListener('click', e => { e.stopPropagation(); const open = menuPop.hidden; menuPop.hidden = !open; menuBtn.setAttribute('aria-expanded', String(open)); });
  document.addEventListener('click', e => { if (!menuPop.hidden && !e.target.closest('.menu')) closeMenu(); });

  function setTab(tab) {
    S.tab = tab;
    $$('.tabs [data-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
    $('#panel-texte').hidden = tab !== 'texte';
    $('#panel-foto').hidden = tab !== 'foto';
    $('#panel-video').hidden = tab !== 'video';
    if (tab === 'foto') showPhoto();
  }
  $$('.tabs [data-tab]').forEach(b => b.addEventListener('click', () => setTab(b.dataset.tab)));
  const side = $('#side');
  function openSheet(tab) { setTab(tab); side.classList.add('is-open'); }
  $$('.dock [data-open]').forEach(b => b.addEventListener('click', () => openSheet(b.dataset.open)));
  $('#sheet-close').addEventListener('click', () => side.classList.remove('is-open'));

  function setPage(page) {
    if (page === S.page) return;
    S.page = page;
    $$('#seg-page button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.page === page)));
    loadFrame();
  }
  $$('#seg-page button').forEach(b => b.addEventListener('click', () => setPage(b.dataset.page)));
  $$('#seg-dev button').forEach(b => b.addEventListener('click', () => {
    S.device = b.dataset.device;
    $$('#seg-dev button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    $('#frame-wrap').classList.toggle('is-phone', S.device === 'phone');
  }));

  /* ================= pagina în modul editare ================= */
  const frame = $('#frame');
  async function loadFrame() {
    $('#frame-load').classList.remove('is-done');
    try { await flush(); } catch {}
    const path = S.page === 'acasa' ? '/' : '/portofoliu';
    frame.src = `${path}?editare=1&t=${Date.now()}`;
  }
  frame.addEventListener('load', () => setTimeout(() => $('#frame-load').classList.add('is-done'), 150));
  const toFrame = msg => { try { frame.contentWindow.postMessage({ wb: 1, ...msg }, location.origin); } catch {} };

  addEventListener('message', e => {
    if (e.origin !== location.origin || !e.data || !e.data.wb || e.source !== frame.contentWindow) return;
    const m = e.data;
    if (m.type === 'ready') {
      $('#frame-load').classList.add('is-done');
      if (!m.editing) toast('Sesiunea a expirat. Reîncarcă pagina și intră din nou.');
      if (S.focusAfterLoad) { toFrame({ type: 'focus', key: S.focusAfterLoad }); S.focusAfterLoad = null; }
      if (S.open) toFrame({ type: 'show', pid: S.open });
    } else if (m.type === 'text') {
      if (typeof m.key !== 'string' || typeof m.html !== 'string') return;
      if (S.lastKey !== m.key) { snapshot(); S.lastKey = m.key; }
      S.draft.texts[m.key] = m.html;
      changed();
      renderTextsSoon();
    } else if (m.type === 'project') {
      if (innerWidth <= 900) openSheet('video'); else setTab('video');
      openProject(m.id, false);
    } else if (m.type === 'image') {
      if (innerWidth <= 900) openSheet('foto'); else setTab('foto');
    } else if (m.type === 'goto') {
      setPage(m.page);
    }
  });

  /* ================= fila Texte ================= */
  let textTimer = 0;
  const renderTextsSoon = () => { clearTimeout(textTimer); textTimer = setTimeout(renderTexts, 400); };
  const pageOfKey = k => k[0] === 'i' ? 'acasa' : k[0] === 'p' ? 'portofoliu' : null;
  function renderTexts() {
    const keys = Object.keys(S.draft.texts).sort();
    $('#tcount').textContent = keys.length;
    $('#tempty').hidden = keys.length > 0;
    $('#tlist').innerHTML = keys.map(k => {
      const where = { acasa: 'Acasă', portofoliu: 'Portofoliu' }[pageOfKey(k)] || 'Ambele pagini';
      return `<li><button type="button" class="tgo" data-key="${esc(k)}"><small>${where}</small><span>${esc(plain(S.draft.texts[k]) || '(gol)')}</span></button><button type="button" class="treset" data-reset="${esc(k)}" title="Pune înapoi textul original">Original</button></li>`;
    }).join('');
  }
  $('#tlist').addEventListener('click', e => {
    const go = e.target.closest('[data-key]'), rs = e.target.closest('[data-reset]');
    if (go) {
      const k = go.dataset.key, pg = pageOfKey(k);
      if (innerWidth <= 900) side.classList.remove('is-open');
      if (pg && pg !== S.page) { S.focusAfterLoad = k; setPage(pg); } else toFrame({ type: 'focus', key: k });
    }
    if (rs) {
      snapshot(); S.lastKey = null;
      delete S.draft.texts[rs.dataset.reset];
      renderTexts();
      changed({ reload: true });
    }
  });

  /* ================= fila Videoclipuri ================= */
  const plist = $('#plist');
  function renderProjects() {
    const ps = S.draft.projects;
    $('#pempty').hidden = ps.length > 0;
    plist.innerHTML = ps.map((p, i) => `
      <li class="pcard${i < 4 ? ' is-home' : ''}" draggable="true" data-i="${i}">
        <span class="pgrip" title="Trage ca să schimbi ordinea"><svg><use href="#ic-grip"/></svg></span>
        <button type="button" class="pmain" data-act="open" data-id="${esc(p.id)}">
          <span class="pthumb" style="${p.poster ? `background-image:url('${esc(abs(p.poster))}')` : ''}">${p.duration ? `<em>${esc(p.duration)}</em>` : ''}</span>
          <span class="ptxt"><small>${num(i + 1)}${i < 4 ? ' · <b>pe prima pagină</b>' : ''}</small><strong>${esc(p.name)}</strong><span>${esc([p.kind, p.field].filter(Boolean).join(' · ') || 'Fără descriere încă')}</span></span>
        </button>
        <span class="pmove">
          <button type="button" data-act="up" data-i="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Mută mai sus"><svg><use href="#ic-up"/></svg></button>
          <button type="button" data-act="down" data-i="${i}" ${i === ps.length - 1 ? 'disabled' : ''} aria-label="Mută mai jos"><svg><use href="#ic-down"/></svg></button>
        </span>
      </li>`).join('');
  }
  function move(from, to) {
    const ps = S.draft.projects;
    if (to < 0 || to >= ps.length || from === to) return;
    snapshot(); S.lastKey = null;
    const [p] = ps.splice(from, 1);
    ps.splice(to, 0, p);
    renderProjects();
    changed({ reload: true });
  }
  plist.addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    if (b.dataset.act === 'open') openProject(b.dataset.id, true);
    if (b.dataset.act === 'up') move(+b.dataset.i, +b.dataset.i - 1);
    if (b.dataset.act === 'down') move(+b.dataset.i, +b.dataset.i + 1);
  });
  let dragFrom = null;
  plist.addEventListener('dragstart', e => { const li = e.target.closest('.pcard'); if (!li) return; dragFrom = +li.dataset.i; li.classList.add('is-drag'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(dragFrom)); });
  plist.addEventListener('dragend', () => { dragFrom = null; $$('.pcard', plist).forEach(li => li.classList.remove('is-drag', 'drop-before', 'drop-after')); });
  plist.addEventListener('dragover', e => {
    if (dragFrom === null) return;
    const li = e.target.closest('.pcard'); if (!li) return;
    e.preventDefault();
    const r = li.getBoundingClientRect(), after = e.clientY > r.top + r.height / 2;
    $$('.pcard', plist).forEach(x => x.classList.remove('drop-before', 'drop-after'));
    li.classList.add(after ? 'drop-after' : 'drop-before');
  });
  plist.addEventListener('drop', e => {
    const li = e.target.closest('.pcard'); if (!li || dragFrom === null) return;
    e.preventDefault();
    const r = li.getBoundingClientRect(), after = e.clientY > r.top + r.height / 2;
    let to = +li.dataset.i + (after ? 1 : 0);
    if (dragFrom < to) to--;
    move(dragFrom, to);
  });

  /* ---------- fișa unui proiect ---------- */
  function openProject(id, scroll) {
    if (!S.draft.projects.some(p => p.id === id)) return;
    S.open = id;
    renderDetail();
    $('#vlist').hidden = true; $('#vdetail').hidden = false;
    $('#panel-video').scrollTop = 0;
    if (scroll) {
      const i = S.draft.projects.findIndex(p => p.id === id);
      if (S.page === 'acasa' && i >= 4) setPage('portofoliu'); else toFrame({ type: 'show', pid: id });
    }
  }
  function closeProject() { S.open = null; $('#vdetail').hidden = true; $('#vlist').hidden = false; renderProjects(); }
  const field = (f, label, p, opts = {}) => {
    const id = 'f-' + f, v = f === 'features' ? (p.features || []).join('\n') : (p[f] || '');
    const input = opts.area
      ? `<textarea id="${id}" data-f="${f}" rows="${opts.rows || 3}" placeholder="${esc(opts.ph || '')}">${esc(v)}</textarea>`
      : `<input id="${id}" data-f="${f}" value="${esc(v)}" placeholder="${esc(opts.ph || '')}"${opts.list ? ` list="${opts.list}"` : ''}${opts.type ? ` type="${opts.type}" inputmode="url"` : ''}>`;
    return `<div class="field"><label for="${id}">${label}</label>${input}${opts.help ? `<small>${opts.help}</small>` : ''}</div>`;
  };
  function renderDetail() {
    const i = S.draft.projects.findIndex(p => p.id === S.open);
    if (i < 0) { closeProject(); return; }
    const p = S.draft.projects[i];
    $('#vdetail').innerHTML = `
      <button type="button" class="back" data-act="back"><svg><use href="#ic-back"/></svg>Toate proiectele</button>
      <h2 class="dhead">${esc(p.name)}</h2>
      <div class="dmedia">
        <div class="dposter" id="dposter" style="${p.poster ? `background-image:url('${esc(abs(p.poster))}')` : ''}"><span>${i < 4 ? 'Pe prima pagină · ' : ''}${esc(p.duration || '')}</span></div>
        <div class="frame-pick" id="frame-pick" hidden>
          <input type="range" id="frame-range" min="0" max="1" step="0.1" value="0" aria-label="Momentul din videoclip pentru copertă">
          <p>Mută cursorul până găsești imaginea potrivită pentru copertă.</p>
          <div class="dactions"><button type="button" class="btn btn--primary btn--sm" data-act="use-frame">Folosește această imagine</button><button type="button" class="btn btn--ghost btn--sm" data-act="cancel-frame">Renunță</button></div>
        </div>
        <div class="dactions" id="media-actions">
          <button type="button" class="btn btn--ghost btn--sm" data-act="pick-frame">Alege coperta din videoclip</button>
          <label class="btn btn--ghost btn--sm">Înlocuiește videoclipul<input type="file" data-act="replace" accept="video/*"></label>
        </div>
      </div>
      <div class="fields">
        ${field('name', 'Numele proiectului', p, { ph: 'De exemplu: Cofetăria Ana' })}
        <div class="two">
          ${field('kind', 'Tipul site-ului', p, { list: 'kinds', ph: 'Site de prezentare' })}
          ${field('lang', 'Limbi', p, { ph: 'Română' })}
        </div>
        ${field('field', 'Domeniul', p, { ph: 'De exemplu: Cofetărie și torturi la comandă' })}
        ${field('short', 'Descrierea scurtă', p, { area: true, rows: 3, help: 'Apare sub videoclip, pe prima pagină.' })}
        ${field('tagline', 'Sloganul', p, { ph: 'O frază scurtă, opțional' })}
        ${field('about', 'Despre proiect', p, { area: true, rows: 5, help: 'Apare pe pagina Portofoliu.' })}
        ${field('features', 'Ce include', p, { area: true, rows: 6, help: 'Scrie fiecare punct pe un rând nou.' })}
        ${field('link', 'Linkul site-ului (opțional)', p, { type: 'url', ph: 'https://…', help: 'Dacă îl completezi, apare butonul „Vezi site-ul”. Lasă gol ca să nu apară.' })}
      </div>
      <datalist id="kinds">${KINDS.map(k => `<option value="${esc(k)}">`).join('')}</datalist>
      <div class="danger" id="danger">
        <button type="button" class="btn btn--ghost btn--sm" data-act="delete">Șterge proiectul</button>
      </div>`;
  }
  const vdetail = $('#vdetail');
  vdetail.addEventListener('focusin', e => { if (e.target.matches('[data-f]')) S.pendingSnap = JSON.stringify(S.draft); });
  vdetail.addEventListener('input', e => {
    const el = e.target.closest('[data-f]'); if (!el) return;
    const p = S.draft.projects.find(x => x.id === S.open); if (!p) return;
    if (S.pendingSnap) { S.history.push(S.pendingSnap); S.pendingSnap = null; S.lastKey = null; }
    const f = el.dataset.f;
    p[f] = f === 'features' ? el.value.split('\n').map(s => s.trim()).filter(Boolean) : el.value;
    if (f === 'name') $('.dhead', vdetail).textContent = el.value || 'Proiect nou';
    changed();
  });
  vdetail.addEventListener('change', e => {
    if (e.target.matches('[data-f]')) { changed({ reload: true }); return; }
    if (e.target.matches('[data-act="replace"]') && e.target.files[0]) {
      const p = S.draft.projects.find(x => x.id === S.open);
      const f = e.target.files[0]; e.target.value = '';
      if (p) queueUpload(f, p.id);
    }
  });
  vdetail.addEventListener('click', async e => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const act = b.dataset.act;
    const p = S.draft.projects.find(x => x.id === S.open);
    if (act === 'back') closeProject();
    if (!p) return;
    if (act === 'delete') {
      if (!(await ask(`Ștergi „${p.name}”?`, 'Proiectul dispare din portofoliu după ce apeși Publică. Poți folosi „Anulează” dacă te răzgândești.', 'Da, șterge'))) return;
      snapshot(); S.lastKey = null;
      S.draft.projects = S.draft.projects.filter(x => x.id !== p.id);
      closeProject();
      changed({ reload: true });
      toast('Proiectul a fost scos din portofoliu.');
    }
    if (act === 'pick-frame') startFramePick(p);
    if (act === 'cancel-frame') stopFramePick();
    if (act === 'use-frame') useFrame(p, b);
  });

  /* ---------- coperta aleasă din videoclip ---------- */
  let pickVideo = null;
  function startFramePick(p) {
    const box = $('#dposter', vdetail);
    stopFramePick();
    pickVideo = document.createElement('video');
    Object.assign(pickVideo, { muted: true, playsInline: true, preload: 'auto', src: abs(p.video) });
    box.appendChild(pickVideo);
    const range = $('#frame-range', vdetail);
    pickVideo.addEventListener('loadedmetadata', () => {
      range.max = String(Math.max(0.1, pickVideo.duration - 0.1));
      range.value = String(Math.min(1.5, pickVideo.duration / 2));
      pickVideo.currentTime = +range.value;
    }, { once: true });
    pickVideo.addEventListener('error', () => { toast('Nu am putut deschide videoclipul.'); stopFramePick(); }, { once: true });
    range.oninput = () => { if (pickVideo) pickVideo.currentTime = +range.value; };
    $('#frame-pick', vdetail).hidden = false; $('#media-actions', vdetail).hidden = true;
  }
  function stopFramePick() {
    if (pickVideo) { pickVideo.removeAttribute('src'); pickVideo.load(); pickVideo.remove(); pickVideo = null; }
    const fp = $('#frame-pick', vdetail), ma = $('#media-actions', vdetail);
    if (fp) fp.hidden = true; if (ma) ma.hidden = false;
  }
  async function useFrame(p, btn) {
    if (!pickVideo || pickVideo.readyState < 2) { toast('Așteaptă să se încarce imaginea.'); return; }
    btn.disabled = true; btn.textContent = 'Se salvează…';
    try {
      const blob = await frameBlob(pickVideo);
      const r = await sendBlob('POST', '/api/poster', blob);
      snapshot(); S.lastKey = null;
      p.poster = r.src;
      stopFramePick(); renderDetail();
      changed({ reload: true });
      toast('Coperta a fost schimbată.');
    } catch (err) { toast(err.message); btn.disabled = false; btn.textContent = 'Folosește această imagine'; }
  }
  function frameBlob(v) {
    const w = Math.min(1280, v.videoWidth || 1280), h = Math.round(w * (v.videoHeight || 720) / (v.videoWidth || 1280));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d').drawImage(v, 0, 0, w, h);
    return new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('Nu am putut face coperta.')), 'image/jpeg', 0.84));
  }

  /* ---------- micșorarea videoclipului direct în browser (MP4 H.264, latura mare de cel mult 1280 px) ---------- */
  const isVideo = f => /^video\//.test(f.type) || /\.(mp4|m4v|mov|webm|3gp|mkv|avi|hevc)$/i.test(f.name);
  let mbLoad = null;
  const loadMB = () => mbLoad || (mbLoad = import('/admin/vendor/mediabunny.min.mjs'));
  async function shrinkVideo(file, onProgress) {
    if (!('VideoEncoder' in window) || !('VideoDecoder' in window)) return null;
    const MB = await loadMB();
    if (!(await MB.canEncodeVideo('avc'))) return null;
    const input = new MB.Input({ source: new MB.BlobSource(file), formats: MB.ALL_FORMATS });
    const target = new MB.BufferTarget();
    const output = new MB.Output({ format: new MB.Mp4OutputFormat({ fastStart: 'in-memory' }), target });
    const conv = await MB.Conversion.init({
      input, output, showWarnings: false,
      video: track => {
        const w = track.displayWidth, h = track.displayHeight, big = Math.max(w, h);
        const k = big > 1280 ? 1280 / big : 1;
        const opts = { codec: 'avc', bitrate: 1800000, keyFrameInterval: 2 };
        if (k < 1) { opts.width = Math.round(w * k / 2) * 2; opts.height = Math.round(h * k / 2) * 2; opts.fit = 'fill'; }
        return opts;
      },
      audio: { codec: 'aac', bitrate: 128000 }
    });
    if (!conv.isValid) return null;
    if (conv.discardedTracks.some(d => d.track.type === 'audio' && d.reason !== 'discarded_by_user')) return null; // nu pierdem sunetul
    conv.onProgress = p => onProgress(p);
    await conv.execute();
    return target.buffer ? new Blob([target.buffer], { type: 'video/mp4' }) : null;
  }

  /* ---------- încărcarea videoclipurilor ---------- */
  function probe(file) {
    return new Promise(resolve => {
      const v = document.createElement('video');
      const url = URL.createObjectURL(file);
      let done = false;
      const finish = (data) => { if (done) return; done = true; clearTimeout(t); v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); resolve(data); };
      const t = setTimeout(() => finish({ duration: v.duration || 0, blob: null }), 12000);
      Object.assign(v, { muted: true, playsInline: true, preload: 'auto' });
      v.addEventListener('loadedmetadata', () => { v.currentTime = Math.min(1.5, Math.max(0, (v.duration || 2) / 3)); }, { once: true });
      v.addEventListener('seeked', async () => { let blob = null; try { blob = await frameBlob(v); } catch {} finish({ duration: v.duration, blob }); }, { once: true });
      v.addEventListener('error', () => finish(null), { once: true });
      v.src = url;
    });
  }
  const queue = [];
  let uploading = false;
  function queueUpload(file, replaceId) { queue.push({ file, replaceId }); if (!uploading) runQueue(); if (innerWidth <= 900) openSheet('video'); else setTab('video'); if (!replaceId) closeProject(); }
  async function runQueue() {
    uploading = true;
    while (queue.length) { const job = queue.shift(); await uploadOne(job.file, job.replaceId).catch(() => {}); }
    uploading = false;
  }
  async function uploadOne(file, replaceId) {
    const card = document.createElement('div');
    card.className = 'up';
    card.innerHTML = `<span class="up-thumb"></span><div><b>${esc(file.name)}</b><small>Se pregătește…</small><div class="up-bar"><i></i></div></div>`;
    $('#uploads').prepend(card);
    if (replaceId) $('#vdetail').prepend(card);
    const say = t => { $('small', card).textContent = t; };
    const bar = $('.up-bar i', card);
    try {
      if (!isVideo(file)) throw new Error('Fișierul ales nu este un videoclip.');
      // videoclipurile mari sau din alte formate (de exemplu MOV de pe iPhone) se micșorează întâi la MP4 720p
      let up = file, half = 0;
      if (file.size > 8 * 1048576 || file.type !== 'video/mp4') {
        say('Se pregătește videoclipul pentru site…');
        try {
          const small = await shrinkVideo(file, p => { const pct = Math.round(p * 100); bar.style.width = Math.round(pct / 2) + '%'; say(`Se micșorează pentru site… ${pct}%`); });
          if (small && (small.size < file.size || file.type !== 'video/mp4')) { up = small; half = 50; }
        } catch (err) { console.warn('micșorarea nu a reușit, trimit fișierul original', err); }
      }
      if (up.size > MAX_MB * 1048576) throw new Error(`Videoclipul are ${Math.round(up.size / 1048576)} MB, iar browserul nu l-a putut micșora. Încearcă din Chrome sau Safari actualizat, sau scurtează-l.`);
      const info = await probe(up);
      if (!info) throw new Error('Browserul nu poate citi acest videoclip. Încearcă din Chrome sau Safari, sau salvează-l ca MP4.');
      if (info.blob) $('.up-thumb', card).style.backgroundImage = `url('${URL.createObjectURL(info.blob)}')`;
      const st = await api('POST', '/api/video', { size: up.size, type: up.type || 'video/mp4' });
      const total = up.size;
      let sent = 0;
      for (let n = 0; n < st.chunks; n++) {
        const part = up.slice(n * st.chunk, Math.min(total, (n + 1) * st.chunk));
        let tries = 0;
        for (;;) {
          try {
            await sendBlob('PUT', `/api/video/${st.id}/${n}`, part, loaded => {
              const pct = Math.min(99, Math.round((sent + loaded) / total * 100));
              bar.style.width = Math.round(half + pct * (100 - half) / 100) + '%'; say(`Se încarcă… ${pct}%`);
            });
            break;
          } catch (err) { if (++tries >= 3) throw err; say('Conexiune slabă, reîncerc…'); await new Promise(r => setTimeout(r, 1500 * tries)); }
        }
        sent += part.size;
      }
      say('Se finalizează…');
      const done = await api('POST', `/api/video/${st.id}/gata`);
      let poster = '';
      if (info.blob) { try { poster = (await sendBlob('POST', '/api/poster', info.blob)).src; } catch {} }
      bar.style.width = '100%';
      snapshot(); S.lastKey = null;
      if (replaceId) {
        const p = S.draft.projects.find(x => x.id === replaceId);
        if (p) { p.video = done.src; p.poster = poster || p.poster; p.duration = fmtDur(info.duration); }
        if (S.open === replaceId) renderDetail();
        toast('Videoclipul a fost înlocuit.');
      } else {
        const base = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
        const name = base ? base.charAt(0).toUpperCase() + base.slice(1) : 'Proiect nou';
        let id = slug(name) || 'proiect', k = 2;
        while (S.draft.projects.some(p => p.id === id)) id = `${slug(name) || 'proiect'}-${k++}`;
        S.draft.projects.unshift({ id, name, kind: 'Site de prezentare', field: '', tagline: '', short: '', about: '', features: [], lang: 'Română', duration: fmtDur(info.duration), video: done.src, poster, link: '' });
        renderProjects();
        openProject(id, false);
        setTimeout(() => { const f = $('#f-name'); if (f) { f.focus(); f.select(); } }, 80);
        toast('Videoclip adăugat. Completează numele și descrierea.');
      }
      changed({ reload: true });
      card.remove();
    } catch (err) {
      card.classList.add('is-error');
      say(err.message);
      setTimeout(() => card.remove(), 9000);
      throw err;
    }
  }
  $('#file').addEventListener('change', e => { Array.from(e.target.files).forEach(f => queueUpload(f)); e.target.value = ''; });
  const drop = $('#drop');
  ['dragenter', 'dragover'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add('is-over'); }));
  ['dragleave', 'drop'].forEach(t => drop.addEventListener(t, () => drop.classList.remove('is-over')));
  drop.addEventListener('drop', e => { e.preventDefault(); Array.from(e.dataTransfer.files || []).filter(isVideo).forEach(f => queueUpload(f)); });

  /* ================= fila Fotografie ================= */
  const ORIGINAL_PHOTO = '/assets/danai.jpg';
  const crop = $('#crop'), cropImg = $('#crop-img'), zoom = $('#crop-zoom');
  const C = { img: null, url: '', base: 1, z: 1, x: 0, y: 0, W: 0, H: 0 };
  function showPhoto() {
    if (C.img) return;
    const src = S.draft.images && S.draft.images.danai;
    cropImg.removeAttribute('style');
    cropImg.src = src ? abs(src) : ORIGINAL_PHOTO;
    $('#foto-reset').hidden = !src;
  }
  const dims = () => [C.img.naturalWidth * C.base * C.z, C.img.naturalHeight * C.base * C.z];
  function measure() {
    const r = crop.getBoundingClientRect();
    C.W = r.width; C.H = r.height;
    C.base = Math.max(C.W / C.img.naturalWidth, C.H / C.img.naturalHeight);
  }
  function paint() {
    const [dw, dh] = dims();
    C.x = Math.min(0, Math.max(C.W - dw, C.x));
    C.y = Math.min(0, Math.max(C.H - dh, C.y));
    cropImg.style.width = dw + 'px'; cropImg.style.height = dh + 'px';
    cropImg.style.transform = `translate(${C.x}px, ${C.y}px)`;
  }
  function startCrop(file) {
    if (!/^image\//.test(file.type) && !/\.(jpe?g|png|webp|heic|heif|gif|avif)$/i.test(file.name)) { toast('Alege o fotografie.'); return; }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      endCrop(true);
      Object.assign(C, { img, url, z: 1 });
      zoom.value = '1';
      crop.classList.add('is-editing');
      cropImg.src = url;
      measure();
      const [dw, dh] = dims();
      C.x = (C.W - dw) / 2; C.y = (C.H - dh) / 2;
      paint();
      $('#crop-tools').hidden = false; $('#foto-actions').hidden = true;
    };
    img.onerror = () => { URL.revokeObjectURL(url); toast('Fotografia nu poate fi deschisă aici. Alege o imagine JPG sau PNG.'); };
    img.src = url;
  }
  function endCrop(keepTools) {
    if (C.url) URL.revokeObjectURL(C.url);
    Object.assign(C, { img: null, url: '' });
    crop.classList.remove('is-editing', 'is-busy');
    if (!keepTools) { $('#crop-tools').hidden = true; $('#foto-actions').hidden = false; showPhoto(); }
  }
  $('#foto-file').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) startCrop(f); });
  zoom.addEventListener('input', () => {
    if (!C.img) return;
    const k = +zoom.value / C.z, cx = C.W / 2, cy = C.H / 2;
    C.x = cx - (cx - C.x) * k; C.y = cy - (cy - C.y) * k; C.z = +zoom.value;
    paint();
  });
  let drag = null;
  crop.addEventListener('pointerdown', e => { if (!C.img) return; drag = { x: e.clientX - C.x, y: e.clientY - C.y }; crop.setPointerCapture(e.pointerId); });
  crop.addEventListener('pointermove', e => { if (!drag) return; C.x = e.clientX - drag.x; C.y = e.clientY - drag.y; paint(); });
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(t => crop.addEventListener(t, () => { drag = null; }));
  crop.addEventListener('wheel', e => {
    if (!C.img) return;
    e.preventDefault();
    zoom.value = String(Math.min(3, Math.max(1, +zoom.value - e.deltaY * 0.002)));
    zoom.dispatchEvent(new Event('input'));
  }, { passive: false });
  addEventListener('resize', () => { if (C.img) { const oldW = C.W; measure(); const k = C.W / (oldW || C.W); C.x *= k; C.y *= k; paint(); } });
  $('#crop-cancel').addEventListener('click', () => endCrop());
  $('#crop-use').addEventListener('click', async () => {
    if (!C.img) return;
    const btn = $('#crop-use');
    btn.disabled = true; crop.classList.add('is-busy');
    try {
      const OW = 960, OH = 1200, k = OW / C.W, [dw, dh] = dims();
      const c = document.createElement('canvas'); c.width = OW; c.height = OH;
      const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
      g.fillStyle = '#2C333E'; g.fillRect(0, 0, OW, OH);
      g.drawImage(C.img, C.x * k, C.y * k, dw * k, dh * k);
      const blob = await new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('Nu am putut pregăti fotografia.')), 'image/jpeg', 0.86));
      const r = await sendBlob('POST', '/api/poster', blob);
      snapshot(); S.lastKey = null;
      S.draft.images = { ...(S.draft.images || {}), danai: r.src };
      endCrop();
      changed({ reload: true });
      toast('Fotografia a fost schimbată. Apasă Publică ca s-o vadă toată lumea.');
    } catch (err) { toast(err.message); crop.classList.remove('is-busy'); }
    finally { btn.disabled = false; }
  });
  $('#foto-reset').addEventListener('click', () => {
    snapshot(); S.lastKey = null;
    const im = { ...(S.draft.images || {}) }; delete im.danai; S.draft.images = im;
    showPhoto();
    changed({ reload: true });
    toast('Am pus înapoi fotografia originală.');
  });

  /* ================= mesaje ================= */
  let toastTimer = 0;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 3800);
  }
  function ask(title, text, yes) {
    const d = $('#confirm');
    $('#confirm-title').textContent = title; $('#confirm-text').textContent = text; $('#confirm-yes').textContent = yes || 'Da';
    return new Promise(resolve => {
      d.addEventListener('close', () => resolve(d.returnValue === 'yes'), { once: true });
      d.returnValue = '';
      d.showModal();
    });
  }

  start();
})();
