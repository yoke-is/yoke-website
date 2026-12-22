// yoke.is/admin (src/admin-page.js): the support queue for the customer success group. Every call
// carries a fresh Clerk session token; the server decides who is a member, and this page shows only
// what it answers. Text from tickets is set as text, never as HTML.
(() => {
  const STATUS = { awaiting_support: "Needs a reply", awaiting_user: "Waiting on the person", resolved: "Resolved" };
  const $ = (id) => document.getElementById(id);
  const note = $("admin-status");
  const queueBox = $("queue");
  const list = $("queue-list");
  const view = $("queue-view");
  const more = $("queue-more");
  const queueStatus = $("queue-status");
  const ticketBox = $("ticket");
  const thread = $("ticket-thread");
  const statusForm = $("status-form");
  const replyForm = $("reply-form");
  const ticketStatus = $("ticket-status");
  let clerk = null;
  let refused = false;
  let shown = null; // the ticket on screen, which a reply or status change goes to
  let latest = 0; // counts loads: an answer to any but the latest one is dropped
  const drafts = new Map(); // unsent replies, by ticket
  const rows = new Map(); // the queue's tickets on screen, by id, in order
  let next = null; // where the queue on screen goes on, when the server has more

  const say = (el, kind, text) => { el.className = `status ${kind === "error" ? "is-error" : "is-ok"}`; el.textContent = text; };
  const when = (iso) => new Date(iso).toLocaleString();

  const signInNote = () => {
    const a = document.createElement("a");
    a.href = "/sign-in";
    a.textContent = "Sign in";
    note.replaceChildren(a, " with your Yoke account, then open yoke.is/admin again.");
  };
  // Anyone the server turns away sees only this: no queue, no ticket.
  const refuse = (error) => {
    refused = true;
    queueBox.hidden = true;
    ticketBox.hidden = true;
    list.replaceChildren();
    rows.clear();
    thread.replaceChildren();
    if (error === "sign_in_required") return signInNote();
    note.textContent = error === "not_a_member"
      ? "This page is for Yoke's customer success group, and your account isn't in it."
      : "The support queue isn't available right now. Try again in a minute.";
  };

  async function call(path, init = {}) {
    let r;
    try {
      const token = await clerk.session?.getToken();
      if (!token) {
        refuse("sign_in_required");
        return { ok: false, status: 401, error: "sign_in_required" };
      }
      r = await fetch(path, { ...init, headers: { ...init.headers, authorization: `Bearer ${token}`, ...(init.body && { "content-type": "application/json" }) } });
    } catch {
      return { ok: false, status: 0, error: "network" };
    }
    const body = await r.json().catch(() => ({}));
    if (r.status === 401 || r.status === 403) refuse(body.error || "unavailable");
    return { status: r.status, ...body };
  }

  const ticketId = () => (/^#t(\d+)$/.exec(location.hash) || [])[1] || null;

  function queueRow(t) {
    const li = document.createElement("li");
    li.className = t.status === "awaiting_support" ? "is-waiting" : "";
    const a = document.createElement("a");
    a.href = `#t${t.id}`;
    a.textContent = `#${t.id} ${t.subject}`;
    const meta = document.createElement("span");
    meta.className = "who";
    meta.textContent = `${STATUS[t.status] || t.status} · ${t.email} · last change ${when(t.updated_at)}`;
    li.append(a, meta);
    return li;
  }

  // Adds a page to the queue on screen. A ticket that moved down since an earlier page shows once, in
  // its new place.
  function addPage(r) {
    for (const t of r.tickets) {
      rows.get(t.id)?.li.remove();
      rows.delete(t.id);
      const li = queueRow(t);
      rows.set(t.id, { status: t.status, li });
      list.append(li);
    }
    next = r.next;
    more.hidden = !next;
    const waiting = [...rows.values()].filter((t) => t.status === "awaiting_support").length;
    note.textContent = `${rows.size}${next ? "+" : ""} ticket${rows.size === 1 ? "" : "s"}` +
      (view.value === "open" ? `, ${waiting} needing a reply` : "");
  }

  async function showQueue() {
    const load = ++latest;
    more.hidden = true; // until this view's first page says where it goes on
    queueStatus.textContent = "";
    const r = await call(`/api/support/queue?status=${encodeURIComponent(view.value)}`);
    if (load !== latest || refused) return;
    if (!r.ok) {
      note.textContent = "Couldn't load the queue. Try again.";
      return;
    }
    list.replaceChildren();
    rows.clear();
    addPage(r);
    ticketBox.hidden = true;
    queueBox.hidden = false;
  }

  async function showMore() {
    const load = latest; // a view or ticket opened meanwhile drops this page
    more.disabled = true;
    queueStatus.textContent = "";
    const r = await call(`/api/support/queue?status=${encodeURIComponent(view.value)}&after=${encodeURIComponent(next)}`);
    more.disabled = false;
    if (load !== latest || refused) return;
    if (!r.ok) return say(queueStatus, "error", "Couldn't load more tickets. Try again.");
    addPage(r);
    rows.get(r.tickets[0]?.id)?.li.querySelector("a").focus();
  }

  async function showTicket(id) {
    const load = ++latest;
    const r = await call(`/api/support/tickets/${id}`);
    if (load !== latest || refused) return;
    if (!r.ok) {
      note.textContent = r.error === "not_found" ? `There's no ticket #${id}.` : "Couldn't load that ticket. Try again.";
      return;
    }
    const t = r.ticket;
    const box = replyForm.elements.message;
    if (shown !== id) {
      if (shown) drafts.set(shown, box.value);
      box.value = drafts.get(id) || "";
      ticketStatus.textContent = "";
      shown = id;
    }
    note.textContent = "";
    $("ticket-subject").textContent = `#${t.id} ${t.subject}`;
    $("ticket-meta").textContent = `${t.email}${t.signed_in ? " (signed in)" : ""} · ${t.source}` +
      `${t.app_version ? ` · ${t.app_version}` : ""}${t.os ? ` · ${t.os}` : ""} · opened ${when(t.created_at)}`;
    statusForm.elements.status.value = t.status;
    thread.replaceChildren(...t.messages.map((m) => {
      const li = document.createElement("li");
      li.className = m.role === "admin" ? "is-admin" : "";
      const who = document.createElement("span");
      who.className = "who";
      who.textContent = `${m.role === "admin" ? `Yoke${m.author_name ? ` (${m.author_name})` : ""}` : t.email} · ${when(m.created_at)}`;
      li.append(who, m.body);
      return li;
    }));
    queueBox.hidden = true;
    ticketBox.hidden = false;
  }

  const route = () => {
    if (refused) return;
    ticketStatus.textContent = "";
    const id = ticketId();
    return id ? showTicket(id) : showQueue();
  };

  // What became of a reply or status change, unless the member has opened another ticket since.
  const tell = (id, kind, text) => { if (shown === id && !refused) say(ticketStatus, kind, text); };

  statusForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = shown;
    const r = await call(`/api/support/tickets/${id}`, { method: "PATCH", body: JSON.stringify({ status: statusForm.elements.status.value }) });
    if (refused) return;
    if (!r.ok) return tell(id, "error", "Couldn't change the status. Try again.");
    if (ticketId() === id) await showTicket(id);
    tell(id, "ok", `Status: ${STATUS[r.status]}.`);
  });

  replyForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = shown;
    const box = replyForm.elements.message;
    const message = box.value;
    if (!message.trim()) return say(ticketStatus, "error", "Write a reply first.");
    const button = replyForm.querySelector("button");
    button.disabled = true;
    const r = await call(`/api/support/tickets/${id}/messages`, { method: "POST", body: JSON.stringify({ message }) });
    button.disabled = false;
    if (refused) return;
    if (!r.ok) return tell(id, "error", r.error === "message_too_long" ? "That reply is too long." : "Couldn't send the reply. Try again.");
    // Only what was sent is cleared: the member may have typed more, or opened another ticket, meanwhile.
    if (shown === id && box.value === message) box.value = "";
    if (drafts.get(id) === message) drafts.delete(id);
    if (ticketId() === id) await showTicket(id);
    tell(id, "ok", "Sent, and emailed to the person.");
  });

  $("ticket-back").addEventListener("click", (e) => { e.preventDefault(); history.pushState(null, "", location.pathname); route(); });
  view.addEventListener("change", route);
  more.addEventListener("click", showMore);
  addEventListener("hashchange", route);

  addEventListener("load", async () => {
    if (!window.Clerk) return refuse("unavailable");
    try {
      clerk = window.Clerk;
      await clerk.load();
    } catch {
      return refuse("unavailable");
    }
    if (!clerk.session) return refuse("sign_in_required");
    route();
  });
})();
