/* Knapp "Start" som tar dig tillbaka till startsidan med alla delar. */
(function () {
  function add() {
    if (document.getElementById("hem-fab")) return;
    var b = document.createElement("button");
    b.id = "hem-fab"; b.type = "button"; b.textContent = "\u{1F3E0}"; b.title = "Start"; b.setAttribute("aria-label", "Till startsidan");
    b.style.cssText = "position:fixed;left:10px;bottom:calc(92px + env(safe-area-inset-bottom));width:46px;height:46px;border-radius:23px;background:#231d40;border:2px solid #9c96ba;color:#efedf7;font-size:20px;z-index:300;cursor:pointer;box-shadow:0 2px 8px #0008";
    b.onclick = function () { try { window.dispatchEvent(new Event("pagehide")); } catch (e) {} setTimeout(function () { location.href = "../"; }, 250); };
    document.body.appendChild(b);
  }
  if (document.body) add(); else document.addEventListener("DOMContentLoaded", add);
})();

/* Delade verktyg: val av foto/bild och "Ej åtkomlig" (förrådsnummer -> gemensam lista) */
window.__fotoVal = function (cb) {
  var ov = document.createElement("div");
  ov.style.cssText = "position:fixed;inset:0;background:#000a;z-index:1500;display:flex;align-items:flex-end;justify-content:center";
  var box = document.createElement("div");
  box.style.cssText = "width:100%;max-width:520px;background:#231d40;border-top:2px solid #f59e0b;border-radius:14px 14px 0 0;padding:14px;padding-bottom:calc(14px + env(safe-area-inset-bottom));display:flex;flex-direction:column;gap:10px;font-family:system-ui,sans-serif";
  function b(t, bg, col, f) { var x = document.createElement("button"); x.type = "button"; x.textContent = t; x.style.cssText = "padding:15px;border:none;border-radius:10px;font-size:16px;font-weight:700;cursor:pointer;background:" + bg + ";color:" + col; x.onclick = function () { ov.remove(); f && f(); }; return x; }
  box.appendChild(b("\u{1F4F7} Ta foto", "#f59e0b", "#17132b", function () { cb("cam"); }));
  box.appendChild(b("\u{1F5BC}\uFE0F V\xE4lj bild", "#3b325f", "#e4e1f0", function () { cb("gal"); }));
  box.appendChild(b("Avbryt", "transparent", "#9c96ba"));
  ov.onclick = function (e) { if (e.target === ov) ov.remove(); };
  ov.appendChild(box); document.body.appendChild(ov);
};
window.__lock = function (id, cur, set, label, part) {
  var v = prompt(cur ? "F\xF6rr\xE5dsnummer (t\xF6m f\xE4ltet f\xF6r att ta bort markeringen):" : "F\xF6rr\xE5dsnummer / utrymme som inte g\xE5r att komma \xE5t:", cur && cur !== 1 ? String(cur) : "");
  if (v === null) return; v = v.trim(); var on = cur ? v !== "" : true;
  var l = []; try { l = JSON.parse(localStorage.getItem("skyddsrum-last-v1")) || []; } catch (e) {}
  var src = "lk:" + id; l = l.filter(function (x) { return x.src !== src; });
  var sr = ""; try { sr = ((JSON.parse(localStorage.getItem((window.KONTROLL || {}).stateKey)) || {}).fields || {}).skyddsrumsnr || ""; } catch (e) {}
  if (on) l.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), nr: v, sr: sr, text: part + ": " + label, src: src, ts: Date.now() });
  try { localStorage.setItem("skyddsrum-last-v1", JSON.stringify(l)); } catch (e) {}
  set(on ? (v || 1) : null);
};

/* SK16-felalternativ (undergrupper): lista att bocka i, samt rader i PDF */
window.__felUI = function (CE, it, upd, C) {
  var d = window.SK16FEL && it && it.sk16 && window.SK16FEL[it.sk16]; if (!d || !d.length) return null;
  var fl = it.fl || {}, n = Object.keys(fl).length;
  var neutral = /\/(service|egenkontroll)\//.test(location.pathname);
  var AC = !neutral ? "#ef4444" : it.status === "atgardat" ? "#22c55e" : (it.status === "ej" || it.status === "kvarstaende") ? "#ef4444" : "#a78bfa";
  var ACbg = AC + "22", ACtx = !neutral ? "#fecaca" : it.status === "atgardat" ? "#bbf7d0" : (it.status === "ej" || it.status === "kvarstaende") ? "#fecaca" : "#ddd6fe";
  function setFl(k) { var nf = Object.assign({}, fl); if (nf[k]) delete nf[k]; else nf[k] = { m: "" }; upd(it.id, { fl: nf }); }
  var head = CE("button", { onClick: function () { upd(it.id, { fo: !it.fo }); }, style: { width: "100%", textAlign: "left", padding: "8px 10px", borderRadius: 6, fontSize: 11, fontWeight: 700, cursor: "pointer", border: "1px solid " + (n ? AC : C.brd), background: n ? ACbg : "transparent", color: n ? ACtx : "#9189b4" } },
    (neutral ? "\uD83D\uDCCB SK16-alternativ (" : "\u26A0\uFE0F Fel enligt SK16 (") + d.length + " alternativ)" + (n ? " \u2013 " + n + " valda" : "") + (it.fo ? "  \u25B2" : "  \u25BC"));
  var kids = [head];
  if (it.fo) d.forEach(function (x, i) {
    var k = i + 1, on = fl[k], code = it.sk16 + "-" + k;
    kids.push(CE("div", { key: code, style: { marginTop: 5 } },
      CE("button", { onClick: function () { setFl(k); }, style: { width: "100%", textAlign: "left", padding: "8px 10px", borderRadius: 6, cursor: "pointer", border: "1.5px solid " + (on ? AC : C.brd), background: on ? ACbg : "transparent", color: on ? ACtx : "#b3adcd", fontSize: 12, lineHeight: 1.35, fontFamily: "inherit" } },
        (on ? "\u2611 " : "\u2610 "), CE("b", null, code), "  ", x[0], on ? CE("div", { style: { fontSize: 11, color: "#aaa4c6", marginTop: 3 } }, "\xC5tg\xE4rd: ", x[1]) : null),
      on ? CE("input", { value: on.m || "", placeholder: "M\xE4ngd (valfritt)", onChange: function (e) { var nf = Object.assign({}, fl); nf[k] = { m: e.target.value }; upd(it.id, { fl: nf }); }, style: { width: "100%", marginTop: 4, background: C.bg, border: "1px solid " + C.brd, borderRadius: 6, color: C.txt, padding: "7px 10px", fontSize: 12, outline: "none" } }) : null));
  });
  return CE("div", { style: { padding: "0 12px 8px" } }, kids);
};
window.__felPdf = function (it, row) {
  var d = window.SK16FEL && it && it.sk16 && window.SK16FEL[it.sk16], fl = it && it.fl; if (!d || !fl) return;
  var NEU = /\/(service|egenkontroll)\//.test(location.pathname);
  Object.keys(fl).sort(function (a, b) { return a - b; }).forEach(function (k) { var x = d[k - 1]; if (!x) return; NEU ? row("SK16-alt.", it.sk16 + "-" + k + "  " + x[0]) : row("Fel " + it.sk16 + "-" + k, x[0]); row(NEU ? "\xC5tg\xE4rd (SK16)" : "\xC5tg\xE4rdsf\xF6rslag", x[1] + (fl[k].m ? "   M\xE4ngd: " + fl[k].m : "")); });
};
