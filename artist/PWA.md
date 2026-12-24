# PWA.md — офлайн і кеш «Равлика Художника»

У гри немає власного Service Worker і маніфесту: `/artist/` обслуговується **кореневим** Service Worker сайту (`/sw.js`, scope `/`, реєстрація лише на production-хості — див. кореневий `PWA`-опис у `README.md`).

## Що це означає

- CSS і модулі гри завантажуються з `?v=<release-токен>` (CSS і `main.js` — прямо в `index.html`, решта модулів — через згенеровану import map). Тому і HTTP-кеш браузера (Cloudflare Pages: 4 години), і runtime-кеш Service Worker отримують нові адреси після кожної зміни токена.
- Тому: після будь-якої зміни в `artist/` (js, css, html) перед деплоєм

  ```bash
  npm run release:sync-version -- YYYY-MM-DD-N
  npm run check
  ```

  (`release-version.json` → кеші й версії URL у статичних точках входу; див. `../RELEASE_CHECKLIST.md`).
- `/artist/` є в `sitemap.xml` (гру опубліковано).
- Кеш не містить персональних даних: гра нічого не зберігає (без `localStorage`).
- Після першого завантаження гра працює офлайн лише якщо файли потрапили в runtime-кеш (для цього сторінку треба один раз відкрити онлайн і пройти по ній). Окремого офлайн-списку для artist немає — це ідея в `TASKS.md`.

## Чого не робити

Не додавайте в `artist/` власний `sw.js` чи `manifest.json` без рішення власника: два Service Worker на одному scope конфліктують.
