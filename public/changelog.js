// Filters for yoke.is/changelog, as on a classic changelog: badges and the Type and Area buttons toggle a
// filter (an entry shows if it has any chosen area and any chosen type); a stat box shows one type alone,
// and Total changes clears it. The Contributor menu shows one person's changes, and their totals. The page
// holds one page of changes (src/changelog.js, PAGE_SIZE), so a filter asks the server for its first page
// (?type=…&area=…&contributor=…) and swaps the timeline in, keeping the URL in step; Show older adds the
// next page below. /changelog?item=<slug> (or #<slug>), the link beside a title, opens that entry and flashes it; a #<slug> on
// another page reloads as ?item=<slug>, which the server serves on its page.
// Without this script the filters do nothing, the titles still expand, and Show older is a link.
(() => {
  let list = document.querySelector(".cl-timeline");
  // Section headings brought in later get their copy-link button too.
  const headingLinks = () => import("/heading-links.mjs").then((m) => m.installSectionLinks(document, location, navigator.clipboard)).catch(() => {});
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

  // One person's id, or "" for everyone; there is no menu while no entry names anyone.
  const people = document.querySelector(".cl-contributor select");
  const nameOf = (id) => [...(people?.options ?? [])].find((o) => id && o.value === id)?.textContent;
  // The person a page from the server is for: its own answer, as it drops someone no entry names any more.
  const servedFor = (doc) => doc.querySelector(".cl-contributor option[selected]")?.value ?? "";
  // Whose entries and totals are on screen, and who was asked for: the menu names the first until the answer comes.
  let person = servedFor(document), wanted = person;

  const show = () => {
    if (people) people.value = person;
    const only = types.size === 1 ? [...types][0] : types.size === 0 ? "" : null;
    for (const b of document.querySelectorAll(".cl-stat")) b.setAttribute("aria-pressed", String(b.dataset.onlyType === only));
    for (const b of document.querySelectorAll(".cl-type-filter")) b.setAttribute("aria-pressed", String(types.has(b.dataset.type)));
    for (const b of document.querySelectorAll(".cl-areas .cl-cat")) b.setAttribute("aria-pressed", String(cats.has(b.dataset.cat)));
    pills.replaceChildren(...[["contributor", person, nameOf(person)], ...[...types].map((t) => ["type", t, label(`.cl-type-filter[data-type="${t}"]`)]),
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
    active.hidden = types.size + cats.size === 0 && !person;
    count.textContent = `${Number(list.dataset.matching).toLocaleString("en-US")} of ${Number(list.dataset.total).toLocaleString("en-US")}`;
  };

  const query = () => {
    const q = new URLSearchParams();
    for (const t of types) q.append("type", t);
    for (const c of cats) q.append("area", c);
    if (wanted) q.set("contributor", wanted);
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
  // The totals are the chosen person's. The boxes stay, so the period they show and the focus do too.
  const showTotals = (doc) => {
    for (const box of document.querySelectorAll(".cl-stat")) {
      const next = doc.querySelector(`.cl-stat[data-only-type="${box.dataset.onlyType}"]`);
      if (next.dataset.counts) box.dataset.counts = next.dataset.counts;
      else box.querySelector(".cl-stat-n").textContent = next.querySelector(".cl-stat-n").textContent;
    }
    document.dispatchEvent(new Event("cl-counts"));
  };
  // The later of two quick filter changes wins; an earlier answer arriving last is dropped, and so is a
  // page of older changes asked for before the filter changed.
  let asked = 0;
  const refilter = async () => {
    show();
    const url = query(), n = ++asked;
    list.setAttribute("aria-busy", "true");
    people?.setAttribute("aria-busy", "true");
    try {
      const doc = await fetchPage(url);
      if (n !== asked) return;
      const next = document.importNode(doc.querySelector(".cl-timeline"), true);
      list.replaceWith(next);
      headingLinks();
      list = next;
      for (const sel of [".cl-pages", ".cl-none"]) document.querySelector(sel)?.replaceWith(document.importNode(doc.querySelector(sel), true));
      showTotals(doc);
      const options = doc.querySelectorAll(".cl-contributor option");
      if (options.length) people?.replaceChildren(...[...options].map((o) => document.importNode(o, true)));
      person = wanted = servedFor(doc);
      history.replaceState(null, "", query());
      show();
    } catch {
      // The server can always serve the filtered page itself.
      if (n === asked) location.assign(url);
    } finally {
      if (n === asked) { list.removeAttribute("aria-busy"); people?.removeAttribute("aria-busy"); }
    }
  };

  // An entry, or a change shown inside a release's item.
  const CHANGE = ".cl-entry, .cl-part";

  // Opens an entry's words, brings it on screen and flashes it.
  let flashed, unlit;
  const flash = (entry) => {
    clearTimeout(unlit);
    flashed?.classList.remove("lit");
    flashed = entry;
    entry.querySelector("details").open = true;
    entry.classList.add("lit");
    entry.scrollIntoView({ block: "center" });
    unlit = setTimeout(() => entry.classList.remove("lit"), 2600);
  };

  const toggle = (set, v) => (set.has(v) ? set.delete(v) : set.add(v));
  document.addEventListener("click", (ev) => {
    const older = ev.target.closest("a.cl-older"), link = ev.target.closest(CHANGE) && ev.target.closest("a.section-copy");
    // A click to open the link elsewhere (a new tab or window) is left to the browser.
    if ((older || link) && !(ev.defaultPrevented || ev.button || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey)) {
      ev.preventDefault();
      if (older) { void showOlder(older); return; }
      // The entry is on this page already: only the address changes, so the filters and older pages stay.
      history.replaceState(null, "", link.href);
      flash(link.closest(CHANGE));
      return;
    }
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.classList.contains("cl-stat")) {
      const t = b.dataset.onlyType;
      const already = types.size === 1 && types.has(t);
      types.clear();
      if (t && !already) types.add(t);
    } else if (b.classList.contains("cl-clear")) { types.clear(); cats.clear(); wanted = ""; }
    else if (b.dataset.kind === "contributor") wanted = "";
    else if (b.classList.contains("cl-pill-x")) (b.dataset.kind === "type" ? types : cats).delete(b.dataset.value);
    else if (b.dataset.type) toggle(types, b.dataset.type);
    else if (b.dataset.cat) toggle(cats, b.dataset.cat);
    else return;
    void refilter();
  });

  people?.addEventListener("change", () => { wanted = people.value; void refilter(); });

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
      // Nobody is credited as this person any more, so these are everyone's changes: start over.
      if (servedFor(doc) !== person) { wanted = servedFor(doc); void refilter(); return; }
      const items = [...doc.querySelector(".cl-timeline").children].map((li) => document.importNode(li, true));
      list.append(...items);
      headingLinks();
      list.dataset.page = doc.querySelector(".cl-timeline").dataset.page;
      const next = doc.querySelector(".cl-pages .cl-older");
      if (next) link.replaceWith(document.importNode(next, true)); else link.remove();
      const nav = document.querySelector(".cl-pages");
      nav.hidden = !nav.querySelector("a");
      items.find((li) => li.classList.contains("cl-entry"))?.querySelector("summary")?.focus({ preventScroll: true });
    } catch {
      if (target === list && n === asked) location.assign(link.href);
    } finally {
      if (loading === target) loading = null;
      link.removeAttribute("aria-busy");
    }
  };

  show();
  // Goes to the change, release or section the address names. A link followed from this page changes only the hash.
  const land = (named) => {
    let hash = location.hash.slice(1);
    try { hash = decodeURIComponent(hash); } catch { /* a malformed hash is used as is */ }
    const slug = named || hash;
    // A section's id names its oldest change; when the list has regrouped, the heading that change is under now,
    // or the change itself inside a release's item.
    const sha = slug.match(/^[a-z]+-([0-9a-f]{7})$/)?.[1];
    let under = sha && list.querySelector(`:is(${CHANGE})[id^="${sha}"]`);
    while (under && !under.matches(".cl-section, .cl-part")) under = under.previousElementSibling;
    const target = slug ? document.getElementById(slug) || under : null;
    if (target?.matches(CHANGE)) {
      flash(target);
    } else if (target?.closest(".cl-timeline")) {
      // A release or a section can be taller than the window, so its heading goes at the top.
      target.scrollIntoView({ block: "start" });
    } else if (!target && !named && /^(?:[0-9a-f]{7,40}(?:-[a-z0-9-]+)?|v\d+(?:\.\d+)*|[a-z]+-[0-9a-f]{7})$/.test(hash)) {
      // An entry's slug, a release's tag or a section's heading on another page: the server serves the page that holds it.
      location.replace(`/changelog?item=${encodeURIComponent(hash)}`);
    }
  };
  land(item);
  addEventListener("hashchange", () => land(""));
})();

// Each change's picture opens larger in a dialog; Esc, the close button and a click on the backdrop close
// it. One that stands for its whole area also links to that area on /features. Without this script a
// picture opens as an ordinary link to its image.
(() => {
  if (!document.querySelector(".cl-timeline") || !globalThis.HTMLDialogElement) return;
  let dialog;
  const make = () => {
    dialog = document.createElement("dialog");
    dialog.className = "cl-modal";
    dialog.innerHTML = '<button type="button" class="cl-modal-close" aria-label="Close">×</button><div class="cl-modal-body"></div><p class="cl-modal-foot"></p>';
    dialog.querySelector(".cl-modal-close").addEventListener("click", () => dialog.close());
    // A backdrop click targets the dialog itself, outside its box; a click on its own padding is inside.
    dialog.addEventListener("click", (event) => {
      const r = dialog.getBoundingClientRect();
      if (event.target === dialog && (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom)) dialog.close();
    });
    document.body.append(dialog);
  };
  document.addEventListener("click", (ev) => {
    const shot = ev.target.closest("a.cl-shot");
    // A click to open the picture elsewhere (a new tab or window) is left to the browser.
    if (!shot || ev.defaultPrevented || ev.button || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    ev.preventDefault();
    if (!dialog) make();
    const small = shot.querySelector("img");
    const large = new Image(small.getAttribute("width"), small.getAttribute("height"));
    large.src = small.src;
    large.alt = "";
    dialog.setAttribute("aria-label", small.alt);
    dialog.querySelector(".cl-modal-body").replaceChildren(large);
    const foot = dialog.querySelector(".cl-modal-foot");
    foot.textContent = small.alt;
    if (shot.dataset.feature) {
      const link = document.createElement("a");
      link.href = `/features#${shot.dataset.feature}`;
      link.textContent = "See it on the Features page →";
      foot.append(". ", link);
    }
    dialog.showModal();
    dialog.querySelector(".cl-modal-close").focus();
  });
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
  const show = () => {
    const period = periods[index];
    next.textContent = `Past ${period}`;
    next.setAttribute("aria-label", `Past ${period}. Show next statistics period`);
    boxes.forEach((box) => {
      box.querySelector(".cl-stat-label").textContent = `${box.dataset.periodLabel} in the past ${period}`;
      box.querySelector(".cl-stat-n").textContent = JSON.parse(box.dataset.counts)[period].toLocaleString("en-US");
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
  document.addEventListener("cl-counts", show);
  motion.addEventListener("change", sync);
  controls.hidden = false;
  show();
  sync();
})();
