// The invite landing page, yoke.is/join/*. The invite secret, and the room key (or, in a
// single-use invite, a one-time token in its place), ride in the URL fragment, which browsers
// never send to a server. The page reads it once, clears it from the address bar and history,
// and hands it to the app. It loads no analytics or other outside script, and its CSP forbids
// any network request.
//
// The site serves it, not the relay, so reading the links opened here takes a change to this
// Worker, which is deployed apart from the relay. The relay keeps its own copy of this page
// (yoke-is/yoke relay/src/join.ts) for links on other relays' addresses; keep the two alike.

const DOWNLOAD_URL = "https://github.com/yoke-is/yoke/releases/latest/download/Yoke.dmg";

/** Read either invite path, as the app does (yoke-is/yoke src/invitePath.ts). Its project and
 * role are display hints. */
export function parseInvitePath(path) {
  const match = /^\/join\/(?:([a-zA-Z0-9%-]{1,480})\/(owner|lead|editor|collaborator|viewer)\/)?([0-9a-fA-F]{32})\/?$/.exec(path);
  if (!match || match[0] !== path) return;
  const [, slug, role, room] = match;
  if (!slug) return { room };
  try {
    const decoded = decodeURIComponent(slug);
    if (!/[^\p{Alphabetic}\p{Number}-]/u.test(decoded)) {
      return { room, project: decoded.replace(/-+/g, " ").trim(), role: role === "editor" ? "collaborator" : role };
    }
  } catch {
    // Invalid UTF-8 in the project slug makes the path invalid.
  }
}

/** Runs in the browser; it is embedded in the page with Function.prototype.toString. */
export function joinPage(w, webRelay = "", webApp = "", parsePath = parseInvitePath) {
  var frag = w.location.hash.replace(/^#/, "");
  var path = w.location.pathname;
  if (w.location.hash) w.history.replaceState(null, "", path);
  var invite = parsePath(path);
  var room = invite?.room.toLowerCase();
  var ok = !!room && /(^|&)[kw]=[^&]+/.test(frag) && /(^|&)i=[^&]+/.test(frag);
  var d = w.document;
  var download = d.getElementById("download");
  if (!ok) {
    d.getElementById("missing").hidden = false;
    download.hidden = false;
    return;
  }
  // The app reaches the room on the relay the link names, else on the one serving this page.
  if (!/(^|&)relay=[^&]+/.test(frag)) frag += "&relay=" + w.location.origin;
  var mac = d.getElementById("mac");
  var relay = ((frag.match(/(?:^|&)relay=([^&]+)/) || [])[1] || "").replace(/\/$/, "").toLowerCase();
  // The deployed web app must be ready on the relay named in the invitation. It opens both
  // kinds of invite: one with the room key, and a single-use one, whose token it uses to ask
  // the host's app for the key.
  // The page may list several relays, space-separated, each with its browser app in the same
  // place in webApp: an invite opens in the browser app of the relay it names.
  var at = webRelay ? webRelay.split(" ").indexOf(relay) : -1;
  var app = (at >= 0 && webApp.split(" ")[at]) || "";
  var open = d.getElementById("open");
  // A single-use invite works once. Opened in the browser on a Mac, it would be spent there
  // instead of in Yoke for Mac, so on a Mac that stays the main button, with the download under
  // it for someone who doesn't have it yet. iPadOS Safari reports a Mac too, but a Mac has no
  // touch points.
  var nav = w.navigator;
  var onMac = !!nav && /Macintosh/.test(nav.userAgent || "") && !((nav.maxTouchPoints || 0) > 0);
  var macFirst = !app || (onMac && !/(^|&)k=[^&]+/.test(frag));
  open.hidden = !app;
  download.hidden = !macFirst;
  if (macFirst) mac.className = "button";
  if (app && macFirst) {
    open.className = "mac";
    // The smaller link goes to the right of the main button.
    mac.after(open);
  }
  var status = d.getElementById("mac-status");
  var launchCheck = 0;
  function setFallback(show) {
    // The Mac app may have opened and taken a single-use invite: then the browser can't use it.
    var help = !macFirst ? "Yoke for Mac didn’t open? Join in your browser."
      : app ? "If Yoke for Mac didn’t open, download it and open this invite again, or join in your browser."
      : "Yoke for Mac didn’t open? Download it, then open this invite again.";
    status.textContent = show ? help : "";
    if (macFirst) {
      mac.className = show ? "mac" : "button";
      download.className = show ? "button" : "mac";
    }
  }
  function offerFallback() {
    if (d.hidden) return;
    // The browser's launch prompt can take focus. Offer help when the page is active again.
    if (!d.hasFocus()) w.addEventListener("focus", offerFallback, { once: true });
    else setFallback(true);
  }
  function cancelLaunchCheck() {
    w.clearTimeout(launchCheck);
    w.removeEventListener("focus", offerFallback);
  }
  mac.addEventListener("click", function () {
    cancelLaunchCheck();
    setFallback(false);
    launchCheck = w.setTimeout(offerFallback, 2000);
  });
  d.addEventListener("visibilitychange", function () { if (d.hidden) cancelLaunchCheck(); });
  w.addEventListener("pagehide", cancelLaunchCheck);
  // The project's name, as the host's app put it in the link. It is shown as
  // text only, so a hand-made link can't add markup. The invisible and bidi
  // characters the app drops from display names are dropped here too, so a name
  // can't show blank or reordered; joiners and variation selectors stay, for
  // emoji and the scripts that need them.
  var name = invite?.project || "";
  var raw = (frag.match(/(?:^|&)n=([^&]*)/) || [])[1];
  try {
    if (raw) name = decodeURIComponent(raw);
  } catch {
    // Fall back to the project's name in the path.
  }
  name = name
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, " ")
    .replace(/[\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180e\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f\u2800\u3164\ufeff\uffa0\ufff0-\ufff8\u{1bca0}-\u{1bca3}\u{1d173}-\u{1d17a}\u{e0000}-\u{e00ff}\u{e01f0}-\u{e0fff}]/gu, "")
    .replace(/\s+/g, " ");
  // Whole characters as people see them (an emoji sequence is one), so the cap
  // never splits one; leading ones with nothing visible (a lone joiner) go.
  var parts =
    typeof Intl !== "undefined" && Intl.Segmenter
      ? Array.from(new Intl.Segmenter().segment(name.trim()), function (s) {
          return s.segment;
        })
      : Array.from(name.trim());
  var visible = /[^\s\u180b-\u180d\u180f\u200c\u200d\ufe00-\ufe0f\u{e0100}-\u{e01ef}]/u;
  while (parts.length && !visible.test(parts[0])) parts.shift();
  name = parts.slice(0, 40).join("").trim();
  var mark = d.getElementById("mark");
  mark.textContent = name ? parts[0].toUpperCase() : "";
  mark.hidden = !name;
  d.getElementById("name").textContent = name || "a Yoke project";
  // This hint describes the invitation; the relay still enforces the stored role.
  var legacyRole = (frag.match(/(?:^|&)r=([^&]*)/) || [])[1];
  var role = legacyRole || invite?.role;
  var action = role === "viewer" ? "view" : role === "owner" || role === "lead" || role === "collaborator" ? "collaborate on" : "join";
  d.getElementById("invitation").textContent = "You're invited to " + action;
  // The apps accept the original path and read display hints from its fragment.
  if (legacyRole === undefined && role) frag += "&r=" + role;
  if (raw === undefined && name) frag += "&n=" + encodeURIComponent(name);
  mac.href = "yoke://join/" + room + "#" + frag;
  if (app) open.href = app + "/join/" + room + "#" + frag;
  d.getElementById("invite").hidden = false;
}

export const JOIN_SCRIPT = `(${joinPage.toString()})(window, document.documentElement.dataset.webJoinRelay, document.documentElement.dataset.webJoinApp, ${parseInvitePath.toString()});`;

const render = (relay = "", app = "") => `<!DOCTYPE html>
<html lang="en" data-web-join-relay="${relay}" data-web-join-app="${app}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Join a Yoke project</title>
<style>
  body { font: 16px/1.5 -apple-system, BlinkMacSystemFont, "Helvetica Neue", sans-serif; margin: 0; background: #faf9f6; color: #1d1d1b; }
  main { max-width: 34rem; margin: 12vh auto; padding: 0 1.5rem; }
  h1 { font-size: 1.6rem; margin: 0 0 .5rem; }
  a.button { display: inline-block; padding: .65rem 1.1rem; border-radius: .5rem; background: #1d1d1b; color: #fff; text-decoration: none; margin: .5rem .5rem .5rem 0; }
  a.mac { display: flex; align-items: center; min-height: 44px; font-size: .875rem; margin-top: .25rem; color: #56564f; }
  .ways { display: flex; flex-wrap: wrap; align-items: center; column-gap: 1rem; }
  .ways a.button { margin-right: 0; }
  .ways a.mac { margin-top: 0; }
  a.button[hidden], a.mac[hidden] { display: none; }
  #mac-status { margin: .75rem 0 0; }
  #mac-status:empty { margin: 0; }
  .lede { font-size: 1.1rem; margin: 0 0 .6rem; color: #6b6b66; }
  .project { display: flex; align-items: center; gap: .75rem; font-size: 1.8rem; font-weight: 600; margin: 0 0 1.5rem; overflow-wrap: anywhere; }
  .mark { flex: none; display: grid; place-items: center; width: 2.6rem; height: 2.6rem; border-radius: .6rem; background: #1d1d1b; color: #faf9f6; font-size: 1.3rem; }
  .mark[hidden] { display: none; }
</style>
</head>
<body>
<main>
  <section id="invite" hidden>
    <p class="lede" id="invitation">You're invited to join</p>
    <h1 class="project"><span class="mark" id="mark" aria-hidden="true" hidden></span><span id="name"></span></h1>
    <div class="ways">
      <a class="button" id="open" href="#">Open in browser</a>
      <a class="mac" id="mac" href="#">Open in Yoke for Mac</a>
    </div>
    <p id="mac-status" role="status"></p>
  </section>
  <section id="missing" hidden>
    <h1>This invite link is incomplete</h1>
    <p>Open the full link from your invitation again. If you reloaded this page, that's why: the page forgets the secret part of the link as soon as it reads it.</p>
  </section>
  <a class="mac" id="download" href="${DOWNLOAD_URL}" hidden>Download Yoke for Mac</a>
</main>
<script>${JOIN_SCRIPT}</script>
</body>
</html>
`;

export const JOIN_HTML = render();
const browserApps = new Map([
  ["https://yoke.is", "https://app.yoke.is"],
  ["https://relay-staging.yoke.is", "https://app-staging.yoke.is"],
]);
const browserPages = new Map();
/** The page offering the browser app for invitations on each of `relays` that is one of Yoke's own. */
function browserPage(relays) {
  const known = [...new Set(relays)].filter((relay) => browserApps.has(relay));
  const key = known.join(" ");
  if (!known.length) return JOIN_HTML;
  if (!browserPages.has(key)) browserPages.set(key, render(key, known.map((relay) => browserApps.get(relay)).join(" ")));
  return browserPages.get(key);
}

let csp;
async function policy() {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JOIN_SCRIPT));
  const hash = btoa(String.fromCharCode(...new Uint8Array(digest)));
  return [
    "default-src 'none'",
    `script-src 'sha256-${hash}'`,
    "style-src 'unsafe-inline'",
    "connect-src 'none'",
    "img-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join("; ");
}

/** The page for a GET of an invite path; anything else under /join/ is a 404. The browser app
 * is offered for invitations on WEB_JOIN_RELAY's room server, when that is one of Yoke's own, and
 * on yoke.is WEB_STAGING_INVITES also offers the staging app for invitations to staging rooms. */
export async function handleJoin(request, env, url) {
  if (request.method !== "GET" || !/^[0-9a-f]{32}$/.test(parseInvitePath(url.pathname)?.room ?? "")) {
    return new Response("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  }
  const staging = url.origin === "https://yoke.is" && env.WEB_STAGING_INVITES === "true";
  const relays = [env.WEB_JOIN_RELAY, staging ? "https://relay-staging.yoke.is" : ""];
  csp ??= policy();
  return new Response(browserPage(relays), {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "content-security-policy": await csp,
      "referrer-policy": "no-referrer",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
