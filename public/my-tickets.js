// yoke.is/support/mine (src/my-tickets-page.js): the signed-in person's tickets. Every call carries a
// fresh Clerk session token; the server decides which tickets are theirs. Ticket text is set as text.
(() => {
  // The same words as a ticket's own page (public/support.js).
  const STATUS = { awaiting_support: "Waiting on us", awaiting_user: "We replied", resolved: "Resolved" };
  const note = document.getElementById("mine-status");
  const list = document.getElementById("mine-list");

  const signInNote = () => {
    const a = document.createElement("a");
    a.href = "/sign-in#log-in";
    a.textContent = "Sign in";
    note.replaceChildren(a, " with your Yoke account to see your tickets. A ticket's own link opens it without signing in.");
  };

  // "Replace link" on a ticket's row: asks first, as every copy of the old link stops working.
  function replacer(clerk, t, link) {
    const box = document.createElement("div");
    box.className = "replace-link";
    const button = (text, onclick) => Object.assign(document.createElement("button"), { type: "button", textContent: text, onclick });
    // On the page from the start, so a screen reader reads out what is put in it.
    const words = document.createElement("p");
    words.id = `replace-words-${t.number}`;
    words.setAttribute("role", "status");
    // The words come under the buttons and Cancel is as wide as this one, in a column of its own (styles.css),
    // so however the page scrolls, a second press at the same place can't reach the answer beside it. After
    // Cancel it lands here again, where a double click's second click asks nothing.
    const ask = button("Replace link", (e) => {
      if (e.detail > 1) return;
      no.style.minWidth = `${ask.getBoundingClientRect().width}px`;
      words.textContent = "Make a new link? The old one stops working for everyone, also in Yoke and in emails you already have.";
      ask.replaceWith(no, yes);
      // Kept once the words go, or a page at its end moves down and another ticket comes under the pointer.
      box.style.minHeight = `${box.getBoundingClientRect().height}px`;
      // Nobody should see the answers without the question.
      box.scrollIntoView({ block: "nearest", behavior: "instant" });
      no.focus();
    });
    ask.setAttribute("aria-label", `Replace link of ticket #${t.number}`);
    const done = (text) => {
      words.textContent = text;
      no.remove();
      yes.replaceWith(ask);
      ask.focus();
    };
    // A double click's second click answers nothing.
    const no = button("Cancel", (e) => { if (e.detail < 2) done(""); });
    const yes = button("Replace link", async (e) => {
      if (e.detail > 1) return;
      yes.disabled = no.disabled = true;
      words.textContent = "Replacing…";
      let r;
      try {
        const token = await clerk.session?.getToken();
        if (token) {
          const res = await fetch("/api/support/replace-link", { method: "POST",
            headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ number: t.number }) });
          r = { status: res.status, ...(await res.json().catch(() => ({}))) };
        } else r = { status: 401 };
      } catch {
        r = { status: 0 };
      }
      yes.disabled = no.disabled = false;
      if (r.ok) {
        link.href = r.url;
        return done("Done. The old link no longer works; this ticket now opens with its new one.");
      }
      done(r.status === 401 ? "Sign in again to replace this link."
        : r.status === 429 ? "Too many tries just now. Wait a minute and try again."
        : r.status === 404 ? "This ticket isn't yours to change any more. Reload this page."
        // The answer may be lost after the change was made, so this doesn't say the old link still works.
        : "We couldn't tell whether the link was replaced. Reload this page: the ticket's link here is always the one that works.");
    });
    for (const b of [yes, no]) b.setAttribute("aria-describedby", words.id);
    box.append(ask, words);
    return box;
  }

  async function show(clerk) {
    let r;
    try {
      const token = await clerk.session.getToken();
      if (!token) return signInNote();
      const res = await fetch("/api/support/my-tickets", { headers: { authorization: `Bearer ${token}` } });
      r = { status: res.status, ...(await res.json().catch(() => ({}))) };
    } catch {
      r = { status: 0 };
    }
    if (r.status === 401) return signInNote();
    if (!r.ok) {
      note.textContent = "Your tickets can't be shown right now. Try again in a minute.";
      return;
    }
    note.textContent = r.tickets.length
      ? `${r.tickets.length}${r.more ? "+" : ""} ticket${r.tickets.length === 1 ? "" : "s"}${r.more ? ", the most recent shown" : ""}`
      : "You have no tickets.";
    list.replaceChildren(...r.tickets.map((t) => {
      const li = document.createElement("li");
      li.className = t.status === "awaiting_user" ? "is-waiting" : "";
      const a = document.createElement("a");
      a.href = t.url;
      a.textContent = `#${t.number} ${t.subject}`;
      const meta = document.createElement("span");
      meta.className = "who";
      meta.textContent = `${t.type === "bug" ? "Bug · " : ""}${STATUS[t.status] || t.status} · last change ${new Date(t.updated_at).toLocaleString()}` +
        (t.signed_in ? "" : " · opened without signing in");
      li.append(a, meta, replacer(clerk, t, a));
      return li;
    }));
  }

  addEventListener("load", async () => {
    const clerk = window.Clerk;
    if (!clerk) {
      note.textContent = "Your tickets can't be shown right now. Try again in a minute.";
      return;
    }
    try {
      await clerk.load();
    } catch {
      note.textContent = "Your tickets can't be shown right now. Try again in a minute.";
      return;
    }
    if (!clerk.session) return signInNote();
    await show(clerk);
  });
})();
