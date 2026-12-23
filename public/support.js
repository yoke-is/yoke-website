// /support (new ticket) and /support/t/#<token> (the private thread). The token lives in the URL
// fragment, which browsers never send to a server, and goes to the API in the x-ticket-token header.
(() => {
  const STATUS = { awaiting_support: "Waiting on us", awaiting_user: "We replied", resolved: "Resolved" };
  const ERRORS = {
    invalid_email: "That doesn't look like a complete email address.",
    subject_and_message_required: "Add a subject and tell us what happened.",
    message_too_long: "That message is too long (8,000 characters at most).",
    rate_limited: "Too many tickets from here just now. Wait a minute and try again.",
    not_found: "This ticket link doesn't work. Check that you copied the whole link. If it was replaced, use the one in our newest email.",
    too_many_links: "Too many links were replaced today, so this one still works. Try again tomorrow, or email hello@yoke.is.",
    mail_failed: "We couldn't email you a new link, so this one still works. Try again in a few minutes.",
  };
  const say = (el, kind, text) => {
    el.className = "status " + (kind === "ok" ? "is-ok" : kind === "error" ? "is-error" : "");
    el.textContent = text;
  };
  const call = async (path, opts = {}) => {
    let res, body;
    try {
      res = await fetch(path, { ...opts, headers: { "content-type": "application/json", ...opts.headers } });
      body = await res.json();
    } catch {
      return { ok: false, error: "network" };
    }
    return res.ok && body?.ok ? body : { ok: false, error: body?.error || "unavailable" };
  };
  const failText = (error) => ERRORS[error] || (error === "network"
    ? "We couldn't reach yoke.is. Check your connection and try again."
    : "That didn't go through. Please try again in a few minutes.");

  const ticketForm = document.getElementById("ticket-form");
  if (ticketForm) {
    const status = document.getElementById("ticket-status");
    ticketForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = ticketForm.elements;
      const button = ticketForm.querySelector("button");
      button.disabled = true;
      say(status, "", "Sending…");
      const r = await call("/api/tickets", { method: "POST", body: JSON.stringify({
        email: f.email.value, subject: f.subject.value, message: f.message.value, website: f.website.value, source: "web" }) });
      button.disabled = false;
      if (!r.ok) return say(status, "error", failText(r.error));
      if (!r.url) return say(status, "ok", "Thanks, we've got it.");
      location.assign(r.url.replace("https://yoke.is", ""));
    });
  }

  const list = document.getElementById("ticket-thread");
  if (!list) return;
  const token = location.hash.slice(1);
  const meta = document.getElementById("ticket-meta");
  const replyForm = document.getElementById("reply-form");
  const replyStatus = document.getElementById("reply-status");
  const headers = { "x-ticket-token": token };
  const replaceBox = document.getElementById("replace-link");
  const replaceStatus = document.getElementById("replace-status");
  let replacing = false; // also once it's replaced: this page's link is dead then, so nothing reads with it

  const render = (t) => {
    document.getElementById("ticket-title").textContent = t.subject;
    meta.textContent = `Ticket #${t.id} · ${STATUS[t.status] || t.status} · opened ${new Date(t.created_at).toLocaleString()}`;
    list.replaceChildren(...t.messages.map((m) => {
      const li = document.createElement("li");
      li.className = m.role === "admin" ? "is-admin" : "";
      const who = document.createElement("span");
      who.className = "who";
      who.textContent = `${m.role === "admin" ? "Yoke" : "You"} · ${new Date(m.created_at).toLocaleString()}`;
      li.append(who, m.body);
      return li;
    }));
    replyForm.hidden = replaceBox.hidden = false;
  };
  const load = async () => {
    if (replacing) return;
    const r = await call("/api/tickets/thread", { headers });
    if (replacing) return;
    if (r.ok) render(r.ticket);
    else meta.textContent = failText(r.error);
  };

  replyForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const box = replyForm.elements.message;
    if (!box.value.trim()) return say(replyStatus, "error", "Write a reply first.");
    const button = replyForm.querySelector("button");
    button.disabled = true;
    const r = await call("/api/tickets/thread", { method: "POST", headers, body: JSON.stringify({ message: box.value }) });
    button.disabled = false;
    if (!r.ok) return say(replyStatus, "error", failText(r.error));
    box.value = "";
    say(replyStatus, "ok", "Sent. We'll reply here and by email.");
    load();
  });
  replaceBox.querySelector("button").addEventListener("click", async (e) => {
    const button = e.currentTarget;
    button.disabled = replacing = true;
    say(replaceStatus, "", "Replacing…");
    const r = await call("/api/tickets/link", { method: "POST", headers });
    button.disabled = false;
    if (!r.ok) {
      replacing = false;
      say(replaceStatus, "error", failText(r.error));
      return load();
    }
    replyForm.hidden = replaceBox.hidden = document.getElementById("link-note").hidden = true;
    meta.textContent = "This page's link no longer works.";
    say(replaceStatus, "ok", "Link replaced. We emailed the new one to the address on this ticket.");
    replaceStatus.focus();
  });
  load();
  setInterval(() => { if (!document.hidden) load(); }, 30000);
})();
