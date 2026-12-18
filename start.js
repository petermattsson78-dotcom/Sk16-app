/* Startsida: gemensamma uppdragsuppgifter, de tre delarna och gemensam "Mina kontroller". */
(function () {
  var LS = window.localStorage;
  var SHARED_KEY = "skyddsrum-uppdrag-v1";
  var C = { bg: "#060e1a", card: "#0c1a2e", brd: "#1a3050", amb: "#f59e0b", txt: "#e2e8f0", mut: "#64748b" };
  var today = function () { return new Date().toLocaleDateString("sv-SE"); };

  var FIELDS = [
    ["skyddsrumsnr", "Skyddsrumsnummer", "SR-XXXXXXX"], ["fastighet", "Fastighetsbeteckning", ""],
    ["adress", "Adress", ""], ["postnr", "Postnummer och ort", ""],
    ["kund", "Kund / beställare", ""], ["agare", "Fastighetsägare", ""],
    ["kontakt", "Kontaktperson & telefon", ""], ["uppdrag", "Uppdrags- / ordernummer / offert", ""],
    ["platser", "Antal skyddsplatser", ""]
  ];
  var PARTS = [
    { id: "sk16", dir: "protokoll/", key: "sk16-state-v1", title: "Besiktningsprotokoll", sub: "SK16 – 258 kontrollpunkter, förråd, PDF", icon: "📋", col: "#f59e0b",
      keys: ["skyddsrumsnr", "fastighet", "adress", "postnr", "agare", "kontakt", "uppdrag", "platser"], defaults: function () { return { datum: today() }; } },
    { id: "sk16service", dir: "service/", key: "sk16service-state-v1", title: "Serviceprotokoll", sub: "Åtgärder med foto före och efter", icon: "🔧", col: "#22c55e",
      keys: ["skyddsrumsnr", "fastighet", "adress", "postnr", "kund", "kontakt", "uppdrag"], defaults: function () { return { datum: today() }; } },
    { id: "sk16egen", dir: "egenkontroll/", key: "sk16egen-state-v1", title: "Egenkontroll", sub: "Åtgärdat / kvarstående, signatur, utrustning", icon: "✅", col: "#3b82f6",
      keys: ["skyddsrumsnr", "adress", "fastighet", "kund", "kontakt", "uppdrag", "platser"], defaults: function () { return { utfort: today(), samman: today() }; } }
    ,{ id: "sk16forsyn", dir: "forsyn/", key: "sk16forsyn-state-v1", title: "Försyn & avvikelser", sub: "Försyn, avvikelserapport med foto, låsta utrymmen", icon: "🔍", col: "#a855f7",
      keys: ["skyddsrumsnr", "fastighet", "adress", "postnr", "kund", "kontakt", "uppdrag", "platser"], defaults: function () { return { datum: today() }; } }
  ];
  var partById = {}; PARTS.forEach(function (p) { partById[p.id] = p; });

  // ---------- gemensamma uppgifter ----------
  function readJSON(k) { try { return JSON.parse(LS.getItem(k)) || null; } catch (e) { return null; } }
  function getShared() { var s = readJSON(SHARED_KEY) || {}; s.f = s.f || {}; s.ts = s.ts || 0; return s; }
  function saveShared(s) { try { LS.setItem(SHARED_KEY, JSON.stringify(s)); } catch (e) {} }
  var shared = getShared();

  // Hämta in uppgifter från den del som arbetats i senast (om nyare än det som står här).
  (function pull() {
    var best = null;
    PARTS.forEach(function (p) { var st = readJSON(p.key); if (st && st.ts && st.ts > shared.ts && st.fields && (!best || st.ts > best.ts)) best = { p: p, st: st, ts: st.ts }; });
    if (!best) return;
    best.p.keys.forEach(function (k) { var v = best.st.fields[k]; if (v && String(v).trim()) shared.f[k] = v; });
    shared.ts = best.ts; saveShared(shared);
  })();

  function stateOf(p) { return readJSON(p.key); }
  function pushTo(p) { // lägg in gemensamma uppgifter i delens pågående kontroll
    var st = stateOf(p) || { fields: p.defaults() };
    st.fields = st.fields || p.defaults();
    p.keys.forEach(function (k) { var v = shared.f[k]; if (v && String(v).trim()) st.fields[k] = v; });
    try { LS.setItem(p.key, JSON.stringify(st)); } catch (e) {}
  }
  function freshFields(p) { var f = p.defaults(); p.keys.forEach(function (k) { var v = shared.f[k]; if (v && String(v).trim()) f[k] = v; }); return f; }
  function norm(s) { return String(s || "").toLowerCase().replace(/[^a-z0-9åäö]/g, ""); }
  function stateTitle(st) { var f = (st && st.fields) || {}; return [f.skyddsrumsnr, f.adress || f.fastighet || f.kund].filter(Boolean).join(" – "); }

  function openPart(p) {
    var st = stateOf(p), cur = st && st.fields && st.fields.skyddsrumsnr, sh = shared.f.skyddsrumsnr;
    if (cur && sh && norm(cur) !== norm(sh)) {
      if (!window.confirm("Pågående " + p.title.toLowerCase() + " gäller " + cur + ", men uppdraget här är " + sh + ".\n\nOK = fortsätt med den pågående (uppgifterna ändras inte).\nAvbryt = stanna här (välj \"Ny kontroll för uppdraget\")."))
        return;
    } else pushTo(p);
    location.href = p.dir;
  }
  function freshPart(p) {
    var st = stateOf(p);
    if (st && !window.confirm("Den pågående kontrollen i " + p.title.toLowerCase() + " sparas först i Mina kontroller. Starta en ny kontroll för uppdraget?")) return;
    try { LS.setItem(p.id + "-start", JSON.stringify({ fresh: true, fields: freshFields(p) })); } catch (e) {}
    location.href = p.dir;
  }

  // ---------- Mina kontroller (alla delar) ----------
  function idb(name) {
    return new Promise(function (res, rej) {
      var r = indexedDB.open(name, 1);
      r.onupgradeneeded = function () { var db = r.result; ["slots", "slotphotos"].forEach(function (s) { if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: "id" }); }); };
      r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); };
    });
  }
  function reqP(r) { return new Promise(function (res, rej) { r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; }); }
  function allSlots() {
    return Promise.all(PARTS.map(function (p) {
      return idb(p.id + "-kontroller").then(function (db) { return reqP(db.transaction("slots").objectStore("slots").getAll()); })
        .then(function (l) { return l.map(function (s) { return { p: p, s: s }; }); }, function () { return []; });
    })).then(function (ls) { return [].concat.apply([], ls).sort(function (a, b) { return b.s.updated - a.s.updated; }); });
  }
  function importFile(file) {
    return file.text().then(function (txt) {
      var o; try { o = JSON.parse(txt); } catch (e) { throw new Error("Filen kunde inte läsas. Är det en kontrollfil?"); }
      if (!o || o.format !== "kontroll" || !partById[o.app]) throw new Error("Det här är inte en kontrollfil från någon av delarna.");
      var p = partById[o.app];
      var meta = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), name: o.name || "Importerad kontroll", updated: Date.now(), state: o.state, nPhotos: (o.photos || []).length };
      return idb(p.id + "-kontroller").then(function (db) {
        return new Promise(function (res, rej) {
          var tx = db.transaction(["slots", "slotphotos"], "readwrite");
          tx.objectStore("slots").put(meta); tx.objectStore("slotphotos").put({ id: meta.id, photos: o.photos || [] });
          tx.oncomplete = function () { res(meta); }; tx.onerror = tx.onabort = function () { rej(tx.error); };
        });
      }).then(function (m) { return { meta: m, p: p }; });
    });
  }
  function openSlot(p, id) {
    var st = stateOf(p);
    if (st && !window.confirm("Öppna kontrollen i " + p.title.toLowerCase() + "? Den pågående kontrollen där sparas först i listan.")) return;
    try { LS.setItem(p.id + "-start", JSON.stringify({ open: id })); } catch (e) {}
    location.href = p.dir;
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
  function btn(text, onclick, kind, col) {
    var pri = kind === "pri";
    return h("button", { type: "button", text: text, onclick: onclick, style: { background: pri ? (col || C.amb) : "#1a3050", color: pri ? C.bg : "#cbd5e1", border: "none", borderRadius: "8px", padding: "12px 12px", fontSize: "14px", fontWeight: "700", cursor: "pointer", flex: "1" } });
  }
  function fmt(ts) { return ts ? new Date(ts).toLocaleString("sv-SE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : ""; }
  function label(t) { return h("div", { text: t, style: { fontSize: "10px", letterSpacing: "1.5px", color: C.mut, margin: "18px 0 8px", fontWeight: "700" } }); }

  var msg = "", root = document.getElementById("root");

  function render() {
    allSlots().then(function (slots) {
      var wrap = h("div", { style: { maxWidth: "680px", margin: "0 auto", padding: "16px 14px 40px" } });
      wrap.appendChild(h("div", { text: "SKYDDSRUMSSPECIALISTEN", style: { fontSize: "10px", letterSpacing: "2px", color: C.amb, fontWeight: "700" } }));
      wrap.appendChild(h("div", { text: "Fältappar", style: { fontSize: "26px", fontWeight: "800", color: "#f8fafc", margin: "2px 0 4px" } }));
      wrap.appendChild(h("div", { text: "Fyll i uppdraget en gång. Uppgifterna följer med till protokoll, service och egenkontroll.", style: { fontSize: "13px", color: C.mut, lineHeight: "1.4" } }));
      if (msg) wrap.appendChild(h("div", { text: msg, style: { fontSize: "13px", margin: "12px 0 0", color: msg.indexOf("⚠️") === 0 ? "#fca5a5" : "#86efac", lineHeight: "1.4" } }));

      // uppdrag
      wrap.appendChild(label("UPPDRAG"));
      var card = h("div", { style: { background: C.card, border: "1px solid " + C.brd, borderRadius: "12px", padding: "12px" } });
      var grid = h("div", { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" } });
      FIELDS.forEach(function (f) {
        var full = f[0] === "adress" || f[0] === "uppdrag" || f[0] === "kontakt";
        var inp = h("input", { type: "text", value: shared.f[f[0]] || "", placeholder: f[2], autocomplete: "off",
          style: { width: "100%", background: C.bg, border: "1px solid " + C.brd, borderRadius: "6px", color: C.txt, padding: "10px", outline: "none" },
          oninput: function (e) { shared.f[f[0]] = e.target.value; shared.ts = Date.now(); saveShared(shared); } });
        grid.appendChild(h("div", { style: { gridColumn: full ? "1 / -1" : "auto" } }, h("div", { text: f[1], style: { fontSize: "10px", color: C.mut, marginBottom: "4px" } }), inp));
      });
      card.appendChild(grid);
      card.appendChild(h("div", { style: { marginTop: "10px" } }, h("button", { type: "button", text: "Rensa uppdragsuppgifter", onclick: function () {
        if (!window.confirm("Rensa uppdragsuppgifterna här på startsidan? Det påverkar inte kontroller som redan är påbörjade.")) return;
        shared = { f: {}, ts: Date.now() }; saveShared(shared); msg = ""; render();
      }, style: { background: "none", border: "none", color: C.mut, fontSize: "12px", textDecoration: "underline", cursor: "pointer", padding: "4px 0" } })));
      wrap.appendChild(card);

      // delar
      wrap.appendChild(label("VÄLJ DEL"));
      PARTS.forEach(function (p) {
        var st = stateOf(p), t = stateTitle(st);
        wrap.appendChild(h("div", { style: { background: C.card, border: "1px solid " + C.brd, borderLeft: "4px solid " + p.col, borderRadius: "12px", padding: "12px", marginBottom: "10px" } },
          h("div", { style: { display: "flex", alignItems: "center", gap: "10px", marginBottom: "6px" } },
            h("div", { text: p.icon, style: { fontSize: "26px" } }),
            h("div", {}, h("div", { text: p.title, style: { fontSize: "17px", fontWeight: "800", color: "#f8fafc" } }), h("div", { text: p.sub, style: { fontSize: "12px", color: C.mut } }))),
          h("div", { text: st ? "Pågående: " + (t || "namnlös kontroll") : "Ingen pågående kontroll", style: { fontSize: "12px", color: st ? p.col : C.mut, margin: "0 0 10px" } }),
          h("div", { style: { display: "flex", gap: "8px" } },
            btn(st ? "Fortsätt" : "Öppna", function () { openPart(p); }, "pri", p.col),
            st ? btn("Ny kontroll för uppdraget", function () { freshPart(p); }) : null)));
      });

      // låsta utrymmen (gemensam lista)
      var lastN = (readJSON("skyddsrum-last-v1") || []).length;
      wrap.appendChild(h("div", { style: { background: C.card, border: "1px solid " + C.brd, borderLeft: "4px solid #ef4444", borderRadius: "12px", padding: "12px", marginBottom: "10px", display: "flex", alignItems: "center", gap: "10px" } },
        h("div", { text: "🔒", style: { fontSize: "24px" } }),
        h("div", { style: { flex: "1" } }, h("div", { text: "Låsta utrymmen (" + lastN + ")", style: { fontSize: "15px", fontWeight: "800", color: "#f8fafc" } }), h("div", { text: "Förråd och skyddsrum vi inte kommer åt – samlad lista", style: { fontSize: "12px", color: C.mut } })),
        h("button", { type: "button", text: "Öppna", onclick: function () { pushTo(partById.sk16forsyn); location.href = "forsyn/#last"; }, style: { background: "#ef4444", color: "#fff", border: "none", borderRadius: "8px", padding: "10px 14px", fontSize: "14px", fontWeight: "700", cursor: "pointer" } })));

      // mina kontroller
      wrap.appendChild(label("MINA KONTROLLER (" + slots.length + ")"));
      if (!slots.length) wrap.appendChild(h("div", { text: "Inga sparade kontroller ännu. Spara en kontroll med 📁 inne i respektive del, så syns den här.", style: { fontSize: "13px", color: C.mut, marginBottom: "10px", lineHeight: "1.4" } }));
      slots.forEach(function (x) {
        wrap.appendChild(h("div", { style: { background: C.card, border: "1px solid " + C.brd, borderLeft: "4px solid " + x.p.col, borderRadius: "10px", padding: "11px 12px", marginBottom: "8px", display: "flex", alignItems: "center", gap: "10px" } },
          h("div", { style: { flex: "1", minWidth: "0" } },
            h("div", { text: x.s.name, style: { fontSize: "14px", fontWeight: "700", color: C.txt, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }),
            h("div", { text: x.p.title + " · " + fmt(x.s.updated) + " · " + (x.s.nPhotos || 0) + " foton", style: { fontSize: "11px", color: C.mut } })),
          h("button", { type: "button", text: "Öppna", onclick: function () { openSlot(x.p, x.s.id); }, style: { background: x.p.col, color: C.bg, border: "none", borderRadius: "8px", padding: "10px 14px", fontSize: "14px", fontWeight: "700", cursor: "pointer" } })));
      });
      var fileIn = h("input", { type: "file", style: { display: "none" }, onchange: function (e) {
        var f = e.target.files && e.target.files[0]; e.target.value = "";
        if (!f) return;
        importFile(f).then(function (r) { msg = "✅ \"" + r.meta.name + "\" (" + r.p.title + ") ligger nu i listan. Tryck Öppna för att fortsätta."; render(); },
          function (er) { msg = "⚠️ " + (er && er.message ? er.message : er); render(); });
      } });
      wrap.appendChild(h("div", { style: { display: "flex", gap: "8px", marginTop: "4px" } }, btn("📥 Öppna kontroll från fil", function () { fileIn.click(); })));
      wrap.appendChild(fileIn);
      wrap.appendChild(h("div", { text: "Kontrollerna sparas på den här telefonen. Dela en kontroll med 📁 → 📤 Dela inne i delen. Allt fungerar utan nät.", style: { fontSize: "12px", color: C.mut, marginTop: "14px", lineHeight: "1.5" } }));
      root.innerHTML = ""; root.appendChild(wrap);
    });
  }
  render();
  window.addEventListener("pageshow", function (e) { if (e.persisted) location.reload(); });

  if ("serviceWorker" in navigator) window.addEventListener("load", function () { navigator.serviceWorker.register("./sw.js").catch(function () {}); });
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
})();
