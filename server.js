"use strict";
/* Digital Library server: no npm packages needed, only Node 18+.
   Roles: admin uploads to the shared catalogue (visible to every reader);
   reader uploads are private. Data lives in ./data (db.json + files/). */
const http = require("http"), fs = require("fs"), path = require("path"), crypto = require("crypto"), os = require("os");
const PORT = +process.env.PORT || 3000;
const DATA = process.env.DATA_DIR || path.join(__dirname, "data");
const FILES = path.join(DATA, "files"), PUB = path.join(__dirname, "public");
fs.mkdirSync(FILES, { recursive: true });

/* ---------- tiny JSON database ---------- */
const DBF = path.join(DATA, "db.json"), SECF = path.join(DATA, "secret.txt");
const SECRET = fs.existsSync(SECF) ? fs.readFileSync(SECF, "utf8") : (() => { const s = crypto.randomBytes(32).toString("hex"); fs.writeFileSync(SECF, s); return s; })();
const db = fs.existsSync(DBF) ? JSON.parse(fs.readFileSync(DBF, "utf8")) : { users: [], books: [], reviews: [], state: {} };
const save = () => { fs.writeFileSync(DBF + ".tmp", JSON.stringify(db)); fs.renameSync(DBF + ".tmp", DBF); };
const uid = () => crypto.randomBytes(6).toString("hex");

/* ---------- passwords and session tokens ---------- */
const lib = require("./lib");
const hash = lib.hashPassword, check = lib.checkPassword, sign = id => lib.signToken(SECRET, id);
function auth(req) {                       // "verify session"
  const id = lib.verifyToken(SECRET, (req.headers.authorization || "").replace(/^Bearer /, ""));
  return id ? db.users.find(u => u.id === id) || null : null;
}
const pub = u => ({ id: u.id, name: u.name, email: u.email, role: u.role });
function seed(email, name, role, pw) { if (!db.users.find(u => u.email === email)) db.users.push({ id: uid(), name, email, role, pw: hash(pw) }); }
// Default accounts are created only on the very first run (empty database), so a changed or removed admin never comes back.
if (db.users.length === 0) {
  seed((process.env.ADMIN_EMAIL || "admin@library.local").toLowerCase(), "Librarian", "admin", process.env.ADMIN_PASSWORD || "admin123");
  seed("reader@library.local", "Demo Reader", "reader", "reader123");
  save();
}

/* ---------- helpers ---------- */
const fail = (code, msg) => { const e = new Error(msg); e.code = code; throw e; };
const send = (res, code, obj) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(obj)); };
const raw = (req, lim) => new Promise((ok, no) => {
  const c = []; let n = 0;
  req.on("data", d => { n += d.length; if (n > lim) { no(Object.assign(new Error("File too large"), { code: 413 })); req.destroy(); return; } c.push(d); });
  req.on("end", () => ok(Buffer.concat(c))); req.on("error", no);
});
const json = async req => { try { return JSON.parse((await raw(req, 1e6)).toString() || "{}"); } catch (e) { if (e.code) throw e; fail(400, "Bad JSON"); } };
const str = (v, n) => String(v == null ? "" : v).trim().slice(0, n);

/* ---------- API ---------- */
async function api(req, res, u, p) {
  const m = req.method;
  if (p === "/api/login" && m === "POST") {
    const b = await json(req), x = db.users.find(a => a.email === str(b.email, 100).toLowerCase());
    if (!x || !check(String(b.password || ""), x.pw)) fail(401, "Wrong email or password");
    return send(res, 200, { token: sign(x.id), user: pub(x) });
  }
  if (p === "/api/register" && m === "POST") {      // public sign-up always creates a Reader
    const b = await json(req), email = str(b.email, 100).toLowerCase(), name = str(b.name, 60);
    if (!name) fail(400, "Please enter your name");
    if (!lib.validEmail(email)) fail(400, "Enter a valid email");
    if (!lib.validPassword(b.password)) fail(400, "Password must be at least 6 characters");
    if (db.users.find(a => a.email === email)) fail(409, "That email is already registered");
    const x = { id: uid(), name, email, role: "reader", pw: hash(String(b.password)) };
    db.users.push(x); save();
    return send(res, 201, { token: sign(x.id), user: pub(x) });
  }
  const me = auth(req);
  if (!me) fail(401, "Please sign in");
  if (p === "/api/me") return send(res, 200, { user: pub(me) });

  /* books: catalogue (admin uploads, everyone sees) + the user's own private uploads */
  if (p === "/api/books" && m === "GET")
    return send(res, 200, { books: db.books.filter(b => lib.canSeeBook(b, me)).map(b => ({ ...b, mine: b.owner === me.id })) });
  if (p === "/api/books" && m === "POST") {
    const q = u.searchParams, buf = await raw(req, 80e6);
    if (buf.slice(0, 5).toString() !== "%PDF-") fail(400, "That file is not a PDF");
    const scope = lib.uploadScope(q.get("scope"), me); // readers can never publish to everyone
    const b = { id: "b" + uid(), title: str(q.get("title"), 120) || "Untitled", author: str(q.get("author"), 80) || "Unknown author",
      genre: str(q.get("genre"), 40) || (scope === "catalogue" ? "Library" : "My PDFs"), pages: Math.max(1, +q.get("pages") || 1),
      pdf: true, format: "PDFBook", hue: Math.floor(Math.random() * 360), scope, owner: me.id, rating: 0, at: Date.now(),
      desc: scope === "catalogue" ? "Added to the library by the librarian." : "A PDF you uploaded. Only you can see it." };
    fs.writeFileSync(path.join(FILES, b.id + ".pdf"), buf); db.books.push(b); save();
    return send(res, 201, { book: b });
  }
  let r;
  if ((r = p.match(/^\/api\/books\/(b[0-9a-f]+)\/file$/)) && m === "GET") {
    const b = db.books.find(x => x.id === r[1]);
    if (!b || !lib.canSeeBook(b, me)) fail(404, "Book not found");
    const f = path.join(FILES, b.id + ".pdf");
    if (!fs.existsSync(f)) fail(404, "File missing");
    res.writeHead(200, { "Content-Type": "application/pdf", "Content-Length": fs.statSync(f).size });
    const rs = fs.createReadStream(f); rs.on("error", () => res.end());
    return rs.pipe(res);
  }
  if ((r = p.match(/^\/api\/books\/(b[0-9a-f]+)$/)) && m === "DELETE") {
    const b = db.books.find(x => x.id === r[1]);
    if (!b || !lib.canDeleteBook(b, me)) fail(404, "Book not found");
    db.books = db.books.filter(x => x.id !== b.id); save();
    try { fs.unlinkSync(path.join(FILES, b.id + ".pdf")); } catch (e) {}
    return send(res, 200, { ok: true });
  }

  /* per-user shelves, progress and notes (synced across all of the user's devices) */
  if (p === "/api/state" && m === "GET") return send(res, 200, { state: db.state[me.id] || null });
  if (p === "/api/state" && m === "PUT") {
    const b = await json(req);
    if (typeof b.shelves !== "object" || typeof b.progress !== "object" || !Array.isArray(b.notes)) fail(400, "Bad state");
    db.state[me.id] = { shelves: b.shelves, progress: b.progress, notes: b.notes.slice(0, 2000) }; save();
    return send(res, 200, { ok: true });
  }

  /* reviews */
  if (p === "/api/reviews" && m === "GET") return send(res, 200, { reviews: db.reviews });
  if (p === "/api/reviews" && m === "POST") {
    const b = await json(req), rating = Math.round(+b.rating);
    if (!(rating >= 1 && rating <= 5)) fail(400, "Rating must be 1 to 5");
    db.reviews = db.reviews.filter(x => !(x.bookId === str(b.bookId, 40) && x.userId === me.id));
    db.reviews.push({ bookId: str(b.bookId, 40), userId: me.id, name: me.name, rating, comment: str(b.comment, 500) }); save();
    return send(res, 200, { reviews: db.reviews });
  }

  /* admin only: manage users */
  if (p.startsWith("/api/users")) {
    if (me.role !== "admin") fail(403, "Admins only");
    if (p === "/api/users" && m === "GET") return send(res, 200, { users: db.users.map(pub) });
    if ((r = p.match(/^\/api\/users\/([0-9a-f]+)$/))) {
      const x = db.users.find(a => a.id === r[1]);
      if (!x) fail(404, "User not found");
      if (x.id === me.id) fail(400, "You cannot change your own account here");
      if (m === "PATCH") { const b = await json(req); if (!["reader", "admin"].includes(b.role)) fail(400, "Bad role"); x.role = b.role; save(); return send(res, 200, { user: pub(x) }); }
      if (m === "DELETE") {
        db.books.filter(b => b.owner === x.id && b.scope === "private").forEach(b => { try { fs.unlinkSync(path.join(FILES, b.id + ".pdf")); } catch (e) {} });
        db.books = db.books.filter(b => !(b.owner === x.id && b.scope === "private"));
        db.users = db.users.filter(a => a.id !== x.id); delete db.state[x.id]; save();
        return send(res, 200, { ok: true });
      }
    }
  }
  fail(404, "Not found");
}

/* ---------- static files (the web app) ---------- */
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml" };
function serveStatic(res, p) {
  let f = path.join(PUB, decodeURIComponent(p === "/" ? "/index.html" : p));
  if (!f.startsWith(PUB)) return send(res, 403, { error: "Forbidden" });
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) {
    if (path.extname(p)) return send(res, 404, { error: "Not found" });
    f = path.join(PUB, "index.html");
  }
  if (!fs.existsSync(f)) return send(res, 500, { error: "App files are missing on the server: the public folder was not uploaded. Upload the public folder (with index.html inside) to GitHub." });
  const h = { "Content-Type": MIME[path.extname(f)] || "application/octet-stream" };
  if (f.endsWith("sw.js")) h["Cache-Control"] = "no-cache";
  const rs = fs.createReadStream(f);
  rs.on("error", () => { if (!res.headersSent) send(res, 500, { error: "Could not read file" }); else res.end(); });
  res.writeHead(200, h); rs.pipe(res);
}

http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, "http://x"), p = u.pathname;
    if (p.startsWith("/api/")) return await api(req, res, u, p);
    serveStatic(res, p);
  } catch (e) {
    if (!e.code) console.error(e);
    if (!res.headersSent) send(res, e.code || 500, { error: e.code ? e.message : "Server error" });
  }
}).listen(PORT, "0.0.0.0", () => {
  console.log("\nDigital Library is running.\n  On this computer: http://localhost:" + PORT);
  for (const l of Object.values(os.networkInterfaces()).flat())
    if (l && l.family === "IPv4" && !l.internal) console.log("  On your phone (same Wi-Fi): http://" + l.address + ":" + PORT);
  if (!fs.existsSync(path.join(PUB, "index.html"))) console.log("\nWARNING: public/index.html is missing. Upload the whole public folder.\n");
  console.log(process.env.ADMIN_EMAIL ? "\nAdmin login: " + process.env.ADMIN_EMAIL + " (password from ADMIN_PASSWORD, used on first run)\n" : "\nDefault logins (first run only):\n  Admin:  admin@library.local / admin123\n  Reader: reader@library.local / reader123\n");
});
