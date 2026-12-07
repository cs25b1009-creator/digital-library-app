"use strict";
/* Pure business logic (no HTTP, no files). server.js uses these functions and tests/unit.test.js tests them. */
const crypto = require("crypto");

/* passwords */
const hashPassword = (pw, salt = crypto.randomBytes(16).toString("hex")) => salt + ":" + crypto.scryptSync(String(pw), salt, 32).toString("hex");
const checkPassword = (pw, stored) => {
  const [salt, hex] = String(stored).split(":");
  if (!salt || !hex) return false;
  const again = crypto.scryptSync(String(pw), salt, 32).toString("hex");
  return hex.length === again.length && crypto.timingSafeEqual(Buffer.from(hex), Buffer.from(again));
};

/* signed session tokens (valid 7 days by default) */
const signToken = (secret, userId, ttl = 7 * 864e5, now = Date.now()) => {
  const payload = Buffer.from(JSON.stringify({ u: userId, e: now + ttl })).toString("base64url");
  return payload + "." + crypto.createHmac("sha256", secret).update(payload).digest("base64url");
};
const verifyToken = (secret, token, now = Date.now()) => {
  const [payload, sig] = String(token || "").split(".");
  if (!payload || !sig) return null;
  const want = crypto.createHmac("sha256", secret).update(payload).digest("base64url");
  if (sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return null;
  try { const d = JSON.parse(Buffer.from(payload, "base64url")); return d.e > now ? d.u : null; } catch (e) { return null; }
};

/* validation */
const validEmail = e => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(e));
const validPassword = p => String(p || "").length >= 6;

/* access rules: the heart of "admin uploads reach every reader, reader uploads stay private" */
const canSeeBook = (book, user) => book.scope === "catalogue" || book.owner === user.id;
const canDeleteBook = (book, user) => book.owner === user.id || (book.scope === "catalogue" && user.role === "admin");
const uploadScope = (requested, user) => (requested === "catalogue" && user.role === "admin" ? "catalogue" : "private");

module.exports = { hashPassword, checkPassword, signToken, verifyToken, validEmail, validPassword, canSeeBook, canDeleteBook, uploadScope };
