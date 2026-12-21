// Waitlist form. Three honest outcomes:
//  - "on the list" ONLY when the server confirms it: HTTP 2xx AND a JSON body with { "ok": true };
//  - "not saved" only when the server answered and declined (non-2xx, or 2xx without ok:true);
//  - "couldn't confirm" when no complete answer arrived (timeout, network failure, or a 2xx whose
//    body was cut off), because the sign-up may still have landed.
(() => {
  // Once a build exists, set data-download-url on #download in index.html: every "Get Yoke for Mac"
  // control then links straight to the build and the email form is hidden.
  const downloadUrl = document.getElementById("download")?.dataset.downloadUrl;
  if (downloadUrl) {
    document.querySelectorAll("[data-download-link]").forEach((a) => { a.href = downloadUrl; });
    const form = document.getElementById("waitlist-form");
    const link = document.createElement("a");
    link.className = "button";
    link.href = downloadUrl;
    link.textContent = "Get Yoke for Mac";
    form?.replaceWith(link);
    return;
  }

  const form = document.getElementById("waitlist-form");
  if (!form) return;
  const input = form.elements.email;
  const button = form.querySelector("button");
  const status = document.getElementById("waitlist-status");
  const label = button.textContent;

  const show = (kind, text) => {
    status.className = "status " + (kind === "ok" ? "is-ok" : kind === "error" ? "is-error" : "");
    status.textContent = text;
  };

  input.addEventListener("input", () => input.removeAttribute("aria-invalid"));

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const email = input.value.trim();
    if (!email || !input.checkValidity()) {
      input.setAttribute("aria-invalid", "true");
      show("error", "Enter a complete email address, like name@example.com.");
      input.focus();
      return;
    }

    button.disabled = true;
    button.textContent = "Joining…";
    show("", "Sending…");

    // AbortController + setTimeout rather than AbortSignal.timeout(), which Safari before 16 lacks.
    // One 10s budget covers both the response and reading its body.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    const unconfirmed = () => {
      show("error", "We couldn’t confirm your sign-up because no complete reply came through. Check your connection and try again.");
      done();
    };
    let res;
    let body = null;
    try {
      res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ email }),
        signal: controller.signal,
      });
      try { body = await res.json(); } catch (err) {
        // A 2xx whose body was cut off (abort, reset) may have saved: unconfirmed. A body that
        // arrived but isn't JSON (SyntaxError), or any non-2xx, falls through to the status checks.
        if (res.ok && !(err instanceof SyntaxError)) return unconfirmed();
      }
    } catch {
      return unconfirmed();   // no response at all: timed out or never reached / never answered
    } finally {
      clearTimeout(timer);
    }

    if (res.ok && body && body.ok === true) {
      // No email or other personal data in the event.
      window.posthog?.capture?.("waitlist_signup", { confirmation: body.confirmation === true });
      // The server sets confirmation only when it is emailing this address (new sign-up, sending on).
      show("ok", body.confirmation === true
        ? "You’re on the list. Check your inbox for a confirmation."
        : "You’re on the list. We’ll send the download link the moment the first build is ready.");
      form.reset();
    } else if (res.status === 400 || res.status === 422) {
      input.setAttribute("aria-invalid", "true");
      show("error", "Not saved: the server didn’t accept that address. Check it and try again.");
    } else if (res.status === 429) {
      show("error", "Not saved: too many attempts. Wait a minute and try again.");
    } else {
      show("error", "Not saved: the waitlist isn’t taking sign-ups right now. Please try again later, or follow progress on GitHub.");
    }
    done();
  });

  function done() {
    button.disabled = false;
    button.textContent = label;
  }
})();
