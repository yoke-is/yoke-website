// Subscribe to new blog posts without leaving the page. Without this script the form posts and the
// server answers with a page. Sends nothing anywhere but /api/blog/subscribe.
(() => {
  const form = document.querySelector(".blog-subscribe");
  if (!form) return;
  const input = form.querySelector("input[type=email]");
  const button = form.querySelector("button");
  const status = form.querySelector(".blog-subscribe-status");
  const MESSAGES = {
    400: "Not subscribed: that doesn’t look like a complete email address.",
    403: "Not subscribed: subscribe from the form on yoke.is.",
    413: "Not subscribed: that submission was too large.",
    429: "Not subscribed: too many attempts. Wait a minute and try again.",
  };
  const show = (kind, text) => {
    status.textContent = text;
    status.className = `blog-subscribe-status is-${kind}`;
  };
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!input.checkValidity()) { input.reportValidity(); return; }
    button.disabled = true;
    try {
      const res = await fetch("/api/blog/subscribe", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: input.value }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok) {
        show("ok", body.message || "Check your inbox for a link to confirm.");
        button.textContent = "Check your inbox";
        input.disabled = true;
        return;
      }
      show("error", MESSAGES[res.status] || "Not subscribed: email updates aren’t available right now. Please try again later.");
    } catch {
      show("error", "Not subscribed: no reply came through. Check your connection and try again.");
    }
    button.disabled = false;
  });
})();
