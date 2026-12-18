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
