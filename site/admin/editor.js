/* WeBoo — modul editare. Se încarcă doar în pagina deschisă din panoul de administrare:
   textele marcate cu data-e devin editabile direct pe pagină, iar proiectele din portofoliu
   se deschid în fila Videoclipuri. Fiecare modificare se trimite panoului (admin.js). */
(() => {
  'use strict';
  const root = document.documentElement;
  const inPanel = window.parent && window.parent !== window;
  if (!inPanel) return;
  const post = msg => window.parent.postMessage({ wb: 1, ...msg }, location.origin);
  if (!root.hasAttribute('data-editing')) { post({ type: 'ready', editing: false }); return; }

  const css = document.createElement('style');
  css.textContent = `
    html[data-editing]{scroll-behavior:auto!important}
    html[data-editing] .cursor{display:none!important}
    html[data-editing] .marquee-track{animation-play-state:paused!important}
    [data-e]{cursor:text;outline:1.5px dashed transparent;outline-offset:4px;border-radius:2px;transition:outline-color .15s,background-color .15s}
    [data-e]:hover{outline-color:rgba(122,28,38,.55)}
    .dark [data-e]:hover,.details [data-e]:hover,.marquee [data-e]:hover,.pkg--adv [data-e]:hover,.pkg--premium [data-e]:hover,.footer [data-e]:hover{outline-color:rgba(175,195,223,.85)}
    [data-e]:focus{outline:2px solid #7A1C26;background-color:rgba(122,28,38,.06)}
    .dark [data-e]:focus,.details [data-e]:focus,.pkg--adv [data-e]:focus,.pkg--premium [data-e]:focus,.footer [data-e]:focus{outline-color:#AFC3DF;background-color:rgba(175,195,223,.12)}
    [data-e]:empty::before{content:"Scrie aici…";opacity:.45}
    [data-img]{cursor:pointer}
    .wl-frame:has(img[data-img]):hover{outline:2px dashed rgba(122,28,38,.6);outline-offset:6px}
    [data-pid]{cursor:pointer;outline:2px dashed transparent;outline-offset:8px;transition:outline-color .15s}
    [data-pid]:hover{outline-color:rgba(122,28,38,.5)}
    .dark [data-pid]:hover{outline-color:rgba(175,195,223,.8)}
    .wb-flag{position:fixed;z-index:9999;pointer-events:none;background:#1C2129;color:#fff;font:500 12px/1 Jost,system-ui,sans-serif;padding:6px 9px;border-radius:999px;opacity:0;transition:opacity .15s;white-space:nowrap}
    .wb-flag.is-on{opacity:1}
    .wb-pulse{animation:wbPulse 1.2s ease-out 2}
    @keyframes wbPulse{0%{outline-color:#7A1C26}100%{outline-color:transparent}}
  `;
  document.head.appendChild(css);

  const els = Array.from(document.querySelectorAll('[data-e]'));
  els.forEach(el => { el.setAttribute('contenteditable', 'true'); el.setAttribute('spellcheck', 'true'); });
  // butoanele care deschid ferestre (Politica, Termeni) rămân funcționale; linkurile nu mai navighează
  const SINGLE = /^(H1|H2|H3|H4|SPAN|B|SMALL|DT|DD|LI)$/;

  document.addEventListener('input', e => {
    const el = e.target.closest && e.target.closest('[data-e]');
    if (!el) return;
    const key = el.getAttribute('data-e'), html = el.innerHTML;
    els.forEach(o => { if (o !== el && o.getAttribute('data-e') === key) o.innerHTML = html; });
    post({ type: 'text', key, html });
  });
  document.addEventListener('paste', e => {
    const el = e.target.closest && e.target.closest('[data-e]');
    if (!el) return;
    e.preventDefault();
    const text = (e.clipboardData || window.clipboardData).getData('text/plain').replace(/\s*\n\s*/g, ' ');
    document.execCommand('insertText', false, text);
  });
  document.addEventListener('drop', e => { if (e.target.closest && e.target.closest('[data-e]')) e.preventDefault(); });
  document.addEventListener('keydown', e => {
    const el = e.target.closest && e.target.closest('[data-e]');
    if (!el) return;
    if (e.key === 'Escape') { el.blur(); return; }
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (e.shiftKey && !SINGLE.test(el.tagName)) document.execCommand('insertLineBreak');
    else el.blur();
  });

  // click: textele se editează, proiectele se deschid în panou, linkurile nu părăsesc pagina
  document.addEventListener('click', e => {
    const t = e.target;
    const a = t.closest && t.closest('a[href]');
    const inText = t.closest && t.closest('[data-e]');
    const proj = t.closest && t.closest('[data-pid]');
    const photo = t.closest && (t.closest('[data-img]') || (t.closest('.wl-frame') && t.closest('.wl-frame').querySelector('[data-img]')));
    if (photo) { e.preventDefault(); e.stopPropagation(); post({ type: 'image', key: photo.getAttribute('data-img') }); return; }
    if (proj && !t.closest('.player')) {
      e.preventDefault(); e.stopPropagation();
      post({ type: 'project', id: proj.getAttribute('data-pid') });
      return;
    }
    if (!a) return;
    const href = a.getAttribute('href') || '';
    if (inText) { e.preventDefault(); e.stopPropagation(); return; }
    if (href.startsWith('#')) return; // derularea în aceeași pagină funcționează normal
    e.preventDefault(); e.stopPropagation();
    if (/portofoliu/.test(href) && !/^https?:/.test(href)) post({ type: 'goto', page: 'portofoliu' });
    else if (/index\.html|^\/$/.test(href)) post({ type: 'goto', page: 'acasa' });
  }, true);

  // eticheta care apare deasupra elementelor
  const flag = document.createElement('div');
  flag.className = 'wb-flag';
  document.body.appendChild(flag);
  let flagFor = null;
  document.addEventListener('pointerover', e => {
    if (e.pointerType && e.pointerType !== 'mouse') return;
    const el = e.target.closest && (e.target.closest('[data-e]') || e.target.closest('[data-pid]') || e.target.closest('[data-img]'));
    if (el === flagFor) return;
    flagFor = el;
    if (!el || document.activeElement === el) { flag.classList.remove('is-on'); return; }
    flag.textContent = el.hasAttribute('data-e') ? 'Click ca să scrii' : el.hasAttribute('data-img') ? 'Click ca să schimbi fotografia' : 'Click ca să editezi proiectul';
    const r = el.getBoundingClientRect();
    flag.style.left = Math.max(8, Math.min(innerWidth - 180, r.left)) + 'px';
    flag.style.top = Math.max(8, r.top - 32) + 'px';
    flag.classList.add('is-on');
  });
  document.addEventListener('focusin', () => flag.classList.remove('is-on'));
  addEventListener('scroll', () => { flag.classList.remove('is-on'); flagFor = null; }, { passive: true });

  // mesaje de la panou
  addEventListener('message', e => {
    if (e.origin !== location.origin || !e.data || !e.data.wb) return;
    const m = e.data;
    if (m.type === 'focus') {
      const el = document.querySelector(`[data-e="${CSS.escape(m.key)}"]`);
      if (!el) return;
      el.scrollIntoView({ block: 'center' });
      setTimeout(() => {
        el.focus();
        const sel = getSelection(), range = document.createRange();
        range.selectNodeContents(el); range.collapse(false);
        sel.removeAllRanges(); sel.addRange(range);
      }, 60);
    }
    if (m.type === 'show') {
      const el = document.querySelector(`[data-pid="${CSS.escape(m.pid)}"]`);
      if (!el) return;
      el.scrollIntoView({ block: 'center' });
      el.classList.remove('wb-pulse'); void el.offsetWidth; el.classList.add('wb-pulse');
    }
  });

  // păstrează poziția paginii când panoul o reîncarcă
  const SK = 'wb-scroll:' + location.pathname;
  try { const y = +sessionStorage.getItem(SK); if (y) window.scrollTo(0, y); } catch {}
  let st = 0;
  addEventListener('scroll', () => { clearTimeout(st); st = setTimeout(() => { try { sessionStorage.setItem(SK, String(scrollY)); } catch {} }, 120); }, { passive: true });

  post({ type: 'ready', editing: true });
})();
