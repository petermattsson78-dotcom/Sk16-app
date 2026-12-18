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
  function mapKey(k) { return k === "skyddsrum-last-v1" ? LASTKEY : k; }
  P.getItem = function (k) { return origGet.call(this, mapKey(k)); };
  P.setItem = function (k, v) { if (locked && k === CFG.stateKey) return; return origSet.call(this, mapKey(k), v); };
  // "Ny kontroll" i appen (rensa allt) kopplar loss den aktiva sparade kontrollen.
  P.removeItem = function (k) {
    if (k === CFG.stateKey) { if (locked) return; try { origRemove.call(LS, ACTIVE); origRemove.call(LS, LASTKEY); } catch (e) {} }
    return origRemove.call(this, mapKey(k));
  };

  var C = { bg: "#060e1a", card: "#0c1a2e", brd: "#1a3050", amb: "#f59e0b", txt: "#e2e8f0", mut: "#64748b" };
  var SANS = "system-ui,-apple-system,'Segoe UI',Roboto,sans-serif";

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
    return getPhotos().then(function (photos) { return { state: origGet.call(LS, CFG.stateKey), photos: photos, last: origGet.call(LS, LASTKEY) }; });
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
      var meta = { id: id, name: name || titleOf(st), updated: Date.now(), state: s.state, last: s.last || null, nPhotos: s.photos.length };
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
        var meta = { id: id, name: name, updated: Date.now(), state: s.state, last: s.last || null, nPhotos: s.photos.length };
        return putSlot(meta, s.photos).then(function () { return meta; });
      });
    });
  }
  function applyAndReload(state, photos, activeId, last) {
    locked = true;
    return setPhotos(photos).then(function () {
      if (state) origSet.call(LS, CFG.stateKey, state); else origRemove.call(LS, CFG.stateKey);
      if (last) origSet.call(LS, LASTKEY, last); else origRemove.call(LS, LASTKEY);
      if (activeId) origSet.call(LS, ACTIVE, activeId); else origRemove.call(LS, ACTIVE);
      location.reload();
    });
  }
  function openSlot(id) {
    return saveCurrentIfUsed().then(function () { return getSlot(id); }).then(function (r) {
      if (!r.meta) throw new Error("Kontrollen hittades inte.");
      return applyAndReload(r.meta.state, r.photos, id, r.meta.last);
    });
  }
  function newControl() {
    return saveCurrentIfUsed().then(function () { return applyAndReload(null, [], null); });
  }
  function buildFile(name, state, photos, last) {
    var obj = { format: "kontroll", app: CFG.id, v: 1, name: name, exported: new Date().toISOString(), state: state, last: last || null, photos: photos };
    var blob = new Blob([JSON.stringify(obj)], { type: "application/json" });
    return { blob: blob, name: safeName(name) + ".json" };
  }
  function importFile(file) {
    return file.text().then(function (txt) {
      var o; try { o = JSON.parse(txt); } catch (e) { throw new Error("Filen kunde inte läsas. Är det en kontrollfil?"); }
      if (!o || o.format !== "kontroll") throw new Error("Det här är inte en kontrollfil från någon av apparna.");
      if (o.app !== CFG.id) throw new Error("Filen kommer från en annan app (" + o.app + "). Öppna den i rätt app.");
      var meta = { id: uid(), name: o.name || "Importerad kontroll", updated: Date.now(), state: o.state, last: o.last || null, nPhotos: (o.photos || []).length };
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
    var bg = kind === "pri" ? C.amb : kind === "danger" ? "transparent" : "#1a3050";
    var col = kind === "pri" ? C.bg : kind === "danger" ? "#ef4444" : "#cbd5e1";
    return h("button", { text: text, onclick: onclick, type: "button", style: { background: bg, color: col, border: kind === "danger" ? "1px solid #ef444455" : "none", borderRadius: "8px", padding: "11px 12px", fontSize: "13px", fontWeight: "700", cursor: "pointer", fontFamily: SANS, flex: "1 1 auto" } });
  }

  var overlay = null, msg = "", shareBox = null, busy = "";

  function close() { if (overlay) { overlay.remove(); overlay = null; } shareBox = null; msg = ""; }

  function run(label, fn) {
    busy = label; msg = ""; render();
    return Promise.resolve().then(fn).then(function (r) { busy = ""; render(); return r; }, function (e) { busy = ""; msg = "⚠️ " + (e && e.message ? e.message : e); render(); });
  }

  function prepareShare(title, getter) {
    run("Förbereder fil…", function () {
      return getter().then(function (d) {
        var f = buildFile(title, d.state, d.photos, d.last);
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

      // pågående
      var curCard = h("div", { style: { background: C.card, border: "1px solid " + C.brd, borderRadius: "10px", padding: "12px", marginBottom: "14px" } });
      curCard.appendChild(h("div", { text: "PÅGÅENDE KONTROLL", style: { fontSize: "9px", letterSpacing: "1.5px", color: C.mut, marginBottom: "6px" } }));
      curCard.appendChild(h("div", { text: used ? titleOf(st) : "Tom kontroll (inget ifyllt ännu)", style: { fontSize: "15px", fontWeight: "700", marginBottom: "2px" } }));
      curCard.appendChild(h("div", { text: cur.photos.length + " foton" + (activeMeta ? " · sparad i listan " + fmt(activeMeta.updated) : " · inte sparad i listan"), style: { fontSize: "12px", color: C.mut, marginBottom: "10px" } }));
      if (used) {
        curCard.appendChild(nameInput);
        curCard.appendChild(h("div", { style: { display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "8px" } },
          btn("💾 Spara i listan", function () { run("Sparar…", function () { return saveCurrent(nameInput.value.trim()).then(function (m) { msg = "✅ Sparad som \"" + m.name + "\"."; }); }); }, "pri"),
          btn("📤 Dela som fil", function () { prepareShare(nameInput.value.trim() || titleOf(st), snapshot); })));
      }
      curCard.appendChild(h("div", { style: { display: "flex", gap: "8px" } },
        btn("➕ Ny kontroll", function () {
          if (used && !window.confirm("Den nuvarande kontrollen sparas först i listan. Starta en ny, tom kontroll?")) return;
          run("Sparar och startar ny…", newControl);
        })));
      box.appendChild(curCard);

      // delningsfil klar
      if (shareBox) {
        box.appendChild(h("div", { style: { background: "#052e16", border: "1px solid #22c55e44", borderRadius: "10px", padding: "12px", marginBottom: "14px" } },
          h("div", { text: "✅ Filen är klar (" + mb(shareBox.size) + ")", style: { fontSize: "13px", color: "#86efac", marginBottom: "4px" } }),
          h("div", { text: shareBox.file.name, style: { fontSize: "11px", color: C.mut, marginBottom: "8px", wordBreak: "break-all" } }),
          h("div", { style: { display: "flex", gap: "8px" } }, btn("📤 Dela / spara filen", doShare, "pri"))));
      }

      // sparade
      box.appendChild(h("div", { text: "SPARADE KONTROLLER (" + slots.length + ")", style: { fontSize: "9px", letterSpacing: "1.5px", color: C.mut, margin: "4px 0 8px" } }));
      if (!slots.length) box.appendChild(h("div", { text: "Inga sparade kontroller ännu. Tryck 💾 Spara i listan ovan.", style: { fontSize: "13px", color: C.mut, marginBottom: "12px" } }));
      slots.forEach(function (s) {
        var isActive = s.id === active;
        box.appendChild(h("div", { style: { background: C.card, border: "1px solid " + (isActive ? C.amb + "88" : C.brd), borderRadius: "10px", padding: "12px", marginBottom: "8px" } },
          h("div", { text: s.name + (isActive ? "  · pågår nu" : ""), style: { fontSize: "14px", fontWeight: "700", marginBottom: "2px", color: isActive ? C.amb : C.txt } }),
          h("div", { text: "Uppdaterad " + fmt(s.updated) + " · " + (s.nPhotos || 0) + " foton", style: { fontSize: "11px", color: C.mut, marginBottom: "10px" } }),
          h("div", { style: { display: "flex", gap: "8px" } },
            isActive ? null : btn("Öppna", function () {
              if (!window.confirm("Öppna \"" + s.name + "\"? Den pågående kontrollen sparas först i listan.")) return;
              run("Öppnar…", function () { return openSlot(s.id); });
            }, "pri"),
            btn("📤 Dela", function () { prepareShare(s.name, function () { return getSlot(s.id).then(function (r) { return { state: r.meta.state, photos: r.photos }; }); }); }),
            btn("🗑", function () {
              if (!window.confirm("Ta bort \"" + s.name + "\" från listan? Det går inte att ångra.")) return;
              run("Tar bort…", function () { return delSlot(s.id).then(function () { if (origGet.call(LS, ACTIVE) === s.id) origRemove.call(LS, ACTIVE); }); });
            }, "danger"))));
      });

      box.appendChild(h("div", { style: { marginTop: "14px" } }, btn("📥 Öppna kontroll från fil", function () { fileIn.click(); })));
      box.appendChild(fileIn);
      box.appendChild(h("div", { text: "Kontrollerna sparas på den här telefonen. Vill du lämna över en kontroll: tryck 📤 Dela, skicka filen (mejl, Teams, OneDrive) och låt kollegan trycka 📥 Öppna kontroll från fil i samma app. Arbeta bara en person åt gången i samma kontroll.", style: { fontSize: "11px", color: C.mut, lineHeight: "1.5", marginTop: "14px" } }));

      overlay.innerHTML = ""; overlay.appendChild(box);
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

  function addButton() {
    if (document.getElementById("kontroll-fab")) return;
    var b = h("button", { id: "kontroll-fab", type: "button", title: "Mina kontroller", "aria-label": "Mina kontroller", text: "📁", onclick: open,
      style: { position: "fixed", right: "10px", bottom: "calc(92px + env(safe-area-inset-bottom))", width: "46px", height: "46px", borderRadius: "23px", background: C.card, border: "2px solid " + C.amb, color: C.txt, fontSize: "20px", zIndex: "150", cursor: "pointer", boxShadow: "0 2px 12px #000a" } });
    document.body.appendChild(b);
  }
  if (document.body) addButton(); else document.addEventListener("DOMContentLoaded", addButton);
})();
