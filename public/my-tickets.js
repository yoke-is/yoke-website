// yoke.is/support/mine (src/my-tickets-page.js): the signed-in person's tickets. Every call carries a
// fresh Clerk session token; the server decides which tickets are theirs. Ticket text is set as text.
(() => {
  // The same words as a ticket's own page (public/support.js).
  const STATUS = { awaiting_support: "Waiting on us", awaiting_user: "We replied", resolved: "Resolved" };
  const note = document.getElementById("mine-status");
  const list = document.getElementById("mine-list");

  const signInNote = () => {
    const a = document.createElement("a");
    a.href = "/sign-in";
    a.textContent = "Sign in";
    note.replaceChildren(a, " with your Yoke account to see your tickets. A ticket's own link opens it without signing in.");
  };

  async function show(clerk) {
    const token = await clerk.session.getToken().catch(() => null);
    if (!token) return signInNote();
    let r;
    try {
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
      li.append(a, meta);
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
