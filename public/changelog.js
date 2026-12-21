// Filters for yoke.is/changelog, as on a classic changelog: badges and the Type and Area buttons toggle a
// filter (an entry shows if it has any chosen area and any chosen type); a stat box shows one type alone,
// and Total changes clears it. The page holds one page of changes (src/changelog.js, PAGE_SIZE), so a
// filter asks the server for its first page (?type=…&area=…) and swaps the timeline in, keeping the URL
// in step; Show older adds the next page below. /changelog?item=<slug> (or #<slug>) opens that entry and
// flashes it; a #<slug> on another page reloads as ?item=<slug>, which the server serves on its page.
// Without this script the filters do nothing, the titles still expand, and Show older is a link.
(() => {
  let list = document.querySelector(".cl-timeline");
  if (!list) return;
  const active = document.querySelector(".cl-active");
  const pills = document.querySelector(".cl-pills");
  const count = document.querySelector(".cl-count");
  const params = new URLSearchParams(location.search);
  const item = params.get("item");
  const label = (sel) => document.querySelector(sel)?.textContent.trim();
  // The filters the server applied: none for an ?item= page, and only values it has a button for.
  const from = (k, sel) => (item ? [] : params.getAll(k).flatMap((v) => v.split(",")).filter((v) => /^[\w-]+$/.test(v) && label(sel(v))));
  const types = new Set(from("type", (t) => `.cl-type-filter[data-type="${t}"]`)), cats = new Set(from("area", (c) => `.cl-areas [data-cat="${c}"]`));
  const added = (root) => root.dispatchEvent(new CustomEvent("cl:added", { bubbles: true }));

  const show = () => {
    const only = types.size === 1 ? [...types][0] : types.size === 0 ? "" : null;
    for (const b of document.querySelectorAll(".cl-stat")) b.setAttribute("aria-pressed", String(b.dataset.onlyType === only));
    for (const b of document.querySelectorAll(".cl-type-filter")) b.setAttribute("aria-pressed", String(types.has(b.dataset.type)));
    for (const b of document.querySelectorAll(".cl-areas .cl-cat")) b.setAttribute("aria-pressed", String(cats.has(b.dataset.cat)));
    pills.replaceChildren(...[...[...types].map((t) => ["type", t, label(`.cl-type-filter[data-type="${t}"]`)]),
      ...[...cats].map((c) => ["cat", c, label(`.cl-areas [data-cat="${c}"]`)])].filter(([, , text]) => text).map(([kind, value, text]) => {
      const pill = document.createElement("span");
      pill.className = "cl-pill";
      pill.textContent = text;
      const x = document.createElement("button");
      x.type = "button";
      x.className = "cl-pill-x";
      x.dataset.kind = kind;
      x.dataset.value = value;
      x.setAttribute("aria-label", `Remove ${text} filter`);
      x.textContent = "×";
      pill.append(x);
      return pill;
    }));
    active.hidden = types.size + cats.size === 0;
    count.textContent = `${Number(list.dataset.matching).toLocaleString("en-US")} of ${Number(list.dataset.total).toLocaleString("en-US")}`;
  };

  const query = () => {
    const q = new URLSearchParams();
    for (const t of types) q.append("type", t);
    for (const c of cats) q.append("area", c);
    const s = q.toString();
    return `/changelog${s ? `?${s}` : ""}`;
  };
  const fetchPage = async (url) => {
    const res = await fetch(url, { headers: { accept: "text/html" } });
    if (!res.ok) throw new Error(String(res.status));
    const doc = new DOMParser().parseFromString(await res.text(), "text/html");
    if (!doc.querySelector(".cl-timeline")) throw new Error("no timeline");
    return doc;
  };
  // The later of two quick filter changes wins; an earlier answer arriving last is dropped, and so is a
  // page of older changes asked for before the filter changed.
  let asked = 0;
  const refilter = async () => {
    show();
    const url = query(), n = ++asked;
    list.setAttribute("aria-busy", "true");
    try {
      const doc = await fetchPage(url);
      if (n !== asked) return;
      const next = document.importNode(doc.querySelector(".cl-timeline"), true);
      list.replaceWith(next);
      list = next;
      for (const sel of [".cl-pages", ".cl-none"]) document.querySelector(sel)?.replaceWith(document.importNode(doc.querySelector(sel), true));
      history.replaceState(null, "", url);
      show();
      added(list);
    } catch {
      // The server can always serve the filtered page itself.
      if (n === asked) location.assign(url);
    } finally {
      if (n === asked) list.removeAttribute("aria-busy");
    }
  };

  const toggle = (set, v) => (set.has(v) ? set.delete(v) : set.add(v));
  document.addEventListener("click", (ev) => {
    const older = ev.target.closest("a.cl-older");
    // A click to open the link elsewhere (a new tab or window) is left to the browser.
    if (older && !(ev.defaultPrevented || ev.button || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey)) { ev.preventDefault(); void showOlder(older); return; }
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.classList.contains("cl-stat")) {
      const t = b.dataset.onlyType;
      const already = types.size === 1 && types.has(t);
      types.clear();
      if (t && !already) types.add(t);
    } else if (b.classList.contains("cl-clear")) { types.clear(); cats.clear(); }
    else if (b.classList.contains("cl-pill-x")) (b.dataset.kind === "type" ? types : cats).delete(b.dataset.value);
    else if (b.dataset.type) toggle(types, b.dataset.type);
    else if (b.dataset.cat) toggle(cats, b.dataset.cat);
    else return;
    void refilter();
  });

  // The next page's changes go below these, and keyboard focus moves to the first of them. The link to
  // newer changes stays; the next page's own link to older ones replaces this one.
  let loading = null;
  const showOlder = async (link) => {
    if (loading === list) return;
    const target = loading = list, n = asked;
    link.setAttribute("aria-busy", "true");
    try {
      const doc = await fetchPage(link.href);
      if (target !== list || n !== asked) return;
      const items = [...doc.querySelector(".cl-timeline").children].map((li) => document.importNode(li, true));
      list.append(...items);
      list.dataset.page = doc.querySelector(".cl-timeline").dataset.page;
      const next = doc.querySelector(".cl-pages .cl-older");
      if (next) link.replaceWith(document.importNode(next, true)); else link.remove();
      const nav = document.querySelector(".cl-pages");
      nav.hidden = !nav.querySelector("a");
      added(list);
      items.find((li) => li.classList.contains("cl-entry"))?.querySelector("summary")?.focus({ preventScroll: true });
    } catch {
      if (target === list && n === asked) location.assign(link.href);
    } finally {
      if (loading === target) loading = null;
      link.removeAttribute("aria-busy");
    }
  };

  show();
  let hash = location.hash.slice(1);
  try { hash = decodeURIComponent(hash); } catch { /* a malformed hash is used as is */ }
  const slug = item || hash;
  const target = slug && document.getElementById(slug);
  if (target && target.classList.contains("cl-entry")) {
    target.querySelector("details").open = true;
    target.classList.add("lit");
    target.scrollIntoView({ block: "center" });
    setTimeout(() => target.classList.remove("lit"), 2600);
  } else if (target && target.classList.contains("cl-milestone")) {
    target.scrollIntoView({ block: "center" });
  } else if (!target && !item && /^(?:[0-9a-f]{7,40}(?:-[a-z0-9-]+)?|v\d+(?:\.\d+)*)$/.test(hash)) {
    // An entry's slug or a release's tag on another page: the server serves the page that holds it.
    location.replace(`/changelog?item=${encodeURIComponent(hash)}`);
  }
})();

// Each change's demo thumbnail: a small, still copy of the live demo for its area on /features, drawn by
// the app's own CSS in a shadow root. /features is fetched once, when the first thumbnail nears the screen.
// Clicking a thumbnail opens a larger copy in a dialog, with a link to that feature on /features; Esc, the
// close button and a click on the backdrop close it. Without this script (or if /features doesn't load)
// the thumbnails stay hidden.
(() => {
  if (!document.querySelector(".cl-timeline") || !globalThis.IntersectionObserver || !globalThis.Element?.prototype.attachShadow) return;
  let features;
  const load = () => (features ??= fetch("/features")
    .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
    .then((html) => new DOMParser().parseFromString(html, "text/html"))
    .catch(() => null));
  const stage = (template, cls) => {
    const el = document.createElement("span");
    el.className = cls;
    el.inert = true;
    el.attachShadow({ mode: "open" }).append(document.importNode(template.content, true));
    return el;
  };
  const demo = (doc, id) => {
    const section = doc?.getElementById(id);
    const template = section?.querySelector(".demo-host > template");
    if (!template) return null;
    const title = section.querySelector("h2, h3")?.textContent.trim() || "this feature";
    return { template, title, label: template.content.querySelector("[aria-label]")?.getAttribute("aria-label") || title };
  };

  let dialog, opener;
  // The demo is drawn 880px wide, as on /features; on a narrower screen it is zoomed to the dialog's width.
  const fit = () => {
    const s = dialog?.open && dialog.querySelector(".cl-modal-stage");
    if (s) s.style.zoom = String(Math.min(1, dialog.querySelector(".cl-modal-body").clientWidth / 880));
  };
  addEventListener("resize", fit);
  let opening = false;
  const showLarge = async (slot) => {
    if (opening || dialog?.open) return;
    opening = true;
    let d;
    try { d = demo(await load(), slot.dataset.demo); } finally { opening = false; }
    if (!d) return;
    if (!dialog) {
      dialog = document.createElement("dialog");
      dialog.className = "cl-modal";
      dialog.innerHTML = '<button type="button" class="cl-modal-close" aria-label="Close">×</button><div class="cl-modal-body" role="img"></div><p class="cl-modal-foot"><a></a></p>';
      dialog.querySelector(".cl-modal-close").addEventListener("click", () => dialog.close());
      // A backdrop click targets the dialog itself, outside its box; a click on its own padding is inside.
      dialog.addEventListener("click", (event) => {
        const r = dialog.getBoundingClientRect();
        if (event.target === dialog && (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom)) dialog.close();
      });
      dialog.addEventListener("close", () => opener?.focus());
      document.body.append(dialog);
    }
    dialog.setAttribute("aria-label", d.label);
    const body = dialog.querySelector(".cl-modal-body");
    body.setAttribute("aria-label", d.label);
    body.replaceChildren(stage(d.template, "cl-modal-stage"));
    const link = dialog.querySelector(".cl-modal-foot a");
    link.href = `/features#${slot.dataset.demo}`;
    link.textContent = `See “${d.title}” on the Features page →`;
    opener = slot;
    dialog.showModal();
    fit();
    dialog.querySelector(".cl-modal-close").focus();
  };
  const mount = async (slot) => {
    const d = demo(await load(), slot.dataset.demo);
    if (!d) return;
    const thumb = stage(d.template, "cl-demo-stage");
    thumb.setAttribute("aria-hidden", "true");
    slot.append(thumb);
    slot.setAttribute("aria-label", `Show “${d.title}” larger`);
    slot.addEventListener("click", () => showLarge(slot));
    slot.hidden = false;
  };
  // A hidden slot never intersects, so watch its entry. Changes a filter or Show older adds are watched too.
  const bySlot = new Map();
  const watch = new IntersectionObserver((hits) => {
    for (const h of hits) if (h.isIntersecting) { watch.unobserve(h.target); mount(bySlot.get(h.target)); }
  }, { rootMargin: "600px 0px" });
  const observe = (root) => {
    // A filter replaces the timeline: let go of the changes it removed.
    for (const li of bySlot.keys()) if (!li.isConnected) { watch.unobserve(li); bySlot.delete(li); }
    for (const s of root.querySelectorAll(".cl-demo[data-demo]")) {
      const li = s.closest(".cl-entry");
      if (!li || bySlot.has(li)) continue;
      bySlot.set(li, s);
      watch.observe(li);
    }
  };
  observe(document);
  document.addEventListener("cl:added", (ev) => observe(ev.target));
})();

// Some browsers ring a clicked <summary> or button in the site's black focus outline. On the changelog a
// pointer never leaves one; the keyboard still gets the quieter amber ring (styles.css, .cl-pointer).
(() => {
  const root = document.documentElement;
  document.addEventListener("pointerdown", () => root.classList.add("cl-pointer"), true);
  document.addEventListener("keydown", () => root.classList.remove("cl-pointer"), true);
})();

// Subscribe by email without leaving the page. Without this script the form posts and the server answers
// with a page of its own.
(() => {
  const form = document.querySelector(".cl-subscribe");
  if (!form) return;
  const input = form.querySelector("input[type=email]");
  const button = form.querySelector("button");
  const status = form.querySelector(".cl-subscribe-status");
  // The live region stays in the page (visually hidden when idle or on success) so screen readers announce it.
  const show = (kind, text, seen = true) => {
    status.className = `cl-subscribe-status is-${kind}${seen ? "" : " visually-hidden"}`;
    status.textContent = text;
  };
  const MESSAGES = {
    400: "Not subscribed: that doesn’t look like a complete email address.",
    429: "Not subscribed: too many attempts. Wait a minute and try again.",
  };
  const idle = button.textContent;
  input.addEventListener("input", () => { button.textContent = idle; });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    button.textContent = idle;
    show("idle", "", false);
    if (!input.checkValidity()) { input.reportValidity(); return; }
    button.disabled = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const res = await fetch("/api/changelog/subscribe", {
        method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ email: input.value }), signal: controller.signal,
      });
      const body = await res.json().catch(() => null);
      if (res.ok && body?.ok) {
        show("ok", body.message || "Subscribed.", false);
        button.textContent = "Subscribed";
        form.reset();
        window.posthog?.capture?.("changelog_subscribe");
      } else {
        show("error", MESSAGES[res.status] || "Not subscribed: email updates aren’t available right now. Please try again later.");
      }
    } catch {
      show("error", "Not subscribed: no reply came through. Check your connection and try again.");
    } finally {
      clearTimeout(timer);
      button.disabled = false;
    }
  });
})();


// Change only velocity labels/numbers, preserving the active type/area filters and focus.
(() => {
  const controls = document.querySelector(".cl-period-controls");
  const boxes = [...document.querySelectorAll(".cl-stat[data-counts]")];
  if (!controls || !boxes.length) return;
  const periods = ["day", "week", "month", "year"];
  const next = controls.querySelector("[data-stat-period]");
  const pause = controls.querySelector("[data-stat-pause]");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let index = 0, timer = null, userPaused = false;
  const values = boxes.map((box) => JSON.parse(box.dataset.counts));
  const show = () => {
    const period = periods[index];
    next.textContent = `Past ${period}`;
    next.setAttribute("aria-label", `Past ${period}. Show next statistics period`);
    boxes.forEach((box, i) => {
      box.querySelector(".cl-stat-label").textContent = `${box.dataset.periodLabel} in the past ${period}`;
      box.querySelector(".cl-stat-n").textContent = values[i][period].toLocaleString("en-US");
    });
  };
  const advance = () => { index = (index + 1) % periods.length; show(); };
  const sync = () => {
    clearInterval(timer);
    timer = null;
    const paused = userPaused || motion.matches;
    pause.disabled = motion.matches;
    pause.textContent = motion.matches ? "Paused" : userPaused ? "Play" : "Pause";
    pause.setAttribute("aria-pressed", String(paused));
    pause.setAttribute("aria-label", motion.matches ? "Statistics cycle paused for reduced motion" : userPaused ? "Play statistics cycle" : "Pause statistics cycle");
    if (!paused && !document.hidden) timer = setInterval(advance, 8000);
  };
  next.addEventListener("click", () => { advance(); sync(); });
  pause.addEventListener("click", () => { userPaused = !userPaused; sync(); });
  document.addEventListener("visibilitychange", sync);
  motion.addEventListener("change", sync);
  controls.hidden = false;
  show();
  sync();
})();
