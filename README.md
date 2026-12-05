# WeBoo

Site-ul de prezentare WeBoo, în limba română: servicii, pachete, procesul de lucru, portofoliu și despre noi. HTML, CSS și JavaScript simplu, fără framework și fără pas de construire.

## Ce e în depozit

| Cale | Ce conține |
| --- | --- |
| `site/index.html` | Pagina principală, cu secțiunea „Portofoliu” |
| `site/portofoliu.html` | Pagina de portofoliu, cu câte o prezentare pentru fiecare proiect |
| `site/css/style.css` | Toate stilurile ambelor pagini |
| `site/js/main.js` | Efectele paginii principale; datele de contact din subsol se completează în `CONFIG`, la începutul fișierului |
| `site/js/portofoliu.js` | Efectele paginii de portofoliu |
| `site/js/video.js` | Playerele video din portofoliu (pe ambele pagini) |
| `site/media/portofoliu/` | Videoclipurile proiectelor (`.mp4`, 720p) și copertele lor (`.jpg`) |
| `site/assets/` | Fotografia din „Bun venit”, logo-ul și iconița |
| `site/fonts/` | Fontul „WeBoo Display” și licența lui (OFL) |

## Publicarea pe Cloudflare

Proiectul **weboo** din Cloudflare (Workers & Pages) e legat de ramura `main`. Fișierul `wrangler.jsonc` îi spune să publice folderul `site/`, așa că orice modificare urcată pe `main` ajunge singură pe site în aproximativ un minut.

## Un proiect nou în portofoliu

1. Pune videoclipul și coperta în `site/media/portofoliu/` (de exemplu `proiect-nou.mp4` și `proiect-nou.jpg`). Un fișier trebuie să aibă sub 25 MB.
2. Copiază un bloc `<li class="work-item">` în `site/index.html` și un bloc `<section class="case">` în `site/portofoliu.html`, apoi schimbă textele și numele fișierelor.
