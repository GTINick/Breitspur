// Reserve page: swap the display look, keep the price and button in reach while scrolling, and carry the
// email to the follow up questions within this tab only.
(function () {
  var KEY = "breitspur-reserve-email";
  var store = function (v) { try { if (v === undefined) return sessionStorage.getItem(KEY) || ""; sessionStorage.setItem(KEY, v); } catch (e) { return ""; } };
  document.querySelectorAll("[data-reserve]").forEach(function (f) { f.addEventListener("submit", function () { store(f.elements.email.value); }); });
  var carried = document.querySelector("[data-reserved-email]");
  if (carried) carried.value = store();

  var screen = document.querySelector("[data-screen]");
  if (!screen) return;
  // Both displays live in one clock, so the hero shows the change by itself once, then leaves it to the visitor.
  var label = document.querySelector("[data-look-label]"), texts = [label.textContent, label.getAttribute("data-look-label")], timers = [];
  var show = function (modern) { screen.classList.toggle("is-on", modern); label.textContent = texts[modern ? 1 : 0]; };
  document.querySelectorAll("[data-look]").forEach(function (b) {
    b.addEventListener("click", function () {
      timers.forEach(clearTimeout);
      var modern = !screen.classList.contains("is-on");
      show(modern);
      document.querySelectorAll("[data-look-field]").forEach(function (f) { f.value = modern ? "modern" : "original"; });
    });
  });
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) timers = [setTimeout(show, 2200, true), setTimeout(show, 6200, false)];

  var bar = document.querySelector("[data-bar]"), forms = document.querySelectorAll("[data-reserve]");
  if (bar && "IntersectionObserver" in window) {
    var seen = new Map();
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { seen.set(e.target, e.intersectionRatio >= 0.9); });
      bar.hidden = Array.from(seen.values()).some(Boolean);
    }, { threshold: [0, 0.9] });
    forms.forEach(function (f) { io.observe(f); });
  }
  document.querySelector("[data-jump]").addEventListener("click", function (e) {
    e.preventDefault();
    window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    forms[0].elements.email.focus({ preventScroll: true });
  });
})();
