// Docs "how technical are you" slider. Every docs page holds all three levels of each passage as
// <div class="doc-level" data-level="...">; docs.css shows the ones matching <html data-doclevel>.
// Loaded in <head> without defer so the stored level applies before first paint (no flash).
(function () {
  "use strict";
  var KEY = "yoke-docs-level";
  var LEVELS = [
    { id: "novice", label: "New to this",
      lead: "You've chatted with an AI in a browser, and that's about it.",
      rest: "You'd like agents to do real work for you, and you'd rather never open Terminal." },
    { id: "builder", label: "Getting there",
      lead: "You've run an agent like Claude Code or Codex a few times.",
      rest: "You can paste a command when you have to, but you want the steps spelled out." },
    { id: "engineer", label: "Engineer",
      lead: "You live in the terminal.",
      rest: "Skip the hand-holding: paths, protocols, defaults and what runs where." },
  ];
  var NOTICES = [
    function () { return "Docs updated to match your level."; },
    function (l) { return "Re-tuned for " + l + ". Same docs, new depth."; },
    function () { return "Still deciding? No rush. Docs re-tuned again."; },
    function (l) { return l + " it is."; },
    function (l) { return "Re-tuned for " + l + "."; },
    function (l) { return "Now speaking " + l + "."; },
    function () { return "You moved the slider; the docs moved with you."; },
  ];
  var memory = null; // used when localStorage throws (private browsing, locked-down profiles)
  var switches = 0;
  var timers = {};

  function valid(v) {
    for (var i = 0; i < LEVELS.length; i++) if (LEVELS[i].id === v) return LEVELS[i];
    return null;
  }
  function read() {
    try { var v = window.localStorage.getItem(KEY); if (valid(v)) return v; } catch (e) { /* fall through */ }
    return memory || LEVELS[0].id;
  }
  function write(v) {
    try { window.localStorage.setItem(KEY, v); } catch (e) { memory = v; }
  }
  function apply(v) { document.documentElement.setAttribute("data-doclevel", v); }

  function later(name, ms, fn) {
    clearTimeout(timers[name]);
    timers[name] = setTimeout(fn, ms);
  }

  function render(picker) {
    var cur = read();
    var lvl = valid(cur);
    picker.querySelectorAll("button[data-level]").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.getAttribute("data-level") === cur));
    });
    var desc = picker.querySelector(".level-desc");
    desc.textContent = "";
    var lead = document.createElement("strong");
    lead.textContent = lvl.lead;
    desc.append(lead, " " + lvl.rest);
  }

  function choose(picker, v) {
    if (v === read()) return;
    write(v);
    apply(v);
    render(picker);
    var n = switches++;
    var pick = n < 3 ? NOTICES[n] : NOTICES[3 + Math.floor(Math.random() * (NOTICES.length - 3))];
    var notice = picker.querySelector(".level-notice");
    notice.textContent = pick(valid(v).label);
    later("notice", 4800, function () { notice.textContent = ""; });
    var root = document.documentElement;
    root.classList.remove("doc-switching");
    void root.offsetWidth; // restart the reveal animation
    root.classList.add("doc-switching");
    later("anim", 800, function () { root.classList.remove("doc-switching"); });
  }

  function buildPicker(picker) {
    var label = document.createElement("span");
    label.className = "level-label";
    label.id = "level-label";
    label.textContent = "How technical are you?";
    var pill = document.createElement("div");
    pill.className = "level-pill";
    pill.setAttribute("role", "group");
    pill.setAttribute("aria-labelledby", "level-label");
    LEVELS.forEach(function (l) {
      var b = document.createElement("button");
      b.type = "button";
      b.setAttribute("data-level", l.id);
      b.textContent = l.label;
      b.addEventListener("click", function () { choose(picker, l.id); });
      pill.append(b);
    });
    var row = document.createElement("div");
    row.className = "level-row";
    row.append(label, pill);
    var notice = document.createElement("p");
    notice.className = "level-notice";
    notice.setAttribute("aria-live", "polite");
    var desc = document.createElement("p");
    desc.className = "level-desc";
    picker.append(row, notice, desc);
    picker.hidden = false;
    render(picker);
  }

  // Copy-link buttons on section headings. Copy only: the address bar is left alone.
  function headingLinks() {
    document.querySelectorAll(".docs-prose h2[id], .docs-prose h3[id]").forEach(function (h) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "heading-link";
      b.setAttribute("aria-label", "Copy link to this section");
      b.textContent = "#";
      b.addEventListener("click", function () {
        var url = location.origin + location.pathname + "#" + h.id;
        navigator.clipboard.writeText(url).then(function () {
          b.setAttribute("aria-label", "Link copied");
          b.classList.add("copied");
          setTimeout(function () {
            b.setAttribute("aria-label", "Copy link to this section");
            b.classList.remove("copied");
          }, 1500);
        }, function () { /* clipboard refused: nothing to do */ });
      });
      h.append(b);
    });
  }

  apply(read());
  // Another tab moved the slider: follow it.
  window.addEventListener("storage", function (e) {
    if (e.key !== KEY || !valid(e.newValue)) return;
    apply(e.newValue);
    var picker = document.querySelector("[data-level-picker]");
    if (picker && !picker.hidden) render(picker);
  });
  document.addEventListener("DOMContentLoaded", function () {
    var picker = document.querySelector("[data-level-picker]");
    if (picker) buildPicker(picker);
    headingLinks();
    currentSectionInView();
  });
  // On a phone the section links are one row that scrolls sideways: start with this page's in view.
  function currentSectionInView() {
    var list = document.querySelector(".docs-nav ul");
    var here = list && list.querySelector('[aria-current="page"]');
    if (!list) return;
    function edges() {
      list.classList.toggle("more-before", list.scrollLeft > 1);
      list.classList.toggle("more-after", list.scrollLeft + list.clientWidth < list.scrollWidth - 1);
    }
    list.addEventListener("scroll", edges, { passive: true });
    window.addEventListener("resize", edges);
    // Tab can stop on a link partly past an edge or under its fade (32px in docs.css), and Chrome scrolls no further.
    // Only the row moves, never the page, and only for the keyboard: a pressed link stays under the pointer.
    list.addEventListener("focusin", function (e) {
      if (!e.target.matches(":focus-visible")) return;
      var row = list.getBoundingClientRect(), at = e.target.getBoundingClientRect();
      if (at.left < row.left + 32) list.scrollLeft -= row.left + 32 - at.left;
      else if (at.right > row.right - 32) list.scrollLeft += at.right - row.right + 32;
    });
    var placed = 0;
    function centre() {
      if (here && list.scrollWidth > list.clientWidth) {
        var li = here.parentElement;
        list.scrollLeft = li.offsetLeft - list.offsetLeft - (list.clientWidth - li.offsetWidth) / 2;
      }
      placed = list.scrollLeft;
      edges();
    }
    centre();
    // The links widen once the page's fonts arrive; a row the reader has scrolled stays where they put it.
    if (document.fonts) document.fonts.ready.then(function () {
      if (list.scrollLeft === placed) centre();
      else edges();
    });
  }
})();
