/* Mina kontroller: spara flera kontroller på telefonen, återuppta senare och dela som fil.
   Fristående tillägg som arbetar mot appens lagring (localStorage + IndexedDB "photos").
   Konfigureras med window.KONTROLL = { id, stateKey, db, label }. */
(function () {
  var CFG = window.KONTROLL;
  if (!CFG) return;

  var LS = window.localStorage;
  var P = Storage.prototype;
  var origSet = P.setItem, origGet = P.getItem, origRemove = P.removeItem;
  var locked = false;
  var ACTIVE = CFG.id + "-aktiv-kontroll";

  // Under byte av kontroll får appens egen autospar inte skriva över det vi lägger in.
  // Låsta utrymmen: varje del och varje kontroll har sin egen lista (appens kod använder nyckeln "skyddsrum-last-v1").
  var LASTKEY = "skyddsrum-last-" + CFG.id;
  var MTSKEY = CFG.stateKey + "-mts"; // tidpunkt för senaste ändring per punkt/rad (för sammanslagning)
  function mapKey(k) { return k === "skyddsrum-last-v1" ? LASTKEY : k; }
  P.getItem = function (k) { return origGet.call(this, mapKey(k)); };
  P.setItem = function (k, v) {
    if (k === CFG.stateKey) { if (locked) return; try { stampChanges(v); } catch (e) {} }
    return origSet.call(this, mapKey(k), v);
  };
  // "Ny kontroll" i appen (rensa allt) kopplar loss den aktiva sparade kontrollen.
  P.removeItem = function (k) {
    if (k === CFG.stateKey) { if (locked) return; try { origRemove.call(LS, ACTIVE); origRemove.call(LS, LASTKEY); origRemove.call(LS, MTSKEY); lastUnits = {}; } catch (e) {} }
    return origRemove.call(this, mapKey(k));
  };

  var C = { bg: "#17132b", card: "#231d40", brd: "#3b325f", amb: "#f59e0b", txt: "#efedf7", mut: "#9c96ba" };
  var SANS = "Nunito,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif";


  // ---------- sammanslagning: enheter, tidsstämplar, regler ----------
  var lastUnits = null;
  function stripUi(o) { if (!o || typeof o !== "object" || Array.isArray(o)) return o; var c = {}; Object.keys(o).forEach(function (k) { if (k !== "fo") c[k] = o[k]; }); return c; }
  function isEmptyV(v) {
    if (v == null || v === "" || v === false) return true;
    if (Array.isArray(v)) return v.length === 0;
    if (typeof v === "object") return Object.keys(v).every(function (k) { return isEmptyV(v[k]); });
    return false;
  }
  // En enhet = det som slås ihop som en helhet: ett fält, en kontrollpunkt, en åtgärdsrad osv.
  function unitsOf(st) {
    var U = {}; if (!st) return U;
    var f = st.fields || {};
    Object.keys(f).forEach(function (k) { U["fld:" + k] = f[k]; });
    if (CFG.id === "sk16") {
      var ids = {};
      ["st", "at", "notes", "fl", "lk"].forEach(function (m) { Object.keys(st[m] || {}).forEach(function (i) { ids[i] = 1; }); });
      Object.keys(ids).forEach(function (i) { var o = {}; ["st", "at", "notes", "fl", "lk"].forEach(function (m) { if (st[m] && st[m][i] !== undefined) o[m] = st[m][i]; }); U["p:" + i] = o; });
      Object.keys(st.fcheck || {}).forEach(function (i) { U["f:" + i] = st.fcheck[i]; });
    } else if (CFG.id === "sk16forsyn") {
      Object.keys(st.checks || {}).forEach(function (i) { U["c:" + i] = st.checks[i]; });
      (st.extra || []).forEach(function (x) { U["x:" + x.id] = stripUi(x); });
      U["comment"] = st.comment;
    } else {
      (st.actions || []).forEach(function (x) { U["a:" + x.id] = stripUi(x); });
      (st.equip || []).forEach(function (x) { U["e:" + x.id] = stripUi(x); });
      U["comment"] = st.comment;
    }
    return U;
  }
  function readMts() { try { return JSON.parse(origGet.call(LS, MTSKEY)) || {}; } catch (e) { return {}; } }
  function stampChanges(raw) {
    var st = null; try { st = JSON.parse(raw); } catch (e) { return; }
    var cur = unitsOf(st), now = Date.now(), mts = readMts(), changed = false;
    if (lastUnits === null) { var o = null; try { o = JSON.parse(origGet.call(LS, CFG.stateKey)); } catch (e) {} lastUnits = {}; var ou = unitsOf(o); Object.keys(ou).forEach(function (k) { lastUnits[k] = JSON.stringify(ou[k]); }); }
    var seen = {};
    Object.keys(cur).forEach(function (k) {
      var j = JSON.stringify(cur[k]); seen[k] = 1;
      if (lastUnits[k] !== j) {
        if (!(lastUnits[k] === undefined && isEmptyV(cur[k]))) { mts[k] = { t: now }; changed = true; }
        lastUnits[k] = j;
      }
    });
    Object.keys(lastUnits).forEach(function (k) {
      if (!seen[k]) { if (!isEmptyV(JSON.parse(lastUnits[k]))) { mts[k] = { t: now, d: 1 }; changed = true; } delete lastUnits[k]; }
    });
    if (changed) origSet.call(LS, MTSKEY, JSON.stringify(mts));
  }

  function labelOfUnit(k, st) {
    var t = k.slice(0, k.indexOf(":")), id = k.slice(k.indexOf(":") + 1), L = null;
    if (t === "fld") return "Uppgift: " + id;
    if (t === "p") return "Punkt " + id;
    if (t === "f") return "Förråd " + id;
    if (t === "c") return "Försynspunkt " + id;
    if (k === "comment") return "Kommentar";
    var arr = t === "a" ? st.actions : t === "e" ? st.equip : t === "x" ? st.extra : null;
    (arr || []).forEach(function (x) { if (x.id === id) L = x.label || x.place || ""; });
    return (t === "e" ? "Utrustning: " : t === "x" ? "Avvikelse: " : "Rad: ") + String(L || id).slice(0, 60);
  }
  function applyUnit(st, k, v) { // skriv in enheten k (v === undefined: ta bort)
    var t = k.slice(0, k.indexOf(":")), id = k.slice(k.indexOf(":") + 1);
    function setMap(m, key, val) { st[m] = st[m] || {}; if (val === undefined) delete st[m][key]; else st[m][key] = val; }
    function setArr(a, val) {
      st[a] = st[a] || []; var i = -1; st[a].forEach(function (x, n) { if (x.id === id) i = n; });
      if (val === undefined) { if (i >= 0) st[a].splice(i, 1); }
      else if (i >= 0) { var fo = st[a][i].fo; st[a][i] = JSON.parse(JSON.stringify(val)); if (fo !== undefined) st[a][i].fo = fo; }
      else st[a].unshift(JSON.parse(JSON.stringify(val)));
    }
    if (k === "comment") { st.comment = v == null ? "" : v; return; }
    if (t === "fld") { st.fields = st.fields || {}; if (v === undefined) delete st.fields[id]; else st.fields[id] = v; }
    else if (t === "p") { ["st", "at", "notes", "fl", "lk"].forEach(function (m) { setMap(m, id, v && v[m] !== undefined ? v[m] : undefined); }); }
    else if (t === "f") setMap("fcheck", id, v);
    else if (t === "c") setMap("checks", id, v);
    else if (t === "a") setArr("actions", v);
    else if (t === "e") setArr("equip", v);
    else if (t === "x") setArr("extra", v);
  }
  // Slår ihop två kontroller. Samma enhet ändrad på båda sidor: den senast ändrade gäller (lika: din egen).
  function mergeStates(loc, rem) { // { st, mts, ts }
    var out = JSON.parse(JSON.stringify(loc.st || {})), mts = {}, A = unitsOf(loc.st), B = unitsOf(rem.st), keys = {}, stat = { nya: 0, andrade: 0, krockar: [] };
    Object.keys(A).concat(Object.keys(B)).concat(Object.keys(loc.mts || {})).concat(Object.keys(rem.mts || {})).forEach(function (k) { if (k !== "__sync") keys[k] = 1; });
    var sync = Math.max((loc.mts && loc.mts.__sync && loc.mts.__sync.t) || 0, (rem.mts && rem.mts.__sync && rem.mts.__sync.t) || 0); // då kopiorna senast var lika
    function ts(side, k, empty) { var m = side.mts && side.mts[k]; return m ? m.t : (empty ? 0 : (side.ts || 0)); }
    Object.keys(keys).forEach(function (k) {
      var a = A[k], b = B[k], ae = isEmptyV(a), be = isEmptyV(b), la = loc.mts && loc.mts[k], lb = rem.mts && rem.mts[k];
      if (ae && be) { if (la || lb) mts[k] = (la && (!lb || la.t >= lb.t)) ? la : lb; return; }
      if (JSON.stringify(a) === JSON.stringify(b)) { mts[k] = (la && (!lb || la.t >= lb.t)) ? la : lb || la; return; }
      var ta = ts(loc, k, ae), tb = ts(rem, k, be), takeRem;
      if (ae) takeRem = !(la && ta > tb);                 // jag har tömt/tagit bort senare än filens ändring?
      else if (be) takeRem = !!(lb && tb > ta);           // filen har tömt/tagit bort senare än min ändring?
      else { takeRem = tb > ta; if (ta > sync && tb > sync) stat.krockar.push({ k: k, filen: takeRem, tA: ta, tB: tb }); }
      if (takeRem) { applyUnit(out, k, be ? undefined : B[k]); mts[k] = lb || { t: tb }; if (ae) stat.nya++; else stat.andrade++; }
      else mts[k] = la || { t: ta };
    });
    out.ts = Date.now(); mts.__sync = { t: out.ts };
    return { state: out, mts: mts, stat: stat };
  }
  function mergeLast(a, b) { // låsta utrymmen: union, samma punkt/id → senaste
    var la = [], lb = []; try { la = JSON.parse(a) || []; } catch (e) {} try { lb = JSON.parse(b) || []; } catch (e) {}
    var by = {}; la.concat(lb).forEach(function (x) { var key = x.src || x.id; var o = by[key]; if (!o || (x.ts || 0) > (o.ts || 0)) by[key] = x; });
    var res = Object.keys(by).map(function (k) { return by[k]; });
    return res.length ? JSON.stringify(res) : null;
  }

  // ---------- lagring ----------
  function idb(name, stores) {
    return new Promise(function (res, rej) {
      var r = indexedDB.open(name, 1);
      r.onupgradeneeded = function () {
        var db = r.result;
        stores.forEach(function (s) { if (!db.objectStoreNames.contains(s[0])) db.createObjectStore(s[0], { keyPath: s[1] }); });
      };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
  }
  var photoDb = function () { return idb(CFG.db, [["photos", "pid"]]); };
  var slotDb = function () { return idb(CFG.id + "-kontroller", [["slots", "id"], ["slotphotos", "id"]]); };
  function req(r) { return new Promise(function (res, rej) { r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; }); }
  function done(tx) { return new Promise(function (res, rej) { tx.oncomplete = function () { res(); }; tx.onerror = tx.onabort = function () { rej(tx.error); }; }); }

  function getPhotos() { return photoDb().then(function (db) { return req(db.transaction("photos").objectStore("photos").getAll()); }); }
  function setPhotos(list) {
    return photoDb().then(function (db) {
      var tx = db.transaction("photos", "readwrite"), st = tx.objectStore("photos");
      st.clear(); list.forEach(function (p) { st.put(p); });
      return done(tx);
    });
  }
  function listSlots() { return slotDb().then(function (db) { return req(db.transaction("slots").objectStore("slots").getAll()); }).then(function (l) { return l.sort(function (a, b) { return b.updated - a.updated; }); }); }
  function getSlot(id) {
    return slotDb().then(function (db) {
      var tx = db.transaction(["slots", "slotphotos"]);
      return Promise.all([req(tx.objectStore("slots").get(id)), req(tx.objectStore("slotphotos").get(id))]);
    }).then(function (r) { return { meta: r[0], photos: (r[1] && r[1].photos) || [] }; });
  }
  function putSlot(meta, photos) {
    return slotDb().then(function (db) {
      var tx = db.transaction(["slots", "slotphotos"], "readwrite");
      tx.objectStore("slots").put(meta); tx.objectStore("slotphotos").put({ id: meta.id, photos: photos });
      return done(tx);
    });
  }
  function delSlot(id) {
    return slotDb().then(function (db) {
      var tx = db.transaction(["slots", "slotphotos"], "readwrite");
      tx.objectStore("slots").delete(id); tx.objectStore("slotphotos").delete(id);
      return done(tx);
    });
  }

  // ---------- hjälpare ----------
  var uid = function () { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); };
  var flush = function () { try { window.dispatchEvent(new Event("pagehide")); } catch (e) {} };
  function curState() { var raw = origGet.call(LS, CFG.stateKey); try { return raw ? JSON.parse(raw) : null; } catch (e) { return null; } }
  var IGNORE = { ts: 1, tab: 1, idx: 1, datum: 1, utfort: 1, samman: 1 };
  function hasContent(v, key) {
    if (v == null || IGNORE[key]) return false;
    if (typeof v === "string") return v.trim() !== "";
    if (typeof v === "number") return true;
    if (typeof v === "boolean") return v;
    if (Array.isArray(v)) return v.some(function (x) { return hasContent(x); });
    if (typeof v === "object") return Object.keys(v).some(function (k) { return hasContent(v[k], k); });
    return false;
  }
  function titleOf(st) {
    var f = (st && st.fields) || {};
    var t = [f.skyddsrumsnr, f.adress || f.fastighet || f.kund].filter(Boolean).join(" - ");
    return t || "Namnlös kontroll";
  }
  function fmt(ts) { return ts ? new Date(ts).toLocaleString("sv-SE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : ""; }
  function safeName(s) { return String(s || "kontroll").replace(/[^\wÅÄÖåäö\- ]+/g, "_").replace(/\s+/g, "_").slice(0, 60); }
  function mb(n) { return n < 1048576 ? Math.max(1, Math.round(n / 1024)) + " kB" : (n / 1048576).toFixed(1).replace(".", ",") + " MB"; }

  // ---------- åtgärder ----------
  function snapshot() { // nuvarande kontroll som { state, photos }
    flush();
    return getPhotos().then(function (photos) { return { state: origGet.call(LS, CFG.stateKey), photos: photos, last: origGet.call(LS, LASTKEY), mts: origGet.call(LS, MTSKEY) }; });
  }
  function nonEmpty(s) {
    var st = null; try { st = s.state ? JSON.parse(s.state) : null; } catch (e) {}
    return !!st && (hasContent(st) || s.photos.length > 0);
  }
  function saveCurrent(name) {
    return snapshot().then(function (s) {
      if (!s.state) throw new Error("Det finns ingen pågående kontroll att spara.");
      var id = origGet.call(LS, ACTIVE) || uid();
      var st = JSON.parse(s.state);
      var meta = { id: id, name: name || titleOf(st), updated: Date.now(), state: s.state, last: s.last || null, mts: s.mts || null, nPhotos: s.photos.length };
      return putSlot(meta, s.photos).then(function () { origSet.call(LS, ACTIVE, id); return meta; });
    });
  }
  function saveCurrentIfUsed() {
    return snapshot().then(function (s) {
      if (!nonEmpty(s)) return null;
      var id = origGet.call(LS, ACTIVE) || uid();
      var st = JSON.parse(s.state);
      return getSlot(id).then(function (old) {
        var name = (old.meta && old.meta.name) || titleOf(st);
        var meta = { id: id, name: name, updated: Date.now(), state: s.state, last: s.last || null, mts: s.mts || null, nPhotos: s.photos.length };
        return putSlot(meta, s.photos).then(function () { return meta; });
      });
    });
  }
  function applyAndReload(state, photos, activeId, last, mts) {
    locked = true;
    return setPhotos(photos).then(function () {
      if (state) origSet.call(LS, CFG.stateKey, state); else origRemove.call(LS, CFG.stateKey);
      if (last) origSet.call(LS, LASTKEY, last); else origRemove.call(LS, LASTKEY);
      if (mts) origSet.call(LS, MTSKEY, typeof mts === "string" ? mts : JSON.stringify(mts)); else origRemove.call(LS, MTSKEY);
      if (activeId) origSet.call(LS, ACTIVE, activeId); else origRemove.call(LS, ACTIVE);
      location.reload();
    });
  }
  function openSlot(id) {
    return saveCurrentIfUsed().then(function () { return getSlot(id); }).then(function (r) {
      if (!r.meta) throw new Error("Kontrollen hittades inte.");
      return applyAndReload(r.meta.state, r.photos, id, r.meta.last, r.meta.mts);
    });
  }
  function newControl() {
    return saveCurrentIfUsed().then(function () { return applyAndReload(null, [], null); });
  }
  function buildFile(name, state, photos, last, mts) {
    var obj = { format: "kontroll", app: CFG.id, v: 1, name: name, exported: new Date().toISOString(), state: state, last: last || null, mts: mts || null, photos: photos };
    var blob = new Blob([JSON.stringify(obj)], { type: "application/json" });
    return { blob: blob, name: safeName(name) + ".json" };
  }
  function importMts(o) { // en importerad fil är utgångspunkt: markera när kopiorna var lika
    var m = {}; try { m = o.mts ? (typeof o.mts === "string" ? JSON.parse(o.mts) : o.mts) : {}; } catch (e) {}
    m.__sync = { t: Date.parse(o.exported) || Date.now() }; return JSON.stringify(m);
  }
  function importFile(file) {
    return file.text().then(function (txt) {
      var o; try { o = JSON.parse(txt); } catch (e) { throw new Error("Filen kunde inte läsas. Är det en kontrollfil?"); }
      if (!o || o.format !== "kontroll") throw new Error("Det här är inte en kontrollfil från någon av apparna.");
      if (o.app !== CFG.id) throw new Error("Filen kommer från en annan app (" + o.app + "). Öppna den i rätt app.");
      var meta = { id: uid(), name: o.name || "Importerad kontroll", updated: Date.now(), state: o.state, last: o.last || null, mts: importMts(o), nPhotos: (o.photos || []).length };
      return putSlot(meta, o.photos || []).then(function () { return meta; });
    });
  }

  // ---------- gränssnitt ----------
  function h(tag, props) {
    var el = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) {
      if (k === "style") Object.assign(el.style, props[k]);
      else if (k.indexOf("on") === 0) el.addEventListener(k.slice(2), props[k]);
      else if (k === "text") el.textContent = props[k];
      else el.setAttribute(k, props[k]);
    });
    for (var i = 2; i < arguments.length; i++) { var c = arguments[i]; if (c != null) el.appendChild(typeof c === "string" ? document.createTextNode(c) : c); }
    return el;
  }
  function btn(text, onclick, kind) {
    var bg = kind === "pri" ? C.amb : kind === "danger" ? "transparent" : "#3b325f";
    var col = kind === "pri" ? C.bg : kind === "danger" ? "#ef4444" : "#e4e1f0";
    return h("button", { text: text, onclick: onclick, type: "button", style: { background: bg, color: col, border: kind === "danger" ? "1px solid #ef444455" : "none", borderRadius: "8px", padding: "11px 12px", fontSize: "13px", fontWeight: "700", cursor: "pointer", fontFamily: SANS, flex: "1 1 auto" } });
  }

  var overlay = null, msg = "", shareBox = null, busy = "", mergeBox = null;

  // Förhandsgranska sammanslagning med en kontrollfil från en kollega
  function prepareMerge(file, cur) {
    return file.text().then(function (txt) {
      var o; try { o = JSON.parse(txt); } catch (e) { throw new Error("Filen kunde inte läsas. Är det en kontrollfil?"); }
      if (!o || o.format !== "kontroll") throw new Error("Det här är inte en kontrollfil från någon av apparna.");
      if (o.app !== CFG.id) throw new Error("Filen kommer från en annan del (" + o.app + "). Slå ihop i samma del som filen kommer från.");
      var rst = null; try { rst = o.state ? JSON.parse(o.state) : null; } catch (e) {}
      var lst = null; try { lst = cur.state ? JSON.parse(cur.state) : null; } catch (e) {}
      if (!rst) throw new Error("Filen innehåller ingen kontroll.");
      var rmts = null; if (o.mts) { try { rmts = typeof o.mts === "string" ? JSON.parse(o.mts) : o.mts; } catch (e) {} }
      var lmts = null; try { lmts = cur.mts ? JSON.parse(cur.mts) : null; } catch (e) {}
      var res = mergeStates({ st: lst, mts: lmts, ts: (lst && lst.ts) || 0 }, { st: rst, mts: rmts, ts: rst.ts || 0 });
      var have = {}; cur.photos.forEach(function (ph) { have[ph.pid] = 1; });
      var newPh = (o.photos || []).filter(function (ph) { return !have[ph.pid]; });
      var lf = (lst && lst.fields && lst.fields.skyddsrumsnr) || "", rf = (rst.fields && rst.fields.skyddsrumsnr) || "";
      var norm = function (x) { return String(x || "").toLowerCase().replace(/[^a-z0-9]/g, ""); };
      mergeBox = { name: o.name || "kontrollen", exported: o.exported, res: res, newPhotos: newPh, lastMerged: mergeLast(cur.last, o.last), lst: lst, rst: rst, other: !!(lf && rf && norm(lf) !== norm(rf)), lf: lf, rf: rf, photos: cur.photos.concat(newPh) };
    });
  }
  function applyMerge(curName) {
    var mb = mergeBox;
    return saveCurrentIfUsed().then(function () { return snapshot(); }).then(function (s) {
      var bid = uid();
      var meta = { id: bid, name: "Före sammanslagning – " + (curName || titleOf(mb.lst)), updated: Date.now(), state: s.state, last: s.last || null, mts: s.mts || null, nPhotos: s.photos.length };
      return putSlot(meta, s.photos);
    }).then(function () {
      var stt = mb.res.stat;
      try { origSet.call(LS, CFG.id + "-flash", "✅ Ändringarna från kollegan är inlagda: " + stt.nya + " nya, " + stt.andrade + " ändrade, " + mb.newPhotos.length + " nya foton." + (stt.krockar.length ? " " + stt.krockar.length + " punkt(er) ändrade av er båda – den senaste ändringen gäller." : "")); } catch (e) {}
      return applyAndReload(JSON.stringify(mb.res.state), mb.photos, origGet.call(LS, ACTIVE), mb.lastMerged, mb.res.mts);
    });
  }

  function close() { if (overlay) { overlay.remove(); overlay = null; } shareBox = null; mergeBox = null; msg = ""; }

  function run(label, fn) {
    busy = label; msg = ""; render();
    return Promise.resolve().then(fn).then(function (r) { busy = ""; render(); return r; }, function (e) { busy = ""; msg = "⚠️ " + (e && e.message ? e.message : e); render(); });
  }

  function prepareShare(title, getter) {
    run("Förbereder fil…", function () {
      return getter().then(function (d) {
        var f = buildFile(title, d.state, d.photos, d.last, d.mts);
        shareBox = { file: f, size: f.blob.size };
      });
    });
  }
  function doShare() {
    var f = shareBox.file;
    var file = new File([f.blob], f.name, { type: "application/json" });
    var p;
    if (navigator.canShare && navigator.canShare({ files: [file] })) p = navigator.share({ files: [file], title: f.name, text: "Kontroll från " + CFG.label });
    else {
      var a = document.createElement("a"); a.href = URL.createObjectURL(f.blob); a.download = f.name;
      document.body.appendChild(a); a.click(); a.remove(); p = Promise.resolve();
    }
    p.catch(function (e) { if (e && e.name !== "AbortError") { msg = "⚠️ Delning misslyckades: " + e.message; render(); } });
  }

  function render() {
    if (!overlay) return;
    Promise.all([listSlots(), snapshot()]).then(function (r) {
      var slots = r[0], cur = r[1];
      var active = origGet.call(LS, ACTIVE);
      var st = null; try { st = cur.state ? JSON.parse(cur.state) : null; } catch (e) {}
      var used = nonEmpty(cur);
      var activeMeta = slots.filter(function (s) { return s.id === active; })[0];
      var nameInput = h("input", { type: "text", value: activeMeta ? activeMeta.name : titleOf(st), placeholder: "Namn på kontrollen",
        style: { width: "100%", background: C.bg, border: "1px solid " + C.brd, borderRadius: "6px", color: C.txt, padding: "10px 11px", outline: "none", marginBottom: "8px", fontFamily: SANS } });
      var fileIn = h("input", { type: "file", accept: ".json,application/json", style: { display: "none" }, onchange: function (e) {
        var f = e.target.files && e.target.files[0]; e.target.value = "";
        if (f) run("Läser in fil…", function () { return importFile(f).then(function (m) { msg = "✅ \"" + m.name + "\" ligger nu i listan nedan. Tryck Öppna för att fortsätta."; }); });
      } });

      var box = h("div", { style: { background: C.bg, minHeight: "100%", padding: "calc(12px + env(safe-area-inset-top)) 14px calc(24px + env(safe-area-inset-bottom))", maxWidth: "680px", margin: "0 auto", fontFamily: SANS, color: C.txt } });
      box.appendChild(h("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" } },
        h("div", { text: "📁 Mina kontroller", style: { fontSize: "17px", fontWeight: "700", color: "#f8fafc" } }),
        h("button", { text: "Stäng ✕", onclick: close, type: "button", style: { background: "none", border: "none", color: C.mut, fontSize: "14px", cursor: "pointer", padding: "6px" } })));

      if (busy) box.appendChild(h("div", { text: busy, style: { color: C.amb, fontSize: "13px", marginBottom: "10px" } }));
      if (msg) box.appendChild(h("div", { text: msg, style: { fontSize: "13px", marginBottom: "10px", lineHeight: "1.4", color: msg.indexOf("⚠️") === 0 ? "#fca5a5" : "#86efac" } }));

      function sec(t, sub) {
        var d = h("div", { style: { margin: "20px 0 8px" } }, h("div", { text: t, style: { fontSize: "11px", letterSpacing: "1.5px", color: C.amb, fontWeight: "800" } }));
        if (sub) d.appendChild(h("div", { text: sub, style: { fontSize: "12px", color: C.mut, marginTop: "3px", lineHeight: "1.4" } }));
        return d;
      }
      function big(title, desc, onclick) {
        return h("button", { type: "button", onclick: onclick, style: { display: "block", width: "100%", textAlign: "left", background: "#3b325f", color: "#e4e1f0", border: "none", borderRadius: "10px", padding: "12px 14px", marginBottom: "8px", cursor: "pointer", fontFamily: SANS } },
          h("div", { text: title, style: { fontSize: "14px", fontWeight: "800" } }),
          h("div", { text: desc, style: { fontSize: "11px", marginTop: "3px", color: "#b3adcd", lineHeight: "1.4", fontWeight: "600" } }));
      }
      var mergeIn = h("input", { type: "file", accept: ".json,application/json", style: { display: "none" }, onchange: function (e) {
        var f = e.target.files && e.target.files[0]; e.target.value = "";
        if (f) run("Läser in filen…", function () { return prepareMerge(f, cur); });
      } });
      box.appendChild(mergeIn); box.appendChild(fileIn);

      // steg som väntar på svar: förhandsgranskning av sammanslagning och färdig fil, överst
      if (mergeBox) {
        var mbx = mergeBox, kr = mbx.res.stat.krockar;
        var mc = h("div", { style: { background: "#1d1836", border: "2px solid " + C.amb, borderRadius: "10px", padding: "12px", marginBottom: "14px" } });
        mc.appendChild(h("div", { text: "🔀 Lägg in ändringar från \"" + mbx.name + "\"", style: { fontSize: "15px", fontWeight: "800", color: C.amb, marginBottom: "4px" } }));
        if (mbx.exported) mc.appendChild(h("div", { text: "Filen skapades " + fmt(Date.parse(mbx.exported)), style: { fontSize: "11px", color: C.mut, marginBottom: "8px" } }));
        if (mbx.other) mc.appendChild(h("div", { text: "⚠️ Filen gäller " + mbx.rf + " men din kontroll gäller " + mbx.lf + ". Kontrollera att det är rätt fil.", style: { fontSize: "12px", color: "#fca5a5", marginBottom: "8px" } }));
        [["✚ " + mbx.res.stat.nya + " nya punkter eller rader från kollegan"],
         ["✎ " + mbx.res.stat.andrade + " ändringar från kollegan ersätter dina"],
         ["📷 " + mbx.newPhotos.length + " nya foton"],
         ["⚔️ " + kr.length + " ändrade av er båda – den senaste ändringen gäller"]].forEach(function (t) { mc.appendChild(h("div", { text: t[0], style: { fontSize: "13px", marginBottom: "4px" } })); });
        if (kr.length) {
          mc.appendChild(h("div", { text: "Punkter ni båda ändrat:", style: { fontSize: "11px", color: C.mut, margin: "8px 0 4px" } }));
          kr.slice(0, 25).forEach(function (x) {
            mc.appendChild(h("div", { text: "• " + labelOfUnit(x.k, x.filen ? mbx.rst : mbx.lst) + " – " + (x.filen ? "kollegans (" + fmt(x.tB) + ") är senare än din (" + fmt(x.tA) + ") och gäller" : "din (" + fmt(x.tA) + ") är senare än kollegans (" + fmt(x.tB) + ") och gäller"), style: { fontSize: "11px", color: "#e4e1f0", marginBottom: "2px", lineHeight: "1.35" } }));
          });
          if (kr.length > 25) mc.appendChild(h("div", { text: "… och " + (kr.length - 25) + " till", style: { fontSize: "11px", color: C.mut } }));
        }
        mc.appendChild(h("div", { text: "Din kontroll sparas först i listan som \"Före sammanslagning\", så inget går förlorat.", style: { fontSize: "11px", color: C.mut, margin: "10px 0" } }));
        mc.appendChild(h("div", { style: { display: "flex", gap: "8px" } },
          btn("✅ Lägg in ändringarna", function () { if (mbx.other && !window.confirm("Filen gäller ett annat skyddsrum. Lägg in ändå?")) return; run("Lägger in…", function () { return applyMerge(); }); }, "pri"),
          btn("Avbryt", function () { mergeBox = null; msg = ""; render(); })));
        box.appendChild(mc);
      }
      if (shareBox) {
        box.appendChild(h("div", { style: { background: "#052e16", border: "2px solid #22c55e", borderRadius: "10px", padding: "12px", marginBottom: "14px" } },
          h("div", { text: "✅ Filen är klar (" + mb(shareBox.size) + ")", style: { fontSize: "14px", fontWeight: "800", color: "#86efac", marginBottom: "4px" } }),
          h("div", { text: shareBox.file.name, style: { fontSize: "11px", color: C.mut, marginBottom: "8px", wordBreak: "break-all" } }),
          h("div", { text: "Tryck nedan och skicka filen via mejl, Teams eller OneDrive.", style: { fontSize: "12px", color: "#bbf7d0", marginBottom: "8px" } }),
          h("div", { style: { display: "flex", gap: "8px" } }, btn("📤 Skicka / spara filen", doShare, "pri"), btn("Klar", function () { shareBox = null; render(); }))));
      }

      // 1. den här kontrollen
      box.appendChild(sec("DEN HÄR KONTROLLEN"));
      var curCard = h("div", { style: { background: C.card, border: "1px solid " + C.brd, borderRadius: "10px", padding: "12px" } });
      curCard.appendChild(h("div", { text: used ? titleOf(st) : "Tom kontroll (inget ifyllt ännu)", style: { fontSize: "16px", fontWeight: "800", marginBottom: "2px" } }));
      curCard.appendChild(h("div", { text: cur.photos.length + " foton · " + (activeMeta ? "sparad på telefonen " + fmt(activeMeta.updated) : "ännu inte sparad på telefonen"), style: { fontSize: "12px", color: C.mut, marginBottom: "10px" } }));
      if (used) curCard.appendChild(nameInput);
      curCard.appendChild(h("div", { style: { display: "flex", gap: "8px", flexWrap: "wrap" } },
        used ? btn("💾 Spara på telefonen", function () { run("Sparar…", function () { return saveCurrent(nameInput.value.trim()).then(function (m) { msg = "✅ Sparad som \"" + m.name + "\"."; }); }); }, "pri") : null,
        btn("➕ Ny kontroll", function () {
          if (used && !window.confirm("Den nuvarande kontrollen sparas först i listan. Starta en ny, tom kontroll?")) return;
          run("Sparar och startar ny…", newControl);
        })));
      box.appendChild(curCard);

      // 2. samarbete
      box.appendChild(sec("SAMARBETE – FLERA PÅ SAMMA BESIKTNING", "Dela upp arbetet. Var och en skickar sin fil, och någon lägger in de andras ändringar i sin kontroll."));
      box.appendChild(big("📤 Skicka min kontroll som fil", "Skapar en fil som du skickar till kollegan (mejl, Teams eller OneDrive).", function () { prepareShare(nameInput.value.trim() || titleOf(st), snapshot); }));
      box.appendChild(big("🔀 Lägg in kollegas ändringar", "Välj kollegans fil. Kollegans nya punkter och foton läggs in i din kontroll. Ändrar ni samma punkt gäller den senaste ändringen.", function () {
        if (!used) { msg = "⚠️ Fyll i något i kontrollen först, eller använd \"Hämta in en hel kontroll\" längst ner."; render(); return; }
        mergeIn.click();
      }));

      // 3. sparade
      var others = slots.filter(function (x) { return x.id !== active; });
      box.appendChild(sec("ANDRA SPARADE KONTROLLER (" + others.length + ")", "Kontroller på den här telefonen som du kan öppna och fortsätta på."));
      if (!others.length) box.appendChild(h("div", { text: "Inga andra sparade kontroller ännu.", style: { fontSize: "13px", color: C.mut, marginBottom: "12px" } }));
      others.forEach(function (s) {
        var isActive = s.id === active;
        box.appendChild(h("div", { style: { background: C.card, border: "1px solid " + (isActive ? C.amb + "88" : C.brd), borderRadius: "10px", padding: "12px", marginBottom: "8px" } },
          h("div", { text: s.name + (isActive ? "  · pågår nu" : ""), style: { fontSize: "14px", fontWeight: "700", marginBottom: "2px", color: isActive ? C.amb : C.txt } }),
          h("div", { text: "Uppdaterad " + fmt(s.updated) + " · " + (s.nPhotos || 0) + " foton", style: { fontSize: "11px", color: C.mut, marginBottom: "10px" } }),
          h("div", { style: { display: "flex", gap: "8px" } },
            isActive ? null : btn("Öppna", function () {
              if (!window.confirm("Öppna \"" + s.name + "\"? Den pågående kontrollen sparas först i listan.")) return;
              run("Öppnar…", function () { return openSlot(s.id); });
            }, "pri"),
            btn("📤 Skicka", function () { prepareShare(s.name, function () { return getSlot(s.id).then(function (r) { return { state: r.meta.state, photos: r.photos, last: r.meta.last, mts: r.meta.mts }; }); }); }),
            btn("🗑", function () {
              if (!window.confirm("Ta bort \"" + s.name + "\" från listan? Det går inte att ångra.")) return;
              run("Tar bort…", function () { return delSlot(s.id).then(function () { if (origGet.call(LS, ACTIVE) === s.id) origRemove.call(LS, ACTIVE); }); });
            }, "danger"))));
      });
      box.appendChild(big("📥 Hämta in en hel kontroll från fil", "Lägger en kollegas kontroll i listan ovan som en egen kontroll. Den slås inte ihop med din.", function () { fileIn.click(); }));

      overlay.innerHTML = ""; overlay.appendChild(box);
      if (mergeBox || shareBox || msg) overlay.scrollTop = 0;
    }).catch(function (e) { overlay.innerHTML = ""; overlay.appendChild(h("div", { text: "Kunde inte läsa lagringen: " + (e && e.message ? e.message : e), style: { color: "#fca5a5", padding: "20px" } })); });
  }

  function open() {
    if (overlay) return;
    flush();
    overlay = h("div", { style: { position: "fixed", inset: "0", background: C.bg, zIndex: "400", overflowY: "auto", WebkitOverflowScrolling: "touch" } });
    document.body.appendChild(overlay);
    render();
  }

  // ---------- start från startsidan (öppna sparad / ny kontroll för uppdraget) ----------
  (function boot() {
    var raw = origGet.call(LS, CFG.id + "-start");
    if (!raw) return;
    origRemove.call(LS, CFG.id + "-start");
    var p; try { p = JSON.parse(raw); } catch (e) { return; }
    if (!p) return;
    if (p.open) { locked = true; openSlot(p.open).catch(function () { locked = false; }); return; }
    if (p.fresh) {
      locked = true;
      saveCurrentIfUsed().then(function () { return applyAndReload(JSON.stringify({ fields: p.fields || {} }), [], null); })
        .catch(function () { locked = false; });
    }
  })();

  (function flash() {
    var t = origGet.call(LS, CFG.id + "-flash"); if (!t) return; origRemove.call(LS, CFG.id + "-flash");
    function show() {
      var d = h("div", { text: t, style: { position: "fixed", left: "12px", right: "12px", top: "calc(12px + env(safe-area-inset-top))", zIndex: "500", background: "#052e16", border: "2px solid #22c55e", color: "#bbf7d0", borderRadius: "10px", padding: "12px 14px", fontSize: "13px", fontWeight: "700", fontFamily: SANS, lineHeight: "1.4" }, onclick: function () { d.remove(); } });
      document.body.appendChild(d); setTimeout(function () { d.remove(); }, 12000);
    }
    if (document.body) show(); else document.addEventListener("DOMContentLoaded", show);
  })();

  function addButton() {
    if (document.getElementById("kontroll-fab")) return;
    var b = h("button", { id: "kontroll-fab", type: "button", title: "Mina kontroller", "aria-label": "Mina kontroller", text: "📁", onclick: open,
      style: { position: "fixed", right: "10px", bottom: "calc(92px + env(safe-area-inset-bottom))", width: "46px", height: "46px", borderRadius: "23px", background: C.card, border: "2px solid " + C.amb, color: C.txt, fontSize: "20px", zIndex: "150", cursor: "pointer", boxShadow: "0 2px 12px #000a" } });
    document.body.appendChild(b);
  }
  if (document.body) addButton(); else document.addEventListener("DOMContentLoaded", addButton);
})();
