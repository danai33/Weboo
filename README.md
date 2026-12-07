# WeBoo

Site-ul de prezentare WeBoo, în limba română: servicii, pachete, procesul de lucru, portofoliu și despre noi. HTML, CSS și JavaScript simplu, fără framework și fără pas de construire, plus un panou de administrare la adresa `/admin`.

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
| `site/data/portofoliu.json` | Proiectele de pornire ale portofoliului (până la prima salvare din panou) |
| `site/admin/` | Panoul de administrare: `index.html`, `admin.css`, `admin.js` și `editor.js` (modul editare din pagină) |
| `worker/index.js` | Serverul: aplică textele și proiectele salvate, parola panoului, încărcarea și redarea videoclipurilor |

## Publicarea pe Cloudflare

Proiectul **weboo** din Cloudflare (Workers & Pages) e legat de ramura `main`. Fișierul `wrangler.jsonc` îi spune să publice folderul `site/`, așa că orice modificare urcată pe `main` ajunge singură pe site în aproximativ un minut.

## Panoul de administrare (`/admin`)

- **Parola** se setează o singură dată în Cloudflare: Workers & Pages → weboo → Settings → Variables and Secrets → Add → Type *Secret*, nume `ADMIN_PASSWORD`. Schimbarea parolei închide toate sesiunile.
- **Texte:** pagina se deschide în modul editare și orice text marcat cu `data-e` se scrie direct pe ea. Cheile (`i001` pe prima pagină, `p001` pe Portofoliu, `f001` în subsol, `m001` în meniul de pe telefon) sunt fixe: dacă schimbi un text direct în HTML și același text a fost schimbat și din panou, rămâne cel din panou.
- **Videoclipuri:** se aleg din galerie sau din fișiere, în orice format pe care browserul îl poate citi (inclusiv MOV de pe iPhone). Înainte de încărcare, browserul le micșorează la MP4 H.264, cu latura mare de cel mult 1280 px (biblioteca Mediabunny din `site/admin/vendor/`, licență MPL-2.0). Dacă browserul nu poate converti, se trimite fișierul original (cel mult 120 MB). Încărcarea se face în bucăți de 8 MB. Coperta și durata se fac în browser. Pe prima pagină apar primele 4 proiecte, pe pagina Portofoliu toate.
- **Fotografia din „Bun venit”** (`data-img="danai"`): se schimbă din fila Fotografie. Se alege din galerie, se încadrează prin tragere și mărire și se salvează la 960×1200. „Pune fotografia originală” revine la `assets/danai.jpg`.
- **Ciornă și publicare:** totul se salvează automat ca ciornă (`content:draft`); vizitatorii văd doar ce s-a publicat (`content:live`). Datele stau în Cloudflare KV, legătura `CONTENT`, creată automat la publicare.
- Fișierele încărcate și scoase din portofoliu se șterg singure la următoarea publicare (după 6 ore).

## Securitate

- **Doar HTTPS:** orice cerere `http://` primește 301 spre `https://`; toate răspunsurile au HSTS (`max-age=31536000`). Domeniile `.dev` sunt oricum doar HTTPS în browsere.
- **Antete:** Content-Security-Policy (scripturi doar de pe site, fără `eval`, fără scripturi inline), `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`. Paginile și API-ul le primesc din `worker/index.js`; fișierele statice din `site/_headers`.
- **Login:** parola e un secret Cloudflare (`ADMIN_PASSWORD`), nu apare niciodată în cod sau în browser; comparația se face prin SHA-256 în timp constant. Cel mult 5 încercări pe minut de pe aceeași adresă și 30 pe minut în total (legăturile `LOGIN_LIMIT`, `LOGIN_LIMIT_ALL`).
- **Sesiuni:** identificator aleator de 256 de biți păstrat în KV (`sess:*`, 7 zile), cookie `__Host-wb_session` HttpOnly + Secure + SameSite=Strict, semnat cu o cheie derivată din parolă. Ieșirea șterge sesiunea de pe server; „Ieși de pe toate dispozitivele” le șterge pe toate; schimbarea parolei în Cloudflare le invalidează pe toate.
- **CSRF:** orice cerere care modifică ceva trebuie să vină de pe același site (antetul `Origin`) și să aibă antetul `x-weboo: 1`.
- **Validare pe server:** tipul și mărimea fiecărei cereri, cheile de text permise, câmpurile proiectelor, adresele video/imagine (doar fișierele site-ului), linkurile (doar `https://`), conținutul real al fișierelor (video: MP4/MOV/WebM/AVI după primii octeți; imagini: JPEG).
- **XSS:** textele păstrează doar formatarea simplă (`<span class="expr">`, `<br>`, `<b>`, `<i>`…), restul se elimină; câmpurile proiectelor se afișează doar ca text.
- **Date private:** ciorna, modul editare și fișierele încărcate dar nepublicate sunt vizibile doar cu sesiunea de admin.

## Un proiect nou în portofoliu

Cel mai simplu: din panoul `/admin`, fila **Videoclipuri** → **Adaugă un videoclip**. Varianta manuală de mai jos rămâne valabilă doar cât timp nu s-a salvat nimic din panou (după prima salvare, portofoliul vine din panou).

1. Pune videoclipul și coperta în `site/media/portofoliu/` (de exemplu `proiect-nou.mp4` și `proiect-nou.jpg`). Un fișier trebuie să aibă sub 25 MB.
2. Copiază un bloc `<li class="work-item">` în `site/index.html` și un bloc `<section class="case">` în `site/portofoliu.html`, apoi schimbă textele și numele fișierelor.
