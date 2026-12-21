// The Features page's live demos: the board's epic filter and card drawer, and the voice
// composer's three modes. Everything is local and made up; nothing is sent anywhere.
(() => {
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  // Each demo lives in its own shadow root, so the page's styles never reach it.
  const find = (sel) => [...document.querySelectorAll(".demo-host")].map((h) => h.shadowRoot?.querySelector(sel)).find(Boolean);

  // Board: an epic filters the lanes; a card opens the drawer.
  const board = find('[data-demo="board"]');
  if (board) {
    const COMMENTS = {
      "srch-44": [
        ["crawler", "9:58", "Ready to raise it. This changes production load, so I'm waiting for an owner's go."],
        ["Marcus Webb", "10:20", "Fine by infra up to 4x today's rate. Start with 500 sites."],
        ["Lena Ortiz", "10:32", "Agreed. Let's watch error rates for a day before the rest."],
      ],
      "srch-42": [
        ["Priya Raman", "10:44", "Keep the boost small for pages older than a week."],
        ["ranker", "10:46", "Done: the boost fades to zero over seven days."],
      ],
    };
    const STATUS = { backlog: "Open", blocked: "Blocked", in_progress: "In progress", done: "Closed" };
    const epics = [...board.querySelectorAll(".epic")];
    const cards = [...board.querySelectorAll(".card")];
    const drawer = board.querySelector(".drawer");
    const el = (tag, cls, text) => {
      const n = document.createElement(tag);
      if (cls) n.className = cls;
      if (text != null) n.textContent = text;
      return n;
    };
    const filter = (id) => {
      for (const e of epics) {
        const on = e.dataset.epic === id;
        e.classList.toggle("on", on);
        e.setAttribute("aria-pressed", String(on));
      }
      for (const c of cards) c.hidden = !!id && c.dataset.epic !== id;
      if (!drawer.hidden && cards.some((c) => c.hidden && c.dataset.card === drawer.dataset.card)) {
        drawer.hidden = true;
        epics.find((e) => e.dataset.epic === id)?.focus();
      }
      for (const lane of board.querySelectorAll(".lane")) {
        const shown = lane.querySelectorAll(".card:not([hidden])").length;
        lane.querySelector("[data-count]").textContent = String(shown);
        // An empty lane says so, as the app's board does.
        let empty = lane.querySelector(".lane-empty");
        if (!shown && !empty) lane.querySelector(".lane-cards").append((empty = el("p", "lane-empty", "Nothing here")));
        if (empty) empty.hidden = shown > 0;
      }
    };
    for (const e of epics) e.addEventListener("click", () => filter(e.classList.contains("on") ? null : e.dataset.epic));
    const open = (card) => {
      const id = card.dataset.card;
      const lane = card.closest(".lane").classList[1].replace("lane-", "");
      const epic = epics.find((e) => e.dataset.epic === card.dataset.epic);
      const who = card.querySelector(".s span:not(.chip):not(.size)");
      const head = el("div", "drawer-head");
      head.append(el("span", "chip", card.querySelector(".chip").textContent));
      const close = el("button", "close", "×");
      close.type = "button";
      close.setAttribute("aria-label", "Close");
      close.addEventListener("click", () => { drawer.hidden = true; card.focus(); });
      head.append(close);
      const dl = el("dl");
      for (const [k, v] of [["Status", STATUS[lane]], ["Responsible", who ? who.textContent : id === "srch-44" ? "crawler" : "Nobody"], ["Epic", epic.querySelector(".t").textContent]]) {
        dl.append(el("dt", null, k), el("dd", null, v));
      }
      const comments = COMMENTS[id] ?? [];
      const nodes = [head, el("h2", null, card.querySelector(".t").textContent), dl, el("h3", null, `Comments (${comments.length})`)];
      for (const [name, at, text] of comments) {
        const c = el("div", "comment");
        const w = el("div", "who");
        w.append(el("b", null, name), ` ${at}`);
        c.append(w, el("p", null, text));
        nodes.push(c);
      }
      if (!comments.length) nodes.push(el("p", "muted", "No comments yet."));
      drawer.replaceChildren(...nodes);
      drawer.dataset.card = id;
      drawer.hidden = false;
      close.focus();
    };
    for (const c of cards) c.addEventListener("click", () => open(c));
    board.addEventListener("keydown", (e) => { if (e.key === "Escape" && !drawer.hidden) drawer.hidden = true; });
    drawer.querySelector("[data-close]")?.addEventListener("click", () => { drawer.hidden = true; });
  }

  // Voice: Send, Push to talk (hold the button) and Speak (talks, pauses, sends itself).
  const voice = find('[data-demo="voice"]');
  if (voice) {
    const listen = voice.querySelector(".vc-listen");
    const caption = voice.querySelector(".vc-caption");
    const bars = [...voice.querySelectorAll(".vc-level i")];
    const text = voice.querySelector(".vc-text");
    const thread = voice.querySelector(".voice-thread");
    const buttons = [...voice.querySelectorAll(".vc-modes button")];
    const toggle = voice.querySelector(".vc-toggle");
    const LINES = [
      ["Ask tests to cover the empty query too.", "Done: tests now covers the empty query, 3 new cases passing."],
      ["What's blocking the crawl change?", "It needs an owner's go on production load. Marcus said yes up to 4x."],
      ["Ship the freshness flag to 5% tonight.", "Scheduled for 9 pm, after tests and review pass."],
    ];
    let mode = "speak";
    let run = 0;
    let line = 0;
    const wait = (ms, id) => new Promise((ok, no) => setTimeout(() => (id === run ? ok() : no()), ms));
    const level = (on) => {
      for (const b of bars) {
        const h = on ? 2 + Math.round(Math.random() * 12) : 2;
        b.style.height = `${h}px`;
        b.classList.toggle("on", on && h > 5);
      }
    };
    const state = (tone, words) => {
      listen.hidden = !tone;
      if (tone) listen.dataset.tone = tone;
      caption.textContent = words ?? "";
    };
    const draft = (done, interim = "") => {
      text.replaceChildren();
      if (done) text.append(Object.assign(document.createElement("span"), { textContent: done }));
      if (interim) text.append(Object.assign(document.createElement("span"), { className: "vc-interim", textContent: interim }));
    };
    const post = (mine, reply) => {
      const me = document.createElement("div");
      me.className = "msg me";
      me.append(Object.assign(document.createElement("div"), { className: "bubble", textContent: mine }));
      thread.append(me);
      setTimeout(() => {
        const r = document.createElement("div");
        r.className = "msg";
        const who = document.createElement("div");
        who.className = "who";
        who.append(Object.assign(document.createElement("b"), { textContent: "Concierge" }), Object.assign(document.createElement("span"), { textContent: "now" }));
        r.append(who, Object.assign(document.createElement("p"), { textContent: reply }));
        thread.append(r);
        while (thread.children.length > 4) thread.firstElementChild.remove();
      }, still ? 0 : 900);
    };
    let jitter = 0;
    const talking = (on) => {
      clearInterval(jitter);
      level(on);
      if (on && !still) jitter = setInterval(() => level(true), 110);
    };
    // Words arrive a few at a time, lighter until they settle, as in the app.
    let heard = "";
    async function hear(sentence, id) {
      const words = sentence.split(" ");
      heard = "";
      state("hearing", "Hearing you");
      talking(true);
      for (let i = 1; i <= words.length; i++) {
        draft(words.slice(0, Math.max(0, i - 2)).join(" "), (i > 2 ? " " : "") + words.slice(Math.max(0, i - 2), i).join(" "));
        heard = words.slice(0, i).join(" ");
        await wait(still ? 0 : 260, id);
      }
      draft(sentence);
      talking(false);
    }
    async function speakLoop(id) {
      for (;;) {
        const [said, reply] = LINES[line++ % LINES.length];
        state("live", "Listening");
        draft("");
        await wait(1400, id);
        await hear(said, id);
        for (let left = 3000; left > 0; left -= 100) {
          state("counting", `Sending in ${Math.ceil(left / 1000)} s`);
          listen.style.setProperty("--vc-progress", `${100 - left / 30}%`);
          await wait(100, id);
        }
        listen.style.removeProperty("--vc-progress");
        draft("");
        post(said, reply);
        state("live", "Listening");
        await wait(3200, id);
      }
    }
    const setMode = (m) => {
      mode = m;
      run++;
      talking(false);
      for (const b of buttons) {
        b.setAttribute("aria-pressed", String(b.dataset.mode === m));
        b.removeAttribute("data-mic");
      }
      toggle.hidden = m !== "speak";
      draft("");
      if (m === "send") {
        state(null);
        text.dataset.placeholder = "Message Concierge — @ to ask another";
      } else if (m === "ptt") {
        state("idle", "Hold Fn to talk");
        text.dataset.placeholder = "Hold Push to talk and speak";
      } else {
        voice.querySelector('[data-mode="speak"]').dataset.mic = "live";
        if (still) {
          state("hearing", "Hearing you");
          draft(LINES[0][0]);
        } else speakLoop(run).catch(() => {});
      }
    };
    for (const b of buttons) b.addEventListener("click", () => b.dataset.mode !== mode && setMode(b.dataset.mode));
    // Push to talk: hold the button (the app also takes a held Fn, or the key chosen in Settings).
    const ptt = voice.querySelector('[data-mode="ptt"]');
    let held = null;
    ptt.addEventListener("pointerdown", (e) => {
      if (mode !== "ptt") return;
      e.preventDefault();
      try {
        ptt.setPointerCapture(e.pointerId);
      } catch {
        // The pointer already ended; release still runs on pointerup.
      }
      ptt.dataset.mic = "live";
      const id = ++run;
      const [said, reply] = LINES[line++ % LINES.length];
      held = { said, reply };
      hear(said, id).catch(() => {});
    });
    const release = () => {
      if (!held) return;
      run++;
      talking(false);
      ptt.removeAttribute("data-mic");
      state("idle", "Hold Fn to talk");
      draft("");
      // Only what was heard goes out; a release before any words sends nothing, as in the app.
      if (heard) post(heard, heard === held.said ? held.reply : "Got it.");
      held = null;
    };
    ptt.addEventListener("pointerup", release);
    ptt.addEventListener("pointercancel", release);
    // Speak runs only while the demo is on screen.
    if (!still && "IntersectionObserver" in window) {
      let seen = false;
      new IntersectionObserver(([e]) => {
        if (e.isIntersecting && !seen) { seen = true; if (mode === "speak") setMode("speak"); }
        else if (!e.isIntersecting && seen) { seen = false; run++; talking(false); }
      }).observe(voice);
    } else setMode("speak");
  }
})();

import('/feature-links.mjs').then(({ installSectionLinks }) => {
  installSectionLinks(document, location, navigator.clipboard);
}).catch((error) => console.error('Feature section links', error));

import('/voice-chapters.mjs').then(({ installVoiceChapters }) => {
  installVoiceChapters(document);
}).catch((error) => console.error('Voice demo chapters', error));
