# Digital Library & Book Reader (works on any phone, tablet or computer)

An Apple Books style reading app with a realistic 3D page-flip book.
It has a small server so that **books the admin uploads appear in every reader's library**, while **a reader's own uploads stay private**.

## Two logins
| Role   | What they can do |
|--------|------------------|
| Admin  | Upload books to the shared library (every reader sees them), delete them, manage users (change role, remove) |
| Reader | Browse, read, shelves, progress, bookmarks and highlights, reviews, upload private PDFs (only they can see them) |

Default accounts (change the admin password before sharing the app):
- Admin: `admin@library.local` / `admin123`
- Reader: `reader@library.local` / `reader123`
- New readers can create their own account on the Reader tab. Nobody can sign up as admin; an admin can promote a user.

To set your own admin login: `ADMIN_EMAIL=you@example.com ADMIN_PASSWORD=yourpass node server.js` (first run only, before `data/` exists).

## Run it
You need Node.js 18 or newer (nodejs.org). No `npm install` is needed.

1. Open a terminal in this folder.
2. Run `node server.js`
3. Open `http://localhost:3000` on the computer.

## Open it on your phone
1. Phone and computer must be on the same Wi-Fi.
2. The terminal prints a line like `On your phone (same Wi-Fi): http://192.168.1.20:3000`. Type that address in the phone browser.
3. If it does not open, allow Node.js through the computer's firewall.
4. Install it like an app: in Chrome (Android) use menu, "Add to Home screen"; in Safari (iPhone) use Share, "Add to Home Screen".

## Put it online so it works on all devices
Any host that runs Node works (Render, Railway, Fly.io, a VPS). Start command: `node server.js`.
- Mount a persistent disk or volume and set `DATA_DIR` to its path, otherwise uploaded books and users are lost on restart.
- An online `https://` address makes the app fully installable and offline-capable (service worker). Plain `http://` over Wi-Fi works as a normal website.

## Using the app
- Reading Now: books in progress, Want to Read, recommendations.
- Library: your books (librarian books and your uploads), filters for Reading, Want to Read, Finished, Archived, From Librarian, My Uploads.
- Discover: search, genres, recommended, top rated.
- Reader: drag a page corner or tap the arrows, slider to jump, Aa for theme (Paper, Sepia, Night), text size and 3D tilt, bookmark icon for bookmarks and colored highlights.
- Account (Reader) / Admin: upload PDFs; admin also manages users.
- Shelves, progress, bookmarks and highlights are saved on the server per user, so they follow you to your other devices.

## Files
- `server.js`: the whole backend (login, roles, uploads, sync). Data goes to `data/db.json` and `data/files/`.
- `public/`: the app (`index.html`, `styles.css`, `app.js`, `books.js` sample books, `sw.js`, `manifest.json`, icons).

## Notes
- PDF.js and the page-flip library load from a CDN, so the first load needs internet (they are cached afterwards).
- Passwords are hashed (scrypt); sessions are signed tokens that last 7 days.
- Search inside a book and a table of contents are not included yet.

## Tests (unit + integration)
Run `npm test` (Node 18+, no installs).
- tests/unit.test.js: tests the pure logic in lib.js alone (passwords, tokens, validation, access rules).
- tests/integration.test.js: starts the real server with a temporary database and tests login, roles, uploads, sharing and privacy through the real HTTP API.
