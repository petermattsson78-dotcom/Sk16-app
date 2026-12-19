/* Startsida: gemensamma uppdragsuppgifter, de tre delarna och gemensam "Mina kontroller". */
(function () {
  var LS = window.localStorage;
  var SHARED_KEY = "skyddsrum-uppdrag-v1";
  var C = { bg: "#17132b", card: "#231d40", brd: "#3b325f", amb: "#f59e0b", txt: "#efedf7", mut: "#9c96ba" };
  var today = function () { return new Date().toLocaleDateString("sv-SE"); };

  var FIELDS = [
    ["skyddsrumsnr", "Skyddsrumsnummer", "SR-XXXXXXX"], ["fastighet", "Fastighetsbeteckning", ""],
    ["adress", "Adress", ""], ["postnr", "Postnummer och ort", ""],
    ["kund", "Kund / beställare", ""], ["agare", "Fastighetsägare", ""],
    ["kontakt", "Kontaktperson & telefon", ""], ["uppdrag", "Uppdrags- / ordernummer / offert", ""],
    ["platser", "Antal skyddsplatser", ""], ["typ", "Skyddsrumstyp", ""], ["koord", "Koordinater (WGS84)", "t.ex. 59.30123, 18.01234"]
  ];
  var TYPER = [["S7","S7 (1945–50)"],["Askr","Askr (1950–61)"],["NSkr","NSkr (1961–74)"],["TB74","TB74 (1974–78)"],["TB78","TB78 (1978–92)"],["SK","SK (1992–)"]];
  var PARTS = [
    { id: "sk16", dir: "protokoll/", key: "sk16-state-v1", title: "Besiktningsprotokoll", sub: "SK16 – alla 267 kontrollpunkter med felalternativ, förråd, PDF", icon: "📋", col: "#f59e0b",
      keys: ["skyddsrumsnr", "fastighet", "adress", "postnr", "agare", "kund", "kontakt", "uppdrag", "platser", "typ", "koord"], defaults: function () { return { datum: today() }; } },
    { id: "sk16service", dir: "service/", key: "sk16service-state-v1", title: "Serviceprotokoll", sub: "Åtgärder med foto före och efter", icon: "🔧", col: "#22c55e",
      keys: ["skyddsrumsnr", "fastighet", "adress", "postnr", "kund", "kontakt", "uppdrag", "typ", "koord"], defaults: function () { return { datum: today() }; } },
    { id: "sk16egen", dir: "egenkontroll/", key: "sk16egen-state-v1", title: "Egenkontroll", sub: "Åtgärdat / kvarstående, signatur, utrustning", icon: "✅", col: "#3b82f6",
      keys: ["skyddsrumsnr", "adress", "fastighet", "kund", "kontakt", "uppdrag", "platser", "typ", "koord"], defaults: function () { return { utfort: today(), samman: today() }; } }
    ,{ id: "sk16forsyn", dir: "forsyn/", key: "sk16forsyn-state-v1", title: "Försyn & avvikelser", sub: "Försyn, avvikelserapport med foto, låsta utrymmen", icon: "🔍", col: "#a855f7",
      keys: ["skyddsrumsnr", "fastighet", "adress", "postnr", "kund", "kontakt", "uppdrag", "platser", "typ", "koord"], defaults: function () { return { datum: today() }; } }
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
  function delSlot(p, id) {
    return idb(p.id + "-kontroller").then(function (db) {
      return new Promise(function (res, rej) {
        var tx = db.transaction(["slots", "slotphotos"], "readwrite");
        tx.objectStore("slots").delete(id); tx.objectStore("slotphotos").delete(id);
        tx.oncomplete = function () { res(); }; tx.onerror = tx.onabort = function () { rej(tx.error); };
      });
    }).then(function () { try { if (LS.getItem(p.id + "-aktiv-kontroll") === id) LS.removeItem(p.id + "-aktiv-kontroll"); } catch (e) {} });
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
    return h("button", { type: "button", text: text, onclick: onclick, style: { background: pri ? (col || C.amb) : "#3b325f", color: pri ? C.bg : "#e4e1f0", border: "none", borderRadius: "8px", padding: "12px 12px", fontSize: "14px", fontWeight: "700", cursor: "pointer", flex: "1" } });
  }
  function fmt(ts) { return ts ? new Date(ts).toLocaleString("sv-SE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : ""; }
  function label(t) { return h("div", { text: t, style: { fontSize: "10px", letterSpacing: "1.5px", color: C.mut, margin: "18px 0 8px", fontWeight: "700" } }); }


  // ---------- skyddsrumsregistret (MCF:s öppna data, inbyggd kopia) ----------
  var REG = null, regLoading = null, regDate = "";
  function loadReg() {
    if (REG) return Promise.resolve(REG);
    if (!regLoading) regLoading = fetch("skyddsrum-register.json").then(function (r) { if (!r.ok) throw new Error("Registret kunde inte läsas"); return r.json(); })
      .then(function (j) { REG = j.r; regDate = j.d; return REG; }).catch(function (e) { regLoading = null; throw e; });
    return regLoading;
  }
  function norm(q) { return String(q || "").toLowerCase().replace(/\s+/g, " ").trim(); }
  function searchReg(q) {
    q = norm(q); if (q.length < 2) return [];
    var out = [], digits = q.replace(/[^0-9]/g, ""), isNr = /^[0-9\-\s]+$/.test(q) && digits.length >= 2;
    for (var i = 0; i < REG.length && out.length < 30; i++) {
      var r = REG[i];
      if (isNr ? r[0].replace("-", "").indexOf(digits) === 0 : r[1].toLowerCase().indexOf(q) !== -1) out.push(r);
    }
    return out;
  }
  function nearReg(lat, lon) {
    var k = Math.cos(lat * Math.PI / 180), best = [];
    for (var i = 0; i < REG.length; i++) {
      var r = REG[i], dy = (r[3] - lat) * 111320, dx = (r[4] - lon) * 111320 * k, d = Math.sqrt(dx * dx + dy * dy);
      if (best.length < 10 || d < best[best.length - 1][1]) { best.push([r, d]); best.sort(function (a, b) { return a[1] - b[1]; }); if (best.length > 10) best.pop(); }
    }
    return best;
  }
  function pickReg(r) {
    shared.f.skyddsrumsnr = r[0]; shared.f.fastighet = r[1]; shared.f.platser = String(r[2]); shared.lat = r[3]; shared.lon = r[4]; shared.f.koord = r[3].toFixed(5) + ", " + r[4].toFixed(5); shared.ts = Date.now(); saveShared(shared);
    msg = "✅ Hämtade " + r[0] + " – " + r[1] + " (" + r[2] + " platser) ur skyddsrumsregistret. Kontrollera mot verkligheten.";
    render(); window.scrollTo(0, 0);
  }

  function fetchAddr() {
    if (shared.lat == null) return;
    msg = "Hämtar adress…"; render();
    fetch("https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&zoom=18&accept-language=sv&lat=" + shared.lat + "&lon=" + shared.lon)
      .then(function (r) { if (!r.ok) throw new Error(); return r.json(); })
      .then(function (j) {
        var a = (j && j.address) || {}, road = a.road || a.pedestrian || a.footway || a.path || "", nr = a.house_number || "";
        var city = a.city || a.town || a.village || a.suburb || a.municipality || "";
        var adr = (road + (nr ? " " + nr : "")).trim(), pn = ((a.postcode || "") + " " + city).trim();
        if (!adr && !pn) throw new Error();
        if (adr) shared.f.adress = adr; if (pn) shared.f.postnr = pn; shared.ts = Date.now(); saveShared(shared);
        msg = "✅ Närmaste adress: " + adr + (pn ? ", " + pn : "") + ". Det är närmaste adress till skyddsrummets punkt – kontrollera på plats.";
        render();
      }, function () { msg = "⚠️ Kunde inte hämta adress. Kontrollera nätet och försök igen, eller fyll i själv."; render(); });
  }
  function regRow(r, dist) {
    var note = (r[5] & 1 ? " · ⚠️ tillfälligt begränsat" : "") + (r[5] & 2 ? " · specialvariant" : "");
    return h("button", { type: "button", onclick: function () { pickReg(r); }, style: { display: "block", width: "100%", textAlign: "left", background: C.bg, border: "1px solid " + C.brd, borderRadius: "8px", padding: "9px 10px", marginTop: "6px", color: C.txt, cursor: "pointer", fontSize: "13px" } },
      h("div", { text: r[0] + "  ·  " + r[1], style: { fontWeight: "700" } }),
      h("div", { text: r[2] + " platser" + (dist != null ? " · " + (dist < 1000 ? Math.round(dist) + " m" : (dist / 1000).toFixed(1).replace(".", ",") + " km") : "") + note, style: { fontSize: "11px", color: C.mut, marginTop: "2px" } }));
  }
  function registerBox() {
    var res = h("div", {}), info = h("div", { style: { fontSize: "11px", color: C.mut, marginTop: "6px", lineHeight: "1.4" } });
    function say(t) { info.textContent = t; }
    var inp = h("input", { type: "search", placeholder: "Skyddsrumsnr (t.ex. 100001) eller fastighet (t.ex. Sundin 20)", autocomplete: "off",
      style: { width: "100%", background: C.bg, border: "1px solid " + C.brd, borderRadius: "6px", color: C.txt, padding: "10px", outline: "none" },
      oninput: function () {
        var q = inp.value; res.innerHTML = "";
        if (norm(q).length < 2) { say(""); return; }
        say("Läser in registret…");
        loadReg().then(function () {
          if (inp.value !== q) return;
          var l = searchReg(q); res.innerHTML = "";
          l.forEach(function (r) { res.appendChild(regRow(r)); });
          say(l.length ? (l.length >= 30 ? "Visar de 30 första – skriv mer för att begränsa. " : l.length + " träffar. ") + "Tryck på rätt skyddsrum för att fylla i uppdraget." : "Inga träffar.");
        }, function () { say("⚠️ Registret kunde inte läsas in."); });
      } });
    var near = h("button", { type: "button", text: "📍 Nära mig", onclick: function () {
      if (!navigator.geolocation) { say("⚠️ Telefonen ger ingen position."); return; }
      say("Hämtar position…"); res.innerHTML = "";
      Promise.all([loadReg(), new Promise(function (ok, no) { navigator.geolocation.getCurrentPosition(ok, no, { enableHighAccuracy: true, timeout: 15000 }); })]).then(function (a) {
        var p = a[1].coords, l = nearReg(p.latitude, p.longitude); res.innerHTML = "";
        l.forEach(function (x) { res.appendChild(regRow(x[0], x[1])); });
        say("De 10 närmaste skyddsrummen. Tryck på rätt för att fylla i uppdraget.");
      }, function () { say("⚠️ Fick ingen position. Tillåt plats för appen, eller sök på nummer/fastighet."); });
    }, style: { marginTop: "8px", background: "#3b325f", color: "#e4e1f0", border: "none", borderRadius: "8px", padding: "9px 12px", fontSize: "13px", fontWeight: "700", cursor: "pointer" } });
    return h("div", { style: { marginBottom: "12px", paddingBottom: "12px", borderBottom: "1px solid " + C.brd } },
      h("div", { text: "🔎 SÖK I SKYDDSRUMSREGISTRET", style: { fontSize: "10px", letterSpacing: "1.5px", color: C.amb, fontWeight: "700", marginBottom: "6px" } }),
      inp, near, shared.lat != null && shared.f.skyddsrumsnr ? h("button", { type: "button", text: "🏠 Hämta adress för " + shared.f.skyddsrumsnr + " (kräver nät)", onclick: fetchAddr, style: { marginTop: "8px", marginLeft: "8px", background: "#3b325f", color: "#e4e1f0", border: "none", borderRadius: "8px", padding: "9px 12px", fontSize: "13px", fontWeight: "700", cursor: "pointer" } }) : null, info, res,
      h("div", { text: "MCF:s öppna data, hämtad 2026-12-17. Ger skyddsrumsnummer, fastighet och antal platser. Adress och ägare finns inte i registret.", style: { fontSize: "10px", color: C.mut, marginTop: "8px", lineHeight: "1.4" } }));
  }

  var msg = "", showFiles = false, root = document.getElementById("root");

  function render() {
    allSlots().then(function (slots) {
      var wrap = h("div", { style: { maxWidth: "680px", margin: "0 auto", padding: "16px 14px 40px" } });
      wrap.appendChild(h("img", { src: "logo-vit.png", alt: "Skyddsrumsspecialisten", style: { height: "46px", width: "auto", display: "block", marginBottom: "6px" } }));
      wrap.appendChild(h("div", { text: "Fältappar", style: { fontSize: "26px", fontWeight: "800", color: "#f8fafc", margin: "2px 0 4px" } }));
      wrap.appendChild(h("div", { text: "Fyll i uppdraget en gång. Uppgifterna följer med till protokoll, service och egenkontroll.", style: { fontSize: "13px", color: C.mut, lineHeight: "1.4" } }));
      if (msg) wrap.appendChild(h("div", { text: msg, style: { fontSize: "13px", margin: "12px 0 0", color: msg.indexOf("⚠️") === 0 ? "#fca5a5" : "#86efac", lineHeight: "1.4" } }));

      // uppdrag
      wrap.appendChild(label("UPPDRAG"));
      var card = h("div", { style: { background: C.card, border: "1px solid " + C.brd, borderRadius: "12px", padding: "12px" } });
      card.appendChild(registerBox());
      var grid = h("div", { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" } });
      FIELDS.forEach(function (f) {
        var full = f[0] === "adress" || f[0] === "uppdrag" || f[0] === "kontakt" || f[0] === "koord";
        var istyle = { width: "100%", background: C.bg, border: "1px solid " + C.brd, borderRadius: "6px", color: C.txt, padding: "10px", outline: "none" };
        var inp;
        if (f[0] === "typ") {
          inp = h("select", { style: istyle, onchange: function (e) { shared.f.typ = e.target.value; shared.ts = Date.now(); saveShared(shared); } });
          [["", "Välj typ…"]].concat(TYPER).forEach(function (t) { var o = h("option", { text: t[1], value: t[0] }); if ((shared.f.typ || "") === t[0]) o.selected = true; inp.appendChild(o); });
        } else inp =
          h("input", { type: "text", value: shared.f[f[0]] || "", placeholder: f[2], autocomplete: "off", style: istyle,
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

      // mina kontroller (visas i panel via 📁-knappen)
      var panel = h("div", {});
      if (showFiles && msg) panel.appendChild(h("div", { text: msg, style: { fontSize: "13px", margin: "6px 0 0", color: msg.indexOf("⚠️") === 0 ? "#fca5a5" : "#86efac", lineHeight: "1.4" } }));
      panel.appendChild(label("MINA KONTROLLER (" + slots.length + ")"));
      if (!slots.length) panel.appendChild(h("div", { text: "Inga sparade kontroller ännu. Spara en kontroll med 📁 inne i respektive del, så syns den här.", style: { fontSize: "13px", color: C.mut, marginBottom: "10px", lineHeight: "1.4" } }));
      slots.forEach(function (x) {
        panel.appendChild(h("div", { style: { background: C.card, border: "1px solid " + C.brd, borderLeft: "4px solid " + x.p.col, borderRadius: "10px", padding: "11px 12px", marginBottom: "8px", display: "flex", alignItems: "center", gap: "10px" } },
          h("div", { style: { flex: "1", minWidth: "0" } },
            h("div", { text: x.s.name, style: { fontSize: "14px", fontWeight: "700", color: C.txt, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }),
            h("div", { text: x.p.title + " · " + fmt(x.s.updated) + " · " + (x.s.nPhotos || 0) + " foton", style: { fontSize: "11px", color: C.mut } })),
          h("button", { type: "button", text: "Öppna", onclick: function () { openSlot(x.p, x.s.id); }, style: { background: x.p.col, color: C.bg, border: "none", borderRadius: "8px", padding: "10px 14px", fontSize: "14px", fontWeight: "700", cursor: "pointer" } }),
          h("button", { type: "button", text: "🗑", title: "Ta bort", "aria-label": "Ta bort", onclick: function () {
            if (!window.confirm("Ta bort \"" + x.s.name + "\" (" + x.p.title + ") från listan? Fotona i den sparade kontrollen tas också bort. Det går inte att ångra.")) return;
            delSlot(x.p, x.s.id).then(function () { msg = "🗑 Kontrollen är borttagen."; render(); }, function () { msg = "⚠️ Kunde inte ta bort kontrollen."; render(); });
          }, style: { background: "#3b1219", color: "#fca5a5", border: "1px solid #7f1d1d", borderRadius: "8px", padding: "10px 12px", fontSize: "16px", cursor: "pointer" } })));
      });
      var fileIn = h("input", { type: "file", style: { display: "none" }, onchange: function (e) {
        var f = e.target.files && e.target.files[0]; e.target.value = "";
        if (!f) return;
        importFile(f).then(function (r) { msg = "✅ \"" + r.meta.name + "\" (" + r.p.title + ") ligger nu i listan. Tryck på 📁 och sedan Öppna för att fortsätta."; showFiles = false; render(); },
          function (er) { msg = "⚠️ " + (er && er.message ? er.message : er); showFiles = false; render(); });
      } });
      panel.appendChild(h("div", { style: { display: "flex", gap: "8px", marginTop: "4px" } }, btn("📥 Öppna kontroll från fil", function () { fileIn.click(); })));
      panel.appendChild(fileIn);
      panel.appendChild(h("div", { text: "Kontrollerna sparas på den här telefonen. Dela en kontroll med 📁 → 📤 Dela inne i delen. Allt fungerar utan nät.", style: { fontSize: "12px", color: C.mut, marginTop: "14px", lineHeight: "1.5" } }));
      var fab = h("button", { type: "button", title: "Mina kontroller", "aria-label": "Mina kontroller", onclick: function () { showFiles = true; render(); },
        style: { position: "fixed", right: "14px", bottom: "calc(18px + env(safe-area-inset-bottom))", width: "56px", height: "56px", borderRadius: "28px", background: C.card, border: "2px solid " + C.amb, color: C.txt, fontSize: "24px", zIndex: "150", cursor: "pointer", boxShadow: "0 2px 12px #000a" } }, "📁",
        slots.length ? h("span", { text: String(slots.length), style: { position: "absolute", top: "-6px", right: "-4px", background: C.amb, color: C.bg, borderRadius: "10px", fontSize: "12px", fontWeight: "800", padding: "1px 6px" } }) : null);
      wrap.appendChild(fab);
      if (showFiles) {
        var ov = h("div", { id: "files-ov", onclick: function (e) { if (e.target === ov) { showFiles = false; render(); } }, style: { position: "fixed", inset: "0", background: "#000b", zIndex: "400", display: "flex", alignItems: "flex-end", justifyContent: "center" } },
          h("div", { style: { width: "100%", maxWidth: "680px", maxHeight: "85vh", overflowY: "auto", background: C.bg, borderTop: "2px solid " + C.amb, borderRadius: "16px 16px 0 0", padding: "6px 14px calc(20px + env(safe-area-inset-bottom))" } },
            h("div", { style: { display: "flex", justifyContent: "flex-end", paddingTop: "6px" } }, h("button", { type: "button", text: "Stäng ✕", onclick: function () { showFiles = false; render(); }, style: { background: "none", border: "none", color: C.mut, fontSize: "14px", fontWeight: "700", cursor: "pointer", padding: "8px" } })),
            panel));
        wrap.appendChild(ov);
      }
      var old = document.getElementById("files-ov"); if (old) old.remove();
      root.innerHTML = ""; root.appendChild(wrap);
    });
  }
  render();
  window.addEventListener("pageshow", function (e) { if (e.persisted) location.reload(); });

  if ("serviceWorker" in navigator) window.addEventListener("load", function () { navigator.serviceWorker.register("./sw.js").catch(function () {}); });
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
})();
