"use strict";
/* INTEGRATION TESTS: start the real server.js (with a temporary empty database) and call the real HTTP API.
   These check that routes, login, roles, file storage and the database work together. Run: npm test */
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");

let proc, base, tmp;
const T = {};                                    // tokens and ids shared between the tests below
const PDF = Buffer.from("%PDF-1.4\n% tiny test file\n");

async function call(method, url, { token, body, raw } = {}) {
  const headers = {};
  if (token) headers.Authorization = "Bearer " + token;
  let payload;
  if (raw) { payload = raw; headers["Content-Type"] = "application/pdf"; }
  else if (body) { payload = JSON.stringify(body); headers["Content-Type"] = "application/json"; }
  const r = await fetch(base + url, { method, headers, body: payload });
  const type = r.headers.get("content-type") || "";
  return { status: r.status, data: type.includes("json") ? await r.json() : Buffer.from(await r.arrayBuffer()) };
}
const login = async (email, password) => (await call("POST", "/api/login", { body: { email, password } }));

before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lib-test-"));
  const port = 3100 + Math.floor(Math.random() * 800);
  base = "http://127.0.0.1:" + port;
  proc = spawn(process.execPath, [path.join(__dirname, "..", "server.js")], {
    env: { ...process.env, PORT: String(port), DATA_DIR: tmp, ADMIN_EMAIL: "admin@test.com", ADMIN_PASSWORD: "adminpass" }, stdio: "ignore" });
  for (let i = 0; i < 60; i++) { try { await fetch(base + "/api/me"); return; } catch (e) { await new Promise(r => setTimeout(r, 100)); } }
  throw new Error("server did not start");
});
after(() => { proc.kill(); fs.rmSync(tmp, { recursive: true, force: true }); });

test("login: admin signs in with the configured credentials", async () => {
  const r = await login("admin@test.com", "adminpass");
  assert.equal(r.status, 200); assert.equal(r.data.user.role, "admin"); T.admin = r.data.token;
});
test("login: wrong password gives 401", async () => assert.equal((await login("admin@test.com", "wrong")).status, 401));
test("register: a new reader can sign up and gets the reader role", async () => {
  const r = await call("POST", "/api/register", { body: { name: "Ria", email: "ria@test.com", password: "riapass1" } });
  assert.equal(r.status, 201); assert.equal(r.data.user.role, "reader"); T.ria = r.data.token;
});
test("register: duplicate email gives 409, weak password gives 400", async () => {
  assert.equal((await call("POST", "/api/register", { body: { name: "X", email: "ria@test.com", password: "riapass1" } })).status, 409);
  assert.equal((await call("POST", "/api/register", { body: { name: "X", email: "x@test.com", password: "123" } })).status, 400);
});
test("register: a second reader for the sharing tests", async () => {
  const r = await call("POST", "/api/register", { body: { name: "Sam", email: "sam@test.com", password: "sampass1" } });
  assert.equal(r.status, 201); T.sam = r.data.token;
});
test("auth: API without a token gives 401", async () => assert.equal((await call("GET", "/api/books")).status, 401));
test("auth: a fake token gives 401", async () => assert.equal((await call("GET", "/api/books", { token: "abc.def" })).status, 401));
test("roles: reader cannot list users (403), admin can", async () => {
  assert.equal((await call("GET", "/api/users", { token: T.ria })).status, 403);
  const r = await call("GET", "/api/users", { token: T.admin });
  assert.equal(r.status, 200); assert.ok(r.data.users.length >= 3);
});
test("upload: a non-PDF file is rejected", async () => assert.equal((await call("POST", "/api/books?title=x", { token: T.ria, raw: Buffer.from("hello") })).status, 400));
test("upload: admin upload to the catalogue is stored as catalogue", async () => {
  const r = await call("POST", "/api/books?title=Admin%20Book&pages=3&scope=catalogue", { token: T.admin, raw: PDF });
  assert.equal(r.status, 201); assert.equal(r.data.book.scope, "catalogue"); T.catId = r.data.book.id;
});
test("upload: reader asking for the catalogue is forced to private", async () => {
  const r = await call("POST", "/api/books?title=Ria%20Book&pages=2&scope=catalogue", { token: T.ria, raw: PDF });
  assert.equal(r.status, 201); assert.equal(r.data.book.scope, "private"); T.privId = r.data.book.id;
});
test("sharing: every reader sees the admin's book", async () => {
  for (const t of [T.ria, T.sam]) { const r = await call("GET", "/api/books", { token: t }); assert.ok(r.data.books.some(b => b.id === T.catId)); }
});
test("privacy: a reader's private book is visible only to that reader", async () => {
  const ids = async t => (await call("GET", "/api/books", { token: t })).data.books.map(b => b.id);
  assert.ok((await ids(T.ria)).includes(T.privId));
  assert.ok(!(await ids(T.sam)).includes(T.privId));
  assert.ok(!(await ids(T.admin)).includes(T.privId));
});
test("files: the stored PDF can be downloaded by an allowed user, not by others", async () => {
  const ok = await call("GET", `/api/books/${T.catId}/file`, { token: T.sam });
  assert.equal(ok.status, 200); assert.equal(ok.data.slice(0, 5).toString(), "%PDF-");
  assert.equal((await call("GET", `/api/books/${T.privId}/file`, { token: T.sam })).status, 404);
});
test("delete: reader cannot delete the admin's book; admin can", async () => {
  assert.equal((await call("DELETE", "/api/books/" + T.catId, { token: T.ria })).status, 404);
  assert.equal((await call("DELETE", "/api/books/" + T.catId, { token: T.admin })).status, 200);
  assert.ok(!(await call("GET", "/api/books", { token: T.sam })).data.books.some(b => b.id === T.catId));
});
test("state: shelves, progress and notes are saved per user and read back", async () => {
  const s = { shelves: { pride: "reading" }, progress: { pride: 2 }, notes: [{ id: "n1", bookId: "pride", type: "bookmark", page: 2 }] };
  assert.equal((await call("PUT", "/api/state", { token: T.ria, body: s })).status, 200);
  assert.deepEqual((await call("GET", "/api/state", { token: T.ria })).data.state, s);
  assert.equal((await call("GET", "/api/state", { token: T.sam })).data.state, null);
});
test("reviews: ratings are saved, one review per user per book", async () => {
  await call("POST", "/api/reviews", { token: T.ria, body: { bookId: "pride", rating: 5, comment: "great" } });
  await call("POST", "/api/reviews", { token: T.ria, body: { bookId: "pride", rating: 4, comment: "good" } });
  const r = await call("POST", "/api/reviews", { token: T.sam, body: { bookId: "pride", rating: 3, comment: "ok" } });
  assert.equal(r.data.reviews.filter(x => x.bookId === "pride").length, 2);
  assert.equal((await call("POST", "/api/reviews", { token: T.sam, body: { bookId: "pride", rating: 9 } })).status, 400);
});
test("admin: can promote a reader to admin; a reader cannot", async () => {
  const users = (await call("GET", "/api/users", { token: T.admin })).data.users, sam = users.find(u => u.email === "sam@test.com");
  assert.equal((await call("PATCH", "/api/users/" + sam.id, { token: T.sam, body: { role: "admin" } })).status, 403);
  assert.equal((await call("PATCH", "/api/users/" + sam.id, { token: T.admin, body: { role: "admin" } })).data.user.role, "admin");
});
