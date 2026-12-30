// /support (new ticket) and /support/t/#<token> (the private thread). The token lives in the URL
// fragment, which browsers never send to a server, and goes to the API in the x-ticket-token header.
(() => {
  const STATUS = { awaiting_support: "Waiting on us", awaiting_user: "We replied", resolved: "Resolved" };
  const ERRORS = {
    invalid_email: "That doesn't look like a complete email address.",
    subject_and_message_required: "Add a subject and tell us what happened.",
    message_too_long: "That message is too long (8,000 characters at most).",
    rate_limited: "Too many requests from here just now. Wait a minute and try again.",
    tickets_full: "We can't take messages here right now. Email hello@yoke.is instead.",
    ticket_full: "This ticket can't take more replies. Email hello@yoke.is instead.",
    not_found: "This ticket link doesn't work. Check that you copied the whole link. If it was replaced, use the new one.",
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
  const copyRow = document.getElementById("ticket-link");
  const copyStatus = document.getElementById("copy-status");
  const headers = { "x-ticket-token": token };

  // The link as support gives it out, without anything else this page's address may carry.
  document.getElementById("copy-ticket-link").addEventListener("click", async () => {
    const link = `${location.origin}/support/t/#${token}`;
    copyStatus.textContent = "";
    try {
      await navigator.clipboard.writeText(link);
      copyStatus.textContent = "Link copied";
      setTimeout(() => { if (copyStatus.textContent === "Link copied") copyStatus.textContent = ""; }, 3000);
    } catch {
      copyStatus.textContent = `Copy this link: ${link}`;
    }
  });

  // Read once: it never changes, and it is far bigger than the thread this page reads again and again.
  const picture = document.getElementById("ticket-picture");
  let reading = false;
  const showPicture = async () => {
    if (reading || !picture.hidden) return;
    reading = true;
    const r = await call("/api/tickets/picture", { headers });
    reading = false;
    if (!r.ok) return;
    picture.src = r.picture;
    picture.hidden = false;
  };

  const render = (t) => {
    document.getElementById("ticket-title").textContent = t.subject;
    meta.textContent = `${t.type === "bug" ? "Bug" : "Ticket"} #${t.id} · ${STATUS[t.status] || t.status} · opened ${new Date(t.created_at).toLocaleString()}`;
    const older = document.getElementById("ticket-older");
    older.hidden = !t.older;
    older.textContent = `Only the newest ${t.messages.length} messages are shown.`;
    list.replaceChildren(...t.messages.map((m) => {
      const li = document.createElement("li");
      li.className = m.role === "admin" ? "is-admin" : "";
      const who = document.createElement("span");
      who.className = "who";
      who.textContent = `${m.role === "admin" ? "Yoke" : "You"} · ${new Date(m.created_at).toLocaleString()}`;
      li.append(who, m.body);
      return li;
    }));
    copyRow.hidden = replyForm.hidden = false;
    if (t.picture) showPicture();
  };
  // What to say about a refusal. A link that stopped working isn't offered to copy.
  const refused = (error) => {
    if (error === "not_found") copyRow.hidden = true;
    return failText(error);
  };
  const load = async () => {
    const r = await call("/api/tickets/thread", { headers });
    if (r.ok) render(r.ticket);
    else meta.textContent = refused(r.error);
  };

  replyForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const box = replyForm.elements.message;
    if (!box.value.trim()) return say(replyStatus, "error", "Write a reply first.");
    const button = replyForm.querySelector("button");
    button.disabled = true;
    const r = await call("/api/tickets/thread", { method: "POST", headers, body: JSON.stringify({ message: box.value }) });
    button.disabled = false;
    if (!r.ok) return say(replyStatus, "error", refused(r.error));
    box.value = "";
    say(replyStatus, "ok", "Sent. We'll reply here and by email.");
    load();
  });
  load();
  // Another link in the same tab, such as the new one after a replacement, changes only the hash.
  addEventListener("hashchange", () => location.reload());
  setInterval(() => { if (!document.hidden) load(); }, 30000);
})();
