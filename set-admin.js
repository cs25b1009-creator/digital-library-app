"use strict";
/* Change or create the admin login.
   1. Stop the server (Ctrl+C).
   2. Run:  node set-admin.js new-email@example.com NewPassword123 "Your Name"
   3. Start the server again.
   If an account with that email exists it becomes an admin with the new password; otherwise a new admin is created.
   Add  --remove-default  to also delete the built-in admin@library.local account. */
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const DATA = process.env.DATA_DIR || path.join(__dirname, "data"), DBF = path.join(DATA, "db.json");
const args = process.argv.slice(2), flags = args.filter(a => a.startsWith("--")), [email0, pw, name] = args.filter(a => !a.startsWith("--"));
if (!email0 || !pw) { console.log('Usage: node set-admin.js <email> <password> ["Name"] [--remove-default]'); process.exit(1); }
if (pw.length < 6) { console.log("Password must be at least 6 characters."); process.exit(1); }
if (!fs.existsSync(DBF)) { console.log("No database yet. Start the server once (node server.js), stop it, then run this again.\nOr set ADMIN_EMAIL and ADMIN_PASSWORD for the very first run."); process.exit(1); }
const email = email0.toLowerCase(), db = JSON.parse(fs.readFileSync(DBF, "utf8"));
const salt = crypto.randomBytes(16).toString("hex"), hash = salt + ":" + crypto.scryptSync(pw, salt, 32).toString("hex");
let u = db.users.find(x => x.email === email);
if (u) { u.pw = hash; u.role = "admin"; if (name) u.name = name; }
else db.users.push({ id: crypto.randomBytes(6).toString("hex"), name: name || "Librarian", email, role: "admin", pw: hash });
if (flags.includes("--remove-default") && email !== "admin@library.local") db.users = db.users.filter(x => x.email !== "admin@library.local");
fs.writeFileSync(DBF + ".tmp", JSON.stringify(db)); fs.renameSync(DBF + ".tmp", DBF);
console.log("Done. Admin login is now:  " + email + " / (the password you typed)");
