/* Knapp "Start" som tar dig tillbaka till startsidan med alla delar. */
(function () {
  function add() {
    if (document.getElementById("hem-fab")) return;
    var b = document.createElement("button");
    b.id = "hem-fab"; b.type = "button"; b.textContent = "\u{1F3E0}"; b.title = "Start"; b.setAttribute("aria-label", "Till startsidan");
    b.style.cssText = "position:fixed;left:10px;bottom:calc(92px + env(safe-area-inset-bottom));width:46px;height:46px;border-radius:23px;background:#0c1a2e;border:2px solid #64748b;color:#e2e8f0;font-size:20px;z-index:300;cursor:pointer;box-shadow:0 2px 8px #0008";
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
  box.style.cssText = "width:100%;max-width:520px;background:#0c1a2e;border-top:2px solid #f59e0b;border-radius:14px 14px 0 0;padding:14px;padding-bottom:calc(14px + env(safe-area-inset-bottom));display:flex;flex-direction:column;gap:10px;font-family:system-ui,sans-serif";
  function b(t, bg, col, f) { var x = document.createElement("button"); x.type = "button"; x.textContent = t; x.style.cssText = "padding:15px;border:none;border-radius:10px;font-size:16px;font-weight:700;cursor:pointer;background:" + bg + ";color:" + col; x.onclick = function () { ov.remove(); f && f(); }; return x; }
  box.appendChild(b("\u{1F4F7} Ta foto", "#f59e0b", "#060e1a", function () { cb("cam"); }));
  box.appendChild(b("\u{1F5BC}\uFE0F V\xE4lj bild", "#1a3050", "#cbd5e1", function () { cb("gal"); }));
  box.appendChild(b("Avbryt", "transparent", "#64748b"));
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
