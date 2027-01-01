// Display switcher: swaps the clock's screen for the function, style and color picked.  Every screen is a crop of the same render.
(function () {
  var root = document.querySelector("[data-display]");
  if (!root) return;
  var img = root.querySelector("[data-screen]"), colors = root.querySelector("[data-colors]"), say = root.querySelector("[data-say]");
  var fn = "time", path = root.getAttribute("data-path"), want = "";
  var val = function (n) { return root.querySelector('input[name="' + n + '"]:checked').value; };
  function show() {
    var look = val("look");
    colors.hidden = look !== "modern";
    var src = path + look + "-" + (fn === "time" && look === "modern" ? val("screen-color") : fn) + ".webp";
    want = src;
    var next = new Image();
    next.onload = function () { if (want === src) img.src = src; };
    next.src = src;
    var b = root.querySelector('[data-fn="' + fn + '"]');
    say.textContent = b.querySelector(".fn-name").firstChild.textContent + ", " + (look === "orig" ? "original" : "modern") + " display";
  }
  function pick(key) {
    fn = key;
    root.querySelectorAll("[data-fn]").forEach(function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-fn") === key ? "true" : "false"); });
  }
  root.addEventListener("click", function (e) { var b = e.target.closest("[data-fn]"); if (b) { pick(b.getAttribute("data-fn")); show(); } });
  // Colors are set on the time screen, so picking one brings the time back.
  root.addEventListener("change", function (e) { if (e.target.name === "screen-color") pick("time"); show(); });
})();
