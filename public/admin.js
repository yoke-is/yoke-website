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
  const ticketBox = $("ticket");
  const thread = $("ticket-thread");
  const statusForm = $("status-form");
  const replyForm = $("reply-form");
  const ticketStatus = $("ticket-status");
  let clerk = null;
  let refused = false;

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
    thread.replaceChildren();
    if (error === "sign_in_required") return signInNote();
    note.textContent = error === "not_a_member"
      ? "This page is for Yoke's customer success group, and your account isn't in it."
      : "The support queue isn't available right now. Try again in a minute.";
  };

  async function call(path, init = {}) {
    const token = clerk?.session ? await clerk.session.getToken().catch(() => null) : null;
    if (!token) return { ok: false, status: 401, error: "sign_in_required" };
    let r;
    try {
      r = await fetch(path, { ...init, headers: { ...init.headers, authorization: `Bearer ${token}`, ...(init.body && { "content-type": "application/json" }) } });
    } catch {
      return { ok: false, status: 0, error: "network" };
    }
    const body = await r.json().catch(() => ({}));
    if (r.status === 401 || r.status === 403 || (r.status === 503 && body.error === "unavailable")) refuse(body.error || "unavailable");
    return { status: r.status, ...body };
  }

  const ticketId = () => (/^#t(\d+)$/.exec(location.hash) || [])[1] || null;

  async function showQueue() {
    const r = await call(`/api/support/queue?status=${encodeURIComponent(view.value)}`);
    if (!r.ok) {
      if (!refused) note.textContent = "Couldn't load the queue. Try again.";
      return;
    }
    const waiting = r.tickets.filter((t) => t.status === "awaiting_support").length;
    note.textContent = `${r.tickets.length}${r.more ? "+" : ""} ticket${r.tickets.length === 1 ? "" : "s"}` +
      (view.value === "open" ? `, ${waiting} needing a reply` : "");
    list.replaceChildren(...r.tickets.map((t) => {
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
    }));
    ticketBox.hidden = true;
    queueBox.hidden = false;
  }

  async function showTicket(id) {
    const r = await call(`/api/support/tickets/${id}`);
    if (!r.ok) {
      if (!refused) note.textContent = r.error === "not_found" ? `There's no ticket #${id}.` : "Couldn't load that ticket. Try again.";
      return;
    }
    const t = r.ticket;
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

  statusForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = ticketId();
    const r = await call(`/api/support/tickets/${id}`, { method: "PATCH", body: JSON.stringify({ status: statusForm.elements.status.value }) });
    if (refused) return;
    if (!r.ok) return say(ticketStatus, "error", "Couldn't change the status. Try again.");
    await showTicket(id);
    say(ticketStatus, "ok", `Status: ${STATUS[r.status]}.`);
  });

  replyForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = ticketId();
    const box = replyForm.elements.message;
    if (!box.value.trim()) return say(ticketStatus, "error", "Write a reply first.");
    const button = replyForm.querySelector("button");
    button.disabled = true;
    const r = await call(`/api/support/tickets/${id}/messages`, { method: "POST", body: JSON.stringify({ message: box.value }) });
    button.disabled = false;
    if (refused) return;
    if (!r.ok) return say(ticketStatus, "error", r.error === "message_too_long" ? "That reply is too long." : "Couldn't send the reply. Try again.");
    box.value = "";
    await showTicket(id);
    say(ticketStatus, "ok", "Sent, and emailed to the person.");
  });

  $("ticket-back").addEventListener("click", (e) => { e.preventDefault(); history.pushState(null, "", location.pathname); route(); });
  view.addEventListener("change", route);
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
