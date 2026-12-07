"use strict";
/* UNIT TESTS: each function in lib.js is tested alone, with no server and no files. Run: npm test */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const lib = require("../lib");

const admin = { id: "a1", role: "admin" }, reader = { id: "r1", role: "reader" }, other = { id: "r2", role: "reader" };
const catalogueBook = { id: "b1", scope: "catalogue", owner: "a1" };
const privateBook = { id: "b2", scope: "private", owner: "r1" };

test("password: correct password is accepted", () => assert.equal(lib.checkPassword("secret1", lib.hashPassword("secret1")), true));
test("password: wrong password is rejected", () => assert.equal(lib.checkPassword("nope", lib.hashPassword("secret1")), false));
test("password: same password gives different hashes (salted)", () => assert.notEqual(lib.hashPassword("secret1"), lib.hashPassword("secret1")));
test("password: stored hash never contains the plain password", () => assert.ok(!lib.hashPassword("secret1").includes("secret1")));
test("password: broken stored value is rejected, not a crash", () => assert.equal(lib.checkPassword("x", "garbage"), false));

test("token: valid token returns the user id", () => assert.equal(lib.verifyToken("k", lib.signToken("k", "u1")), "u1"));
test("token: tampered token is rejected", () => {
  const t = lib.signToken("k", "u1"), [p, s] = t.split(".");
  const evil = Buffer.from(JSON.stringify({ u: "admin", e: Date.now() + 1e9 })).toString("base64url");
  assert.equal(lib.verifyToken("k", evil + "." + s), null);
  assert.equal(lib.verifyToken("k", p + "." + s + "x"), null);
});
test("token: signed with another secret is rejected", () => assert.equal(lib.verifyToken("other", lib.signToken("k", "u1")), null));
test("token: expired token is rejected", () => assert.equal(lib.verifyToken("k", lib.signToken("k", "u1", 1000, 0), 5000), null));
test("token: empty or missing token is rejected", () => { assert.equal(lib.verifyToken("k", ""), null); assert.equal(lib.verifyToken("k", undefined), null); });

test("validation: emails", () => {
  assert.equal(lib.validEmail("a@b.com"), true);
  assert.equal(lib.validEmail("not-an-email"), false);
  assert.equal(lib.validEmail("a@b"), false);
});
test("validation: password needs at least 6 characters", () => { assert.equal(lib.validPassword("123456"), true); assert.equal(lib.validPassword("12345"), false); assert.equal(lib.validPassword(), false); });

test("access: every user can see a catalogue (admin) book", () => { for (const u of [admin, reader, other]) assert.equal(lib.canSeeBook(catalogueBook, u), true); });
test("access: a private book is visible only to its owner", () => {
  assert.equal(lib.canSeeBook(privateBook, reader), true);
  assert.equal(lib.canSeeBook(privateBook, other), false);
  assert.equal(lib.canSeeBook(privateBook, admin), false);
});
test("upload scope: admin can publish to the catalogue", () => assert.equal(lib.uploadScope("catalogue", admin), "catalogue"));
test("upload scope: reader asking for catalogue is downgraded to private", () => assert.equal(lib.uploadScope("catalogue", reader), "private"));
test("upload scope: default is private", () => assert.equal(lib.uploadScope(undefined, admin), "private"));
test("delete: owner can delete, other reader cannot", () => { assert.equal(lib.canDeleteBook(privateBook, reader), true); assert.equal(lib.canDeleteBook(privateBook, other), false); });
test("delete: admin can delete catalogue books but not another user's private book", () => { assert.equal(lib.canDeleteBook(catalogueBook, admin), true); assert.equal(lib.canDeleteBook(privateBook, admin), false); });
test("delete: reader cannot delete a catalogue book", () => assert.equal(lib.canDeleteBook(catalogueBook, reader), false));
