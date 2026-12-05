/* WeBoo — prezentările video din portofoliu (pagina principală și pagina Portofoliu).
   Videoclipurile nu se descarcă până nu apeși pe ele; pornește unul singur o dată,
   iar cel care iese din ecran se oprește. */
(() => {
  'use strict';
  const players = Array.from(document.querySelectorAll('[data-player]'));
  if (!players.length) return;

  const pauseOthers = current => players.forEach(p => {
    if (p === current) return;
    const v = p.querySelector('video');
    if (v && !v.paused) v.pause();
  });

  players.forEach(p => {
    const video = p.querySelector('video');
    const button = p.querySelector('.play');
    if (!video || !button) return;

    button.addEventListener('click', () => {
      pauseOthers(p);
      p.classList.add('is-playing');
      video.controls = true;
      const run = video.play();
      if (run && typeof run.catch === 'function') {
        run.catch(() => { p.classList.remove('is-playing'); video.controls = false; });
      }
    });

    video.addEventListener('play', () => { p.classList.add('is-playing'); pauseOthers(p); });
    video.addEventListener('ended', () => {
      p.classList.remove('is-playing');
      video.controls = false;
      video.load(); // arată din nou coperta
    });
  });

  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(entries => entries.forEach(e => {
      if (!e.isIntersecting) {
        const v = e.target.querySelector('video');
        if (v && !v.paused) v.pause();
      }
    }), { threshold: 0.15 });
    players.forEach(p => io.observe(p));
  }
})();
