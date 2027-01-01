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
  var path = screen.getAttribute("data-path");
  new Image().src = path + "modern-time.webp";
  document.querySelectorAll('input[name="look"]').forEach(function (r) {
    r.addEventListener("change", function () {
      screen.src = path + r.value + "-time.webp";
      document.querySelectorAll("[data-look-field]").forEach(function (f) { f.value = r.value === "orig" ? "original" : "modern"; });
    });
  });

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
