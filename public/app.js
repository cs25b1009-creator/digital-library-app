"use strict";
/* ============ DATA LAYER ============
   Sample public-domain books are in books.js. Admin and reader PDFs live on the server. */

/* ============ SERVICE LAYER: session, API, sync ============ */
try { pdfjsLib.GlobalWorkerOptions.workerSrc = window.LOCAL_LIBS ? "libs/pdf.worker.min.js" : "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js"; } catch (e) {}
let ME = null, SERVER = [], REVIEWS = [], S = { shelves: {}, progress: {}, notes: [] }, saveT = null, FLIP = null;
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const toast = m => { const t = document.createElement("div"); t.className = "toast"; t.textContent = m; document.body.appendChild(t); setTimeout(() => t.remove(), 3500); };
const P = { get() { try { return JSON.parse(localStorage.getItem("prefs")) || { size: 20, theme: "light" }; } catch (e) { return { size: 20, theme: "light" }; } },
  set(p) { try { localStorage.setItem("prefs", JSON.stringify(p)); } catch (e) {} } };

async function api(method, url, body, rawBody) {
  const h = {}, t = localStorage.getItem("tok");
  if (t) h.Authorization = "Bearer " + t;
  let b;
  if (rawBody) { b = rawBody; h["Content-Type"] = "application/pdf"; }
  else if (body) { b = JSON.stringify(body); h["Content-Type"] = "application/json"; }
  const r = await fetch(url, { method, headers: h, body: b });
  if (r.status === 401 && t && url !== "/api/login") {         // session expired -> back to sign in
    localStorage.removeItem("tok"); ME = null; location.hash = "#login";
    throw new Error("Session expired. Please sign in again.");
  }
  const d = (r.headers.get("content-type") || "").includes("json") ? await r.json() : r;
  if (!r.ok) throw new Error((d && d.error) || r.statusText);
  return d;
}
function saveState() {                                          // shelves/progress/notes follow the user to every device
  clearTimeout(saveT);
  saveT = setTimeout(() => api("PUT", "/api/state", S).catch(() => {}), 700);
}
async function loadAll() {
  const [a, b, c] = await Promise.all([api("GET", "/api/books"), api("GET", "/api/state"), api("GET", "/api/reviews")]);
  SERVER = a.books; REVIEWS = c.reviews;
  S = Object.assign({ shelves: {}, progress: {}, notes: [] }, b.state || {});
}
async function uploadPdf(file, meta) {
  try {
    toast("Uploading…");
    const buf = await file.arrayBuffer();
    const doc = await pdfjsLib.getDocument({ data: new Uint8Array(buf.slice(0)) }).promise;
    const q = new URLSearchParams({ title: meta.title || file.name.replace(/\.pdf$/i, "").replace(/[_-]+/g, " "), author: meta.author || "", genre: meta.genre || "", pages: doc.numPages, scope: meta.scope || "private" });
    const r = await api("POST", "/api/books?" + q, null, buf);
    SERVER.unshift({ ...r.book, mine: true }); toast("Uploaded");
    return r.book;
  } catch (e) { console.error(e); toast("Upload failed: " + e.message); return null; }
}

/* ============ CORE LOGIC: books, shelves, search, reviews, recommendations ============ */
const LAB = { want: "Want to Read", reading: "Reading", finished: "Finished", archived: "Archived" };   // Available = no status
const ALL = () => [...SERVER, ...BOOKS.map(b => ({ ...b, sample: true, scope: "sample" }))];
const byId = id => ALL().find(b => b.id === id);
const match = (b, q) => !q || (b.title + " " + b.author + " " + b.genre).toLowerCase().includes(q.trim().toLowerCase());
const PC = new Map();
function paginate(text, words = 30) {
  const w = text.replace(/\n\n/g, " ¶ ").split(/\s+/), pages = []; let cur = [];
  for (const t of w) { cur.push(t); if (cur.length >= words) { pages.push(cur); cur = []; } }
  if (cur.length) pages.push(cur);
  return pages.map(p => p.join(" ").replace(/ ¶ /g, "\n\n").replace(/^¶ |¶$/g, "").trim());
}
const pagesOf = b => { if (!PC.has(b.id)) PC.set(b.id, paginate(b.text)); return PC.get(b.id); };
const pc = b => b.pdf ? b.pages : pagesOf(b).length;
const rating = b => { const r = REVIEWS.filter(x => x.bookId === b.id); return r.length ? (r.reduce((s, x) => s + x.rating, 0) / r.length).toFixed(1) : (b.rating || 0); };
const pct = b => { const s = S.shelves[b.id]; return s === "finished" ? 100 : s === "reading" ? Math.min(99, Math.round((S.progress[b.id] || 0) / (pc(b) + 1) * 100)) : 0; };
const setStatus = (id, s) => { if (s) S.shelves[id] = s; else delete S.shelves[id]; saveState(); };
const reco = () => { const w = {}; ALL().forEach(b => { const s = S.shelves[b.id]; if (s && s !== "archived") w[b.genre] = (w[b.genre] || 0) + 1; });
  return ALL().filter(b => !S.shelves[b.id]).map(b => ({ b, s: (w[b.genre] || 0) * 2 + +rating(b) })).sort((x, y) => y.s - x.s).slice(0, 8).map(x => x.b); };

/* ============ UI LAYER ============ */
const cover = b => `<div class="cover" style="background:linear-gradient(160deg,hsl(${b.hue} 45% 34%),hsl(${b.hue} 50% 18%))"><span>${esc(b.genre)}</span><div><b>${esc(b.title)}</b><i></i></div><span>${esc(b.author)}</span></div>`;
const card = b => { const p = pct(b), r = rating(b);
  return `<a class="card" href="#book-${b.id}">${cover(b)}<div class="meta"><b>${esc(b.title)}</b><small>${esc(b.author)}${+r ? " · ★ " + r : ""}</small>${p ? `<div class="mini"><div style="width:${p}%"></div></div>` : ""}</div></a>`; };
const hrow = l => l.length ? `<div class="hrow">${l.map(card).join("")}</div>` : "";

function setTabs(h) {
  const t = $("#tabs");
  if (!ME || h === "login" || h.startsWith("read-")) { t.hidden = true; return; }
  t.hidden = false; const on = x => h === x ? "on" : "", ad = ME.role === "admin";
  t.innerHTML = `<a href="#now" class="${on("now")}"><b>📖</b>Reading Now</a><a href="#library" class="${on("library")}"><b>📚</b>Library</a><a href="#store" class="${on("store")}"><b>🔍</b>Discover</a><a href="#account" class="${on("account")}"><b>${ad ? "🛠" : "👤"}</b>${ad ? "Admin" : "Account"}</a>`;
}

function viewLogin() {
  let mode = "reader", reg = false;
  const draw = () => {
    const isReg = reg && mode === "reader";
    $("#app").innerHTML = `<div class="login"><div class="logo">📚</div><h1>Digital Library</h1><p class="sub">Read anywhere. Sign in to continue.</p>
    <div class="seg"><button data-m="reader" class="${mode === "reader" ? "on" : ""}">Reader</button><button data-m="admin" class="${mode === "admin" ? "on" : ""}">Admin</button></div>
    ${isReg ? `<input type="text" id="nm" placeholder="Your name" autocomplete="name">` : ""}
    <input type="email" id="em" placeholder="Email" autocomplete="username"><input type="password" id="pw" placeholder="Password" autocomplete="current-password">
    <button class="primary big" id="go">${isReg ? "Create account" : "Sign in"}</button>
    ${mode === "reader" ? `<button class="link" id="tg">${reg ? "I already have an account" : "Create a reader account"}</button>` : ""}
    <p class="hint">Demo: ${mode === "admin" ? "admin@library.local / admin123" : "reader@library.local / reader123"}</p></div>`;
    $(".seg").onclick = e => { if (e.target.dataset.m) { mode = e.target.dataset.m; reg = false; draw(); } };
    const tg = $("#tg"); if (tg) tg.onclick = () => { reg = !reg; draw(); };
    const go = async () => {
      try {
        const body = { email: $("#em").value.trim(), password: $("#pw").value };
        if (isReg) body.name = $("#nm").value.trim();
        const d = await api("POST", isReg ? "/api/register" : "/api/login", body);
        if (d.user.role !== mode) throw new Error(mode === "admin" ? "This account is not an admin." : "Admins must use the Admin tab.");
        localStorage.setItem("tok", d.token); ME = d.user; await loadAll(); location.hash = "#now";
      } catch (e) { toast(e.message); }
    };
    $("#go").onclick = go; $("#pw").onkeydown = e => { if (e.key === "Enter") go(); };
  };
  draw();
}

function viewNow() {
  const bs = ALL(), rd = bs.filter(b => S.shelves[b.id] === "reading"), wt = bs.filter(b => S.shelves[b.id] === "want");
  const pages = Object.values(S.progress).reduce((a, n) => a + n, 0);
  $("#app").innerHTML = `<h1>Reading Now</h1><p class="sub">Hi ${esc(ME.name)} · ${pages} pages read</p>` +
    (rd.length ? `<h2>Continue</h2>${hrow(rd)}` : `<div class="panel"><b>Nothing in progress</b><p class="sub">Open a book from Library or Discover and it will appear here.</p></div>`) +
    (wt.length ? `<h2>Want to Read</h2>${hrow(wt)}` : "") + `<h2>Recommended for you</h2>${hrow(reco().slice(0, 6))}`;
}

let LQ = "", LF = "all";
function viewLibrary() {
  $("#app").innerHTML = `<h1>Library</h1><input type="search" id="q" class="search" placeholder="Search" value="${esc(LQ)}"><div class="chips" id="ch"></div><div id="ls"></div>`;
  const chips = [["all", "All"], ["reading", "Reading"], ["want", "Want to Read"], ["finished", "Finished"], ["archived", "Archived"], ["lib", "From Librarian"], ["mine", "My Uploads"]];
  const draw = () => {
    $("#ch").innerHTML = chips.map(([k, l]) => `<button class="chip ${LF === k ? "on" : ""}" data-k="${k}">${l}</button>`).join("");
    const list = ALL().filter(b => match(b, LQ)).filter(b => { const s = S.shelves[b.id];
      if (LF === "all") return !b.sample || s;                    // librarian books + my uploads + any shelved sample
      if (LF === "lib") return b.scope === "catalogue";
      if (LF === "mine") return b.mine;
      return s === LF; });
    $("#ls").innerHTML = list.length ? `<div class="grid">${list.map(card).join("")}</div>` : `<p class="sub">No books here yet.</p>`;
  };
  $("#q").oninput = e => { LQ = e.target.value; draw(); };
  $("#ch").onclick = e => { if (e.target.dataset.k) { LF = e.target.dataset.k; draw(); } };
  draw();
}

let SQ = "", SG = "All";
function viewStore() {
  $("#app").innerHTML = `<h1>Discover</h1><input type="search" id="q" class="search" placeholder="Search books, authors, genres" value="${esc(SQ)}"><div class="chips" id="ch"></div><div id="rs"></div>`;
  const draw = () => {
    const gs = ["All", ...new Set(ALL().map(b => b.genre))];
    $("#ch").innerHTML = gs.map(g => `<button class="chip ${SG === g ? "on" : ""}" data-g="${esc(g)}">${esc(g)}</button>`).join("");
    const r = ALL().filter(b => (SG === "All" || b.genre === SG) && match(b, SQ)), filt = SQ || SG !== "All";
    const top = [...ALL()].sort((a, b) => rating(b) - rating(a)).slice(0, 8);
    $("#rs").innerHTML = (filt ? "" : `<h2>Recommended for you</h2>${hrow(reco().slice(0, 8))}<h2>Top rated</h2>${hrow(top)}<h2>All books</h2>`) +
      (r.length ? `<div class="grid">${r.map(card).join("")}</div>` : `<p class="sub">No books match.</p>`);
  };
  $("#q").oninput = e => { SQ = e.target.value; draw(); };
  $("#ch").onclick = e => { if (e.target.dataset.g) { SG = e.target.dataset.g; draw(); } };
  draw();
}

function viewDetail(id) {
  const b = byId(id); if (!b) return (location.hash = "#library");
  const cur = S.shelves[id] || null, p = S.progress[id] || 0, revs = REVIEWS.filter(r => r.bookId === id), rt = rating(b), mine = revs.find(r => r.userId === ME.id);
  const owns = b.mine || (b.scope === "catalogue" && ME.role === "admin");
  $("#app").innerHTML = `<p><a href="javascript:history.back()">‹ Back</a></p><div class="detail">${cover(b)}<div>
    <h1>${esc(b.title)}</h1><p class="sub">${esc(b.author)}<br>${esc(b.genre)} · ${b.format || "EBook"} · ${pc(b)} pages${+rt ? " · ★ " + rt + " (" + revs.length + ")" : ""}</p>
    ${b.scope === "catalogue" ? `<span class="badge">From the librarian</span>` : b.mine ? `<span class="badge">Only you</span>` : ""}
    <div class="row"><button class="primary" id="read">${p ? "Continue" : "Read"}</button></div></div></div>
    <p>${esc(b.desc)}</p><p class="sub">Status: <b>${cur ? LAB[cur] : "Available"}</b></p>
    <div class="chips" id="sh">${Object.entries(LAB).map(([k, l]) => `<button class="chip ${cur === k ? "on" : ""}" data-s="${k}">${l}</button>`).join("")}${cur ? `<button class="chip" data-s="-">Remove</button>` : ""}</div>
    ${owns ? `<div class="row"><button class="btn" id="del">Delete book</button></div>` : ""}
    <div class="panel"><h3>Ratings & Reviews</h3><div class="row"><select id="rsel" style="width:auto">${[5, 4, 3, 2, 1].map(n => `<option value="${n}" ${mine && mine.rating === n ? "selected" : ""}>${"★".repeat(n)}</option>`).join("")}</select><input type="text" id="rc" placeholder="Write a review" value="${esc(mine ? mine.comment : "")}" style="flex:1;min-width:140px"><button class="primary" id="rsub">Post</button></div>
    ${revs.map(r => `<p><b>${esc(r.name)}</b> ${"★".repeat(r.rating)}<br>${esc(r.comment)}</p>`).join("") || `<p class="sub">No reviews yet.</p>`}</div>`;
  $("#read").onclick = () => (location.hash = "#read-" + id);
  $("#sh").onclick = e => { const s = e.target.dataset.s; if (s === undefined) return; setStatus(id, s === "-" ? null : s); viewDetail(id); };
  $("#rsub").onclick = async () => { try { REVIEWS = (await api("POST", "/api/reviews", { bookId: id, rating: +$("#rsel").value, comment: $("#rc").value.trim() })).reviews; viewDetail(id); } catch (e) { toast(e.message); } };
  const dl = $("#del"); if (dl) dl.onclick = async () => {
    if (dl.textContent !== "Tap again to delete") { dl.textContent = "Tap again to delete"; return; }
    try { await api("DELETE", "/api/books/" + id); SERVER = SERVER.filter(x => x.id !== id); setStatus(id, null); delete S.progress[id]; saveState(); location.hash = "#library"; } catch (e) { toast(e.message); }
  };
}

async function viewAccount() {
  const ad = ME.role === "admin", mineList = SERVER.filter(b => ad ? b.scope === "catalogue" || b.mine : b.mine);
  $("#app").innerHTML = `<h1>${ad ? "Admin" : "Account"}</h1>
  <div class="panel"><b>${esc(ME.name)}</b> <span class="badge">${ME.role}</span><p class="sub">${esc(ME.email)}</p></div>
  <div class="panel"><h3>${ad ? "Upload book to the library" : "Upload my own PDF"}</h3>
    <p class="sub">${ad ? "Every reader will see this book in their Library." : "Only you can see books you upload."}</p>
    <input type="file" id="af" accept="application/pdf">
    ${ad ? `<input type="text" id="at" placeholder="Title"><input type="text" id="aa" placeholder="Author"><input type="text" id="ag" placeholder="Genre">` : ""}
    <div class="row"><button class="primary" id="au">${ad ? "Upload to all readers" : "Upload"}</button></div></div>
  <div class="panel"><h3>${ad ? "Library books you manage" : "My uploads"} (${mineList.length})</h3>
    ${mineList.map(b => `<p><a href="#book-${b.id}">${esc(b.title)}</a> <span class="sub">· ${b.pages} pages · ${b.scope === "catalogue" ? "shared with all" : "private"}</span></p>`).join("") || `<p class="sub">Nothing yet.</p>`}</div>
  ${ad ? `<div class="panel"><h3>Manage users</h3><div id="ul" class="sub">Loading…</div></div>` : ""}
  <div class="row"><button class="btn" id="out">Sign out</button></div>`;
  $("#au").onclick = async () => {
    const f = $("#af").files[0]; if (!f) return toast("Choose a PDF first.");
    const v = i => ($(i) ? $(i).value.trim() : "");
    const b = await uploadPdf(f, { title: v("#at"), author: v("#aa"), genre: v("#ag"), scope: ad ? "catalogue" : "private" });
    if (b) viewAccount();
  };
  $("#out").onclick = () => { localStorage.removeItem("tok"); ME = null; SERVER = []; location.hash = "#login"; };
  if (ad) try {
    const us = (await api("GET", "/api/users")).users;
    $("#ul").innerHTML = `<table id="ut"><tr><th>Name</th><th>Email</th><th>Role</th><th></th></tr>${us.map(u => `<tr><td>${esc(u.name)}</td><td>${esc(u.email)}</td><td>${u.id === ME.id ? "admin (you)" : `<select data-u="${u.id}"><option value="reader" ${u.role === "reader" ? "selected" : ""}>reader</option><option value="admin" ${u.role === "admin" ? "selected" : ""}>admin</option></select>`}</td><td>${u.id === ME.id ? "" : `<button class="btn" data-rm="${u.id}">Remove</button>`}</td></tr>`).join("")}</table>`;
    const t = $("#ut");
    t.onchange = async e => { if (e.target.dataset.u) try { await api("PATCH", "/api/users/" + e.target.dataset.u, { role: e.target.value }); toast("Role updated"); } catch (x) { toast(x.message); } };
    t.onclick = async e => { const id = e.target.dataset.rm; if (!id) return;
      if (e.target.textContent !== "Sure?") { e.target.textContent = "Sure?"; return; }
      try { await api("DELETE", "/api/users/" + id); viewAccount(); } catch (x) { toast(x.message); } };
  } catch (e) { $("#ul").textContent = e.message; }
}

/* ---------- Reader: realistic 3D page-flip book ---------- */
const PDFBUF = new Map();
async function viewReader(id) {
  const b = byId(id); if (!b) return (location.hash = "#library");
  const prefs = P.get(), isPdf = !!b.pdf, tx = isPdf ? null : pagesOf(b), n = pc(b);
  let color = "y";
  $("#app").innerHTML = `<div id="reader" data-rt="${prefs.theme}">
    <div class="rbar"><button data-a="back">‹ Back</button><b class="rt">${esc(b.title)}</b><button data-a="aa">Aa</button><button data-a="notes">🔖</button></div>
    <div class="status" id="st">Opening book…</div>
    <div class="stage"><div class="book3d" id="b3d"><div id="flip"></div></div></div>
    <div class="rfoot"><button id="prev">‹</button><input type="range" id="rg" min="1" max="${n}" value="1"><div id="lbl"></div><button id="next">›</button></div>
    <div class="sheet" id="sh" hidden></div></div>`;
  const st = $("#st");
  if (typeof St === "undefined") { st.textContent = "The page-flip library could not load. Check your connection and reload."; return; }
  let doc = null;
  if (isPdf) {
    try {
      let buf = PDFBUF.get(id);
      if (!buf) { buf = await (await api("GET", `/api/books/${id}/file`)).arrayBuffer(); PDFBUF.set(id, buf); }
      doc = await pdfjsLib.getDocument({ data: new Uint8Array(buf.slice(0)) }).promise;
    } catch (e) { console.error(e); st.textContent = "Could not open this PDF: " + e.message; return; }
    if (location.hash !== "#read-" + id) return;
  }
  const cov = body => `<div class="page cover-page" data-density="hard" style="background:linear-gradient(160deg,hsl(${b.hue} 45% 34%),hsl(${b.hue} 50% 18%))"><div>${body}</div></div>`;
  const pg = [cov(`<h2>${esc(b.title)}</h2><i></i><p>${esc(b.author)}</p>`)];
  for (let i = 1; i <= n; i++) pg.push(`<div class="page paper"><div class="inner${isPdf ? " pdfp" : ""}" id="pp${i}">${isPdf ? `<div class="ph">Loading…</div>` : `<div class="txt" data-p="${i}" style="font-size:${prefs.size}px"></div>`}</div><span class="pno">${i}</span></div>`);
  if ((n + 2) % 2) pg.push(`<div class="page paper"></div>`);
  pg.push(cov(`<p>The End</p>`));
  const el = $("#flip"); el.innerHTML = pg.join("");
  const marks = () => { if (isPdf) return; const hs = S.notes.filter(x => x.bookId === id && x.type === "highlight");
    document.querySelectorAll(".txt").forEach(t => { const p = +t.dataset.p; let h = esc(tx[p - 1]);
      hs.filter(x => x.page === p).forEach(x => { h = h.replace(esc(x.text), `<mark class="c-${x.color || "y"}">` + esc(x.text) + "</mark>"); }); t.innerHTML = h; }); };
  marks();
  FLIP = new St.PageFlip(el, { width: 420, height: 580, size: "stretch", minWidth: 220, maxWidth: 520, minHeight: 320, maxHeight: 760, showCover: true, maxShadowOpacity: .6, flippingTime: 900, mobileScrollSupport: false, startPage: Math.min(S.progress[id] || 0, n) });
  FLIP.loadFromHTML(el.querySelectorAll(".page"));
  st.textContent = "Drag a page corner or tap ‹ ›";
  setTimeout(() => { st.textContent = ""; }, 3500);
  const done = new Set();
  async function renderPage(p) {                                     // lazy loading: only pages near the reader are drawn
    if (!doc || p < 1 || p > n || done.has(p)) return; done.add(p);
    try {
      const page = await doc.getPage(p), host = document.getElementById("pp" + p); if (!host) return;
      const w = page.getViewport({ scale: 1 }).width, vp = page.getViewport({ scale: Math.min(2.2, 560 * Math.min(devicePixelRatio || 1, 2) / w) });
      const c = document.createElement("canvas"); c.width = vp.width; c.height = vp.height;
      await page.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise;
      host.innerHTML = ""; host.appendChild(c);
    } catch (e) { done.delete(p); }
  }
  const upd = () => {
    const c = FLIP.getCurrentPageIndex(), p = Math.min(Math.max(c, 1), n);
    S.progress[id] = c; $("#rg").value = p; $("#lbl").textContent = `Page ${p} of ${n}`;
    const s = S.shelves[id]; if (c >= n) S.shelves[id] = "finished"; else if (!s || s === "want") S.shelves[id] = "reading";
    saveState(); for (let q = c - 2; q <= c + 5; q++) renderPage(q);
  };
  FLIP.on("flip", upd); upd();
  $("#prev").onclick = () => FLIP.flipPrev(); $("#next").onclick = () => FLIP.flipNext();
  $("#rg").onchange = e => { FLIP.turnToPage(+e.target.value); upd(); };

  const sh = $("#sh");
  const showAa = () => { sh.hidden = false; sh.innerHTML = `<h3>Appearance</h3>
    ${isPdf ? "" : `<div class="row"><button class="btn" data-f="-2">A−</button><button class="btn" data-f="2">A+</button><span class="sub">Text size</span></div>`}
    <div class="row">${[["light", "Paper"], ["sepia", "Sepia"], ["dark", "Night"]].map(([k, l]) => `<button class="chip ${prefs.theme === k ? "on" : ""}" data-t="${k}">${l}</button>`).join("")}</div>
    <div class="row"><button class="btn" data-x="1">Toggle 3D tilt</button><button class="btn" data-a="close">Close</button></div>`; };
  const showNotes = () => { const ns = S.notes.filter(x => x.bookId === id); sh.hidden = false;
    sh.innerHTML = `<h3>Bookmarks & Highlights</h3><input type="text" id="hn" placeholder="Note, or text to highlight (or select text on the page)">
    <div class="dots">${[["y", "#f6d365"], ["g", "#9be39b"], ["b", "#9cd0ff"], ["p", "#ffb3d1"]].map(([k, c]) => `<button data-c="${k}" class="${color === k ? "on" : ""}" style="background:${c}"></button>`).join("")}</div>
    <div class="row"><button class="primary" data-a="bm">🔖 Bookmark</button><button class="primary" data-a="hl">🖍 Highlight</button><button class="btn" data-a="close">Close</button></div>
    ${ns.map(x => `<p>${x.type === "bookmark" ? "🔖" : "🖍"} <b>p.${x.page}</b> ${esc(x.text || x.note || "")} <button class="btn" data-go="${x.page}">Go</button> <button class="btn" data-del="${x.id}">✕</button></p>`).join("") || `<p class="sub">Nothing saved yet.</p>`}`; marks(); };
  $("#reader").onclick = e => {
    const d = e.target.dataset, cur = Math.max(1, FLIP.getCurrentPageIndex());
    if (d.a === "back") location.hash = "#book-" + id;
    if (d.a === "aa") showAa();
    if (d.a === "notes") showNotes();
    if (d.a === "close") sh.hidden = true;
    if (d.f) { prefs.size = Math.max(14, Math.min(30, prefs.size + +d.f)); P.set(prefs); document.querySelectorAll(".txt").forEach(t => (t.style.fontSize = prefs.size + "px")); }
    if (d.t) { prefs.theme = d.t; P.set(prefs); $("#reader").dataset.rt = d.t; showAa(); }
    if (d.x) $("#b3d").classList.toggle("flat");
    if (d.c) { color = d.c; showNotes(); }
    if (d.a === "bm") { S.notes.push({ id: "n" + Date.now(), bookId: id, type: "bookmark", page: cur, note: ($("#hn").value || "").trim() }); saveState(); toast("Bookmarked page " + cur); showNotes(); }
    if (d.a === "hl") { const t = (window.getSelection().toString() || $("#hn").value).trim(); if (!t) return toast("Select text on the page or type it first.");
      S.notes.push({ id: "n" + Date.now(), bookId: id, type: "highlight", page: cur, text: t, color }); saveState(); toast("Highlight saved"); showNotes(); }
    if (d.go) { FLIP.turnToPage(+d.go); upd(); }
    if (d.del) { S.notes = S.notes.filter(x => x.id !== d.del); saveState(); showNotes(); }
  };
}

/* ============ ROUTER ============ */
document.addEventListener("keydown", e => { if (!location.hash.startsWith("#read-") || e.target.tagName === "INPUT") return;
  if (e.key === "ArrowRight" && FLIP) FLIP.flipNext(); if (e.key === "ArrowLeft" && FLIP) FLIP.flipPrev(); });
function route() {
  try { FLIP && FLIP.destroy(); } catch (e) {} FLIP = null;
  const h = location.hash.slice(1) || "now";
  if (!ME && h !== "login") { location.hash = "#login"; return; }   // verify session -> sign-in screen
  if (ME && h === "login") { location.hash = "#now"; return; }
  setTabs(h); window.scrollTo(0, 0);
  if (h === "login") viewLogin();
  else if (h.startsWith("book-")) viewDetail(h.slice(5));
  else if (h.startsWith("read-")) viewReader(h.slice(5));
  else if (h === "library") viewLibrary();
  else if (h === "store") viewStore();
  else if (h === "account") viewAccount();
  else viewNow();
}
async function boot() {
  if (localStorage.getItem("tok")) {
    try { ME = (await api("GET", "/api/me")).user; await loadAll(); }
    catch (e) {
      if (localStorage.getItem("tok")) {   // token still present: server or network problem, not an expired session
        ME = null; $("#app").innerHTML = `<div class="panel"><h3>Can't reach the library</h3><p class="sub">${esc(e.message)}. Check your connection.</p><button class="primary" onclick="location.reload()">Retry</button></div>`;
        return;
      }
    }
  }
  route();
}
window.addEventListener("hashchange", route);
if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) navigator.serviceWorker.register("sw.js").catch(() => {});
boot();

