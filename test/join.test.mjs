import { describe, test, beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker from "../src/worker.js";
import { JOIN_HTML, JOIN_SCRIPT, joinPage } from "../src/join.js";

const ROOM = "0123456789abcdef0123456789abcdef";
const PROD = { WEB_JOIN_RELAY: "https://yoke.is" };
const page = (url, env = PROD, init) => worker.fetch(new Request(url, init), env, {});

function fakeWindow(url, navigator) {
  const u = new URL(url);
  const els = {};
  for (const id of ["invite", "missing", "open", "mac", "download", "name", "mark", "invitation", "mac-status"])
    els[id] = Object.assign(new EventTarget(), { hidden: ["invite", "missing", "download", "mark"].includes(id), href: "#", className: { open: "button", mac: "mac", download: "mac" }[id] ?? "", textContent: "", after(node) { (this).moved = [...((this).moved ?? []), node]; } });
  const replaced = [];
  const document = Object.assign(new EventTarget(), {
    hidden: false,
    focused: true,
    hasFocus() { return this.focused; },
    getElementById: (id) => els[id] ?? null,
  });
  const w = Object.assign(new EventTarget(), {
    location: { hash: u.hash, pathname: u.pathname, origin: u.origin },
    history: { replaceState: (_, __, to) => replaced.push(to) },
    document,
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (id) => clearTimeout(id),
    ...(navigator ? { navigator } : {}),
  });
  return { w, els, replaced };
}

const attrs = (html) => html.match(/data-web-join-relay="([^"]*)" data-web-join-app="([^"]*)"/).slice(1);

describe("serving the join page", () => {
  test("wrangler.toml sends /join/* to the Worker first and offers the browser app on yoke.is", () => {
    const config = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
    assert.match(config, /run_worker_first = \[[^\]]*"\/join\/\*"/);
    assert.match(config, /^WEB_JOIN_RELAY = "https:\/\/yoke\.is"/m);
    // Invites to rooms still on the staging relay open in the staging browser app.
    assert.match(config, /^WEB_STAGING_INVITES = "true"/m);
    // Bundled with names kept, joinPage's source calls __name, which the browser doesn't have.
    assert.match(config, /^keep_names = false$/m);
  });

  test("serves only a configured official browser destination", async () => {
    for (const [webRelay, relay, app] of [
      [undefined, "", ""],
      ['https://untrusted.example/"', "", ""],
      ["https://yoke.is", "https://yoke.is", "https://app.yoke.is"],
      ["https://relay-staging.yoke.is", "https://relay-staging.yoke.is", "https://app-staging.yoke.is"],
    ]) {
      const res = await page(`https://yoke.is/join/${ROOM}`, { WEB_JOIN_RELAY: webRelay });
      assert.deepEqual(attrs(await res.text()), [relay, app], String(webRelay));
    }
  });

  test("offers the existing staging shell for yoke.is invites when opted in", async () => {
    const staging = "https://relay-staging.yoke.is";
    const app = "https://app-staging.yoke.is";
    const url = `https://yoke.is/join/${ROOM}`;
    const res = await page(url, { WEB_STAGING_INVITES: "true" });
    const [webRelay, webApp] = attrs(await res.text());
    assert.deepEqual([webRelay, webApp], [staging, app]);
    assert.match(res.headers.get("content-security-policy"), /connect-src 'none'/);

    const fragment = `k=KEY&i=INV&relay=${staging}&r=viewer`;
    const released = fakeWindow(`${url}#${fragment}`);
    joinPage(released.w, webRelay, webApp);
    assert.equal(released.els.open.hidden, false);
    assert.equal(released.els.open.href, `${app}/join/${ROOM}#${fragment}`);
    assert.equal(released.els.mac.href, `yoke://join/${ROOM}#${fragment}`);
    assert.deepEqual(released.replaced, [`/join/${ROOM}`]);
    const single = fakeWindow(`${url}#w=TOKEN&i=INV&relay=${staging}`);
    joinPage(single.w, webRelay, webApp);
    assert.equal(single.els.open.hidden, false);
    assert.equal(single.els.open.href, `${app}/join/${ROOM}#w=TOKEN&i=INV&relay=${staging}`);
    for (const other of ["k=KEY&i=INV", `k=KEY&i=INV&relay=${staging}.example`, `w=TOKEN&i=INV&relay=${staging}.example`]) {
      const o = fakeWindow(`${url}#${other}`);
      joinPage(o.w, webRelay, webApp);
      assert.equal(o.els.open.hidden, true, other);
    }
  });

  test("keeps the staged invite option scoped to yoke.is and respects the configured browser relay", async () => {
    const opted = { WEB_STAGING_INVITES: "true" };
    assert.deepEqual(attrs(await (await page(`https://preview.yoke.is/join/${ROOM}`, opted)).text()), ["", ""]);
    assert.deepEqual(attrs(await (await page(`https://yoke.is/join/${ROOM}`, {})).text()), ["", ""]);
    // Rooms on yoke.is open in app.yoke.is, and with the switch on, rooms on the staging relay open
    // in the staging app: each invite in the browser app of the relay it names.
    const both = await page(`https://yoke.is/join/${ROOM}`, { ...opted, WEB_JOIN_RELAY: "https://yoke.is" });
    const [relays, apps] = attrs(await both.text());
    assert.deepEqual([relays, apps], ["https://yoke.is https://relay-staging.yoke.is", "https://app.yoke.is https://app-staging.yoke.is"]);
    const staging = "https://relay-staging.yoke.is";
    const room = (fragment) => {
      const f = fakeWindow(`https://yoke.is/join/yoke/owner/${ROOM}#${fragment}`);
      joinPage(f.w, relays, apps);
      return f.els.open;
    };
    assert.equal(room(`k=KEY&i=INV&relay=${staging}`).href, `https://app-staging.yoke.is/join/${ROOM}#k=KEY&i=INV&relay=${staging}&r=owner&n=yoke`);
    assert.equal(room(`k=KEY&i=INV&relay=${staging}`).hidden, false);
    assert.equal(room("k=KEY&i=INV").href, `https://app.yoke.is/join/${ROOM}#k=KEY&i=INV&relay=https://yoke.is&r=owner&n=yoke`);
    for (const other of [`k=KEY&i=INV&relay=${staging}.example`, "k=KEY&i=INV&relay=https://app.yoke.is"])
      assert.equal(room(other).hidden, true, other);
    // Without the switch, only yoke.is rooms get the browser app.
    assert.deepEqual(attrs(await (await page(`https://yoke.is/join/${ROOM}`, { WEB_JOIN_RELAY: "https://yoke.is" })).text()), ["https://yoke.is", "https://app.yoke.is"]);
  });

  test("serves the page with no outside scripts, no analytics and no network access", async () => {
    const res = await page(`https://yoke.is/join/${ROOM}`);
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.doesNotMatch(html, /<script[^>]+src/i);
    assert.doesNotMatch(html, /posthog|\/ph\/|analytics|gtag/i);
    const csp = res.headers.get("content-security-policy");
    assert.match(csp, /default-src 'none'/);
    assert.match(csp, /connect-src 'none'/);
    assert.equal(res.headers.get("referrer-policy"), "no-referrer");
    assert.equal(res.headers.get("cache-control"), "no-store");

    // The CSP hash is the hash of the one inline script, so that script (and only it) runs.
    const inline = html.match(/<script>([\s\S]*?)<\/script>/)[1];
    assert.equal(inline, JOIN_SCRIPT);
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(inline));
    assert.ok(csp.includes(`'sha256-${btoa(String.fromCharCode(...new Uint8Array(digest)))}'`));
    assert.ok(inline.includes(joinPage.toString()));
    assert.deepEqual(attrs(html), ["https://yoke.is", "https://app.yoke.is"]);
  });

  test("the inline script runs on its own, as the browser runs it", () => {
    const { w, els } = fakeWindow(`https://yoke.is/join/caf%C3%A9-tools/viewer/${ROOM}#k=KEY&i=INV`);
    const html = { dataset: { webJoinRelay: "https://yoke.is", webJoinApp: "https://app.yoke.is" } };
    new Function("window", "document", JOIN_SCRIPT)(w, { documentElement: html });
    assert.equal(els.open.href, `https://app.yoke.is/join/${ROOM}#k=KEY&i=INV&relay=https://yoke.is&r=viewer&n=caf%C3%A9%20tools`);
    assert.equal(els.name.textContent, "café tools");
  });

  test("404s anything that isn't a room id, and anything but a GET", async () => {
    for (const path of [
      "nope", "", ROOM.toUpperCase(), `${ROOM}//`,
      `arcanist/admin/${ROOM}`, "arcanist/viewer/nope",
      `arcanist%2Fother/viewer/${ROOM}`, `arcanist%2Eother/viewer/${ROOM}`, `broken%FF/viewer/${ROOM}`,
      `${"a".repeat(481)}/viewer/${ROOM}`,
    ]) assert.equal((await page(`https://yoke.is/join/${path}`)).status, 404, path);
    for (const method of ["POST", "HEAD", "PUT"])
      assert.equal((await page(`https://yoke.is/join/${ROOM}`, PROD, { method })).status, 404, method);
  });

  test("never hands /join/ to the static assets", async () => {
    let asked = false;
    const env = { ...PROD, ASSETS: { fetch: async () => { asked = true; return new Response("asset"); } } };
    assert.equal((await page(`https://yoke.is/join/nope`, env)).status, 404);
    assert.equal((await page(`https://yoke.is/join/${ROOM}`, env)).status, 200);
    assert.equal(asked, false);
  });

  test("serves readable paths and gives both apps the compatible link", async () => {
    const relay = "https://relay-staging.yoke.is";
    const app = "https://app-staging.yoke.is";
    const path = `/join/%43af%C3%A9-Tools/viewer/${ROOM}`;
    assert.equal((await page(`https://yoke.is${path}`)).status, 200);
    const frag = "k=KEY&i=INV&r=owner&n=Actual%20project";
    const { w, els, replaced } = fakeWindow(`${relay}${path}#${frag}`);
    joinPage(w, relay, app);
    assert.deepEqual(replaced, [path]);
    assert.equal(els.mac.href, `yoke://join/${ROOM}#${frag}&relay=${relay}`);
    assert.equal(els.open.href, `${app}/join/${ROOM}#${frag}&relay=${relay}`);
    assert.equal(els.name.textContent, "Actual project");
    assert.equal(els.invitation.textContent, "You're invited to collaborate on");
  });

  test("serves a Team lead's readable path and hands its role on", async () => {
    const path = `/join/caf%C3%A9-tools/lead/${ROOM}`;
    assert.equal((await page(`https://yoke.is${path}`)).status, 200);
    const { w, els } = fakeWindow(`https://yoke.is${path}#k=KEY&i=INV`);
    joinPage(w, "https://yoke.is", "https://app.yoke.is");
    assert.equal(els.mac.href, `yoke://join/${ROOM}#k=KEY&i=INV&relay=https://yoke.is&r=lead&n=caf%C3%A9%20tools`);
    assert.equal(els.invitation.textContent, "You're invited to collaborate on");
  });

  for (const override of ["", "&relay=https://relay-staging.yoke.is"]) {
    test(`hands compact links to older apps (override: ${override || "none"})`, async () => {
      const origin = "https://yoke.is";
      const relay = override ? "https://relay-staging.yoke.is" : origin;
      const app = "https://app.yoke.is";
      const path = `/join/caf%C3%A9-tools/editor/${ROOM}`;
      assert.equal((await page(`${origin}${path}`)).status, 200);
      const { w, els, replaced } = fakeWindow(`${origin}${path}#k=KEY&i=INV${override}`);
      joinPage(w, relay, app);
      const handoff = `k=KEY&i=INV&relay=${relay}&r=collaborator&n=caf%C3%A9%20tools`;
      assert.deepEqual(replaced, [path]);
      assert.equal(els.mac.href, `yoke://join/${ROOM}#${handoff}`);
      assert.equal(els.open.href, `${app}/join/${ROOM}#${handoff}`);
      assert.equal(els.name.textContent, "café tools");
      assert.equal(els.invitation.textContent, "You're invited to collaborate on");
    });
  }
});

describe("join page", () => {
  test("keeps Mac as the primary action until the invitation relay's web app is ready", () => {
    const staging = "https://relay-staging.yoke.is";
    for (const webRelay of ["", "https://yoke.is"]) {
      const { w, els } = fakeWindow(`${staging}/join/${ROOM}#k=KEY&i=INV&r=viewer`);
      joinPage(w, webRelay, "https://app.yoke.is");
      assert.equal(els.open.hidden, true);
      assert.equal(els.mac.className, "button");
      assert.equal(els.mac.href, `yoke://join/${ROOM}#k=KEY&i=INV&r=viewer&relay=${staging}`);
      assert.equal(els.download.hidden, false);
    }
  });

  test("hands the unchanged role-bearing fragment to the browser on the matching relay", () => {
    for (const [relay, app] of [["https://yoke.is", "https://app.yoke.is"], ["https://relay-staging.yoke.is", "https://app-staging.yoke.is"]]) {
      const fragment = "k=KEY&i=INV&n=Arcanist&r=viewer&b=task";
      const { w, els, replaced } = fakeWindow(`${relay}/join/${ROOM}#${fragment}`);
      joinPage(w, relay, app);
      assert.equal(els.open.href, `${app}/join/${ROOM}#${fragment}&relay=${relay}`);
      assert.equal(els.mac.href, `yoke://join/${ROOM}#${fragment}&relay=${relay}`);
      assert.equal(els.download.hidden, true);
      assert.deepEqual(replaced, [`/join/${ROOM}`]);
    }
  });

  test("keeps Yoke for Mac the main button for a single-use invite opened on a Mac", () => {
    const mac = { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15", maxTouchPoints: 0 };
    const iphone = { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148", maxTouchPoints: 5 };
    // iPadOS Safari reports a Mac, but a Mac has no touch points.
    const ipad = { ...mac, maxTouchPoints: 5 };
    const page = (hash, nav) => {
      const f = fakeWindow(`https://yoke.is/join/${ROOM}#${hash}`, nav);
      joinPage(f.w, "https://yoke.is", "https://app.yoke.is");
      return f.els;
    };
    // The browser would spend a single-use invite that the Mac app on this computer could use.
    const onMac = page("i=INV&w=TOKEN", mac);
    assert.equal(onMac.mac.className, "button");
    assert.equal(onMac.open.className, "mac");
    assert.equal(onMac.open.hidden, false);
    assert.equal(onMac.download.hidden, false);
    // Yoke for Mac may not be installed yet: the download is offered under it.
    assert.equal(onMac.download.className, "mac");
    // The smaller browser link goes after the main button.
    assert.deepEqual(onMac.mac.moved, [onMac.open]);
    for (const nav of [iphone, ipad, undefined]) {
      const phone = page("i=INV&w=TOKEN", nav);
      assert.equal(phone.mac.className, "mac");
      assert.equal(phone.open.className, "button");
      assert.equal(phone.open.hidden, false);
      assert.equal(phone.download.hidden, true);
      assert.equal(phone.mac.moved, undefined);
    }
    // A reusable link isn't spent, so the browser stays first on a Mac too.
    const reusable = page("k=KEY&i=INV", mac);
    assert.equal(reusable.mac.className, "mac");
    assert.equal(reusable.open.className, "button");
    assert.equal(reusable.mac.moved, undefined);
  });

  test("reads the fragment once, clears it, and hands it to the app", () => {
    const { w, els, replaced } = fakeWindow(`https://yoke.is/join/${ROOM}#k=KEY&i=INV`);
    joinPage(w);
    assert.deepEqual(replaced, [`/join/${ROOM}`]);
    assert.equal(els.mac.href, `yoke://join/${ROOM}#k=KEY&i=INV&relay=https://yoke.is`);
    assert.equal(els.invite.hidden, false);
    assert.equal(els.missing.hidden, true);
    // A single-use invite carries a token in place of the room key, which the browser app asks
    // the host for, so on a phone, with no Mac app to open, it still has a way in.
    const single = fakeWindow(`https://yoke.is/join/${ROOM}#i=INV&w=TOKEN`);
    joinPage(single.w, "https://yoke.is", "https://app.yoke.is");
    assert.equal(single.els.open.hidden, false);
    assert.equal(single.els.open.href, `https://app.yoke.is/join/${ROOM}#i=INV&w=TOKEN&relay=https://yoke.is`);
    assert.notEqual(single.els.mac.className, "button");
    assert.equal(single.els.mac.href, `yoke://join/${ROOM}#i=INV&w=TOKEN&relay=https://yoke.is`);
    assert.equal(single.els.download.hidden, true);
    assert.equal(single.els.missing.hidden, true);
  });

  test("tells the app which relay the room is on: the link's own, else this page's", () => {
    const cases = [
      [`https://yoke.is/join/${ROOM}#k=KEY&i=INV&relay=https://relay-staging.yoke.is&n=S`, `k=KEY&i=INV&relay=https://relay-staging.yoke.is&n=S`],
      [`https://relay-staging.yoke.is/join/${ROOM}#k=KEY&i=INV`, `k=KEY&i=INV&relay=https://relay-staging.yoke.is`],
      // A role (`r=`) is not a relay: the page still adds its own, and keeps the link's.
      [`https://relay-staging.yoke.is/join/${ROOM}#k=KEY&i=INV&r=viewer`, `k=KEY&i=INV&r=viewer&relay=https://relay-staging.yoke.is`],
      [`https://yoke.is/join/${ROOM}#k=KEY&i=INV&r=owner&relay=https://relay-staging.yoke.is`, `k=KEY&i=INV&r=owner&relay=https://relay-staging.yoke.is`],
      [`https://relay-staging.yoke.is/join/${ROOM}#k=KEY&i=INV&relay=`, `k=KEY&i=INV&relay=&relay=https://relay-staging.yoke.is`],
    ];
    for (const [url, frag] of cases) {
      const { w, els } = fakeWindow(url);
      joinPage(w);
      assert.equal(els.mac.href, `yoke://join/${ROOM}#${frag}`, url);
    }
  });

  test("keeps an explicit staging relay unchanged while choosing its matching web app", () => {
    const fragment = "k=KEY&i=INV&r=viewer&relay=HTTPS://RELAY-STAGING.YOKE.IS/";
    const { w, els } = fakeWindow(`https://yoke.is/join/${ROOM}#${fragment}`);
    joinPage(w, "https://relay-staging.yoke.is", "https://app-staging.yoke.is");
    assert.equal(els.open.href, `https://app-staging.yoke.is/join/${ROOM}#${fragment}`);
  });

  test("keeps an unsupported relay on the existing Mac path", () => {
    for (const relay of ["https://custom.example", "https%3A%2F%2Frelay-staging.yoke.is", "https://relay-staging.yoke.is:443", "https://relay-staging.yoke.is/path"]) {
      const fragment = `k=KEY&i=INV&r=viewer&relay=${relay}`;
      const { w, els } = fakeWindow(`https://yoke.is/join/${ROOM}#${fragment}`);
      joinPage(w, "https://yoke.is", "https://app.yoke.is");
      assert.equal(els.open.hidden, true, relay);
      assert.equal(els.open.href, "#", relay);
      assert.equal(els.mac.hidden, false, relay);
      assert.equal(els.mac.href, `yoke://join/${ROOM}#${fragment}`, relay);
    }
  });

  test("names the project from the link, as plain text, with its first letter as the icon", () => {
    const { w, els } = fakeWindow(`https://yoke.is/join/${ROOM}#k=KEY&i=INV&n=Site%20%3Cb%3Ehost%3C%2Fb%3E&b=yoke-1`);
    joinPage(w);
    assert.equal(els.name.textContent, "Site <b>host</b>");
    assert.equal(els.mark.textContent, "S");
    assert.equal(els.mac.href, `yoke://join/${ROOM}#k=KEY&i=INV&n=Site%20%3Cb%3Ehost%3C%2Fb%3E&b=yoke-1&relay=https://yoke.is`);
  });

  test("falls back to 'a Yoke project' when the link has no name or a broken one", () => {
    for (const n of ["", "&n=", "&n=%E0%A4%A", "&n=A%+1B", "&n=%0A%20%09", "&n=%E2%80%8B%EF%BB%BF", "&n=%E2%80%AE", "&n=%F3%A0%81%81", "&n=%E1%9E%B4", "&n=%E2%80%8D%EF%B8%8F"]) {
      const { w, els } = fakeWindow(`https://yoke.is/join/${ROOM}#k=KEY&i=INV${n}`);
      joinPage(w);
      assert.equal(els.name.textContent, "a Yoke project", n);
      assert.equal(els.mark.hidden, true, n);
      assert.equal(els.invite.hidden, false, n);
    }
  });

  test("drops bidi overrides and zero-width spaces inside a name, as the app does", () => {
    const { w, els } = fakeWindow(`https://yoke.is/join/${ROOM}#k=KEY&i=INV&n=S%E2%80%8Ba%E2%80%AEm`);
    joinPage(w);
    assert.equal(els.name.textContent, "Sam");
  });

  test("keeps joiners, so an emoji sequence stays whole in the name and the icon", () => {
    const { w, els } = fakeWindow(`https://yoke.is/join/${ROOM}#k=KEY&i=INV&n=${encodeURIComponent("👩‍💻 Sam")}`);
    joinPage(w);
    assert.equal(els.name.textContent, "👩‍💻 Sam");
    assert.equal(els.mark.textContent, "👩‍💻");
  });

  test("skips a leading joiner or selector for the icon, and caps by whole characters", () => {
    for (const lead of ["%E2%80%8D", "%EF%B8%8F"]) {
      const { w, els } = fakeWindow(`https://yoke.is/join/${ROOM}#k=KEY&i=INV&n=${lead}Sam`);
      joinPage(w);
      assert.equal(els.mark.textContent, "S");
      assert.equal(els.name.textContent, "Sam");
    }
    const { w, els } = fakeWindow(`https://yoke.is/join/${ROOM}#k=KEY&i=INV&n=${encodeURIComponent("x".repeat(39) + "👩‍💻👩‍💻")}`);
    joinPage(w);
    assert.equal(els.name.textContent, "x".repeat(39) + "👩‍💻");
  });

  test("caps a long name and keeps emoji whole in the icon", () => {
    const { w, els } = fakeWindow(`https://yoke.is/join/${ROOM}#k=KEY&i=INV&n=${encodeURIComponent("🚀" + "x".repeat(80))}`);
    joinPage(w);
    assert.equal(Array.from(els.name.textContent).length, 40);
    assert.equal(els.mark.textContent, "🚀");
    assert.equal(els.mark.hidden, false);
  });

  test("names collaboration or viewing from the link's role hint", () => {
    for (const [role, wording] of [["owner", "collaborate on"], ["lead", "collaborate on"], ["collaborator", "collaborate on"], ["viewer", "view"], ["", "join"], ["unknown", "join"]]) {
      const { w, els } = fakeWindow(`https://yoke.is/join/${ROOM}#k=KEY&i=INV&n=Arcanist&r=${role}`);
      joinPage(w, "https://yoke.is", "https://app.yoke.is");
      assert.equal(`${els.invitation.textContent} ${els.name.textContent}`, `You're invited to ${wording} Arcanist`);
      assert.ok(els.open.href.includes(`&r=${role}`), role);
    }
  });

  test("offers an installer text link alongside the browser and Mac opening actions", () => {
    assert.ok(JOIN_HTML.includes("You're invited to join"));
    assert.ok(JOIN_HTML.includes("Open in Yoke"));
    assert.ok(JOIN_HTML.includes('class="mac" id="download" href="https://github.com/yoke-is/yoke/releases/latest/download/Yoke.dmg" hidden>Download Yoke for Mac'));
    assert.ok(JOIN_HTML.includes('class="button" id="open"'));
    assert.ok(JOIN_HTML.includes('class="mac" id="mac"'));
    assert.ok(JOIN_HTML.includes("Open in browser"));
    assert.doesNotMatch(JOIN_HTML, /does nothing|Join with a link|Paste this link|id="link"/);
    const shown = JOIN_HTML.replace(/<script>[\s\S]*?<\/script>|<style>[\s\S]*?<\/style>/g, "");
    assert.doesNotMatch(shown, /\broom\b/i);
  });

  test("says the link is incomplete when the fragment is missing or partial, and still clears it", () => {
    for (const hash of ["", "#k=KEY", "#w=TOKEN", "#i=INV"]) {
      const { w, els, replaced } = fakeWindow(`https://yoke.is/join/${ROOM}${hash}`);
      joinPage(w);
      assert.deepEqual(replaced, hash ? [`/join/${ROOM}`] : [], hash);
      assert.equal(els.missing.hidden, false, hash);
      assert.equal(els.invite.hidden, true, hash);
      assert.equal(els.open.href, "#", hash);
      assert.equal(els.download.hidden, false, hash);
    }
  });

  test("keeps a preview-host invitation with no named relay on the Mac path", () => {
    const { w, els } = fakeWindow(`https://custom.example/join/${ROOM}#k=KEY&i=INV`);
    joinPage(w);
    assert.equal(els.open.hidden, true);
    assert.equal(els.mac.href, `yoke://join/${ROOM}#k=KEY&i=INV&relay=https://custom.example`);
  });
});

describe("Mac launch fallback", () => {
  const relay = "https://relay-staging.yoke.is";
  const app = "https://app-staging.yoke.is";
  const invite = `${relay}/join/${ROOM}#k=KEY&i=INV`;
  beforeEach(() => mock.timers.enable({ apis: ["setTimeout"] }));
  afterEach(() => mock.timers.reset());
  const click = (els) => els.mac.dispatchEvent(new Event("click"));

  for (const browser of [true, false]) {
    test(`offers the available next step after two seconds (browser: ${browser})`, () => {
      const { w, els } = fakeWindow(invite);
      joinPage(w, browser ? relay : "", browser ? app : "");
      click(els);
      mock.timers.tick(1999);
      assert.equal(els["mac-status"].textContent, "");
      mock.timers.tick(1);
      assert.equal(els["mac-status"].textContent, browser
        ? "Yoke for Mac didn’t open? Join in your browser."
        : "Yoke for Mac didn’t open? Download it, then open this invite again.");
      assert.equal(els.open.hidden, !browser);
      assert.equal(els.download.hidden, browser);
      if (!browser) assert.equal(els.download.className, "button");
    });
  }

  test("on a Mac, a single-use invite offers the download and the browser without saying the app failed", () => {
    const mac = { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", maxTouchPoints: 0 };
    const { w, els } = fakeWindow(`${relay}/join/${ROOM}#w=TOKEN&i=INV`, mac);
    joinPage(w, relay, app);
    assert.equal(els.download.hidden, false);
    click(els);
    mock.timers.tick(2000);
    assert.equal(els["mac-status"].textContent, "If Yoke for Mac didn’t open, download it and open this invite again, or join in your browser.");
    assert.equal(els.download.className, "button");
    assert.equal(els.mac.className, "mac");
    assert.equal(els.open.hidden, false);
    assert.equal(els.open.className, "mac");
    click(els);
    assert.equal(els["mac-status"].textContent, "");
    assert.equal(els.mac.className, "button");
  });

  for (const event of ["visibilitychange", "pagehide"]) {
    test(`cancels a launch attempt on ${event}`, () => {
      const { w, els } = fakeWindow(invite);
      joinPage(w);
      click(els);
      mock.timers.tick(1000);
      if (event === "visibilitychange") {
        w.document.hidden = true;
        w.document.dispatchEvent(new Event(event));
        w.document.hidden = false;
      } else w.dispatchEvent(new Event(event));
      mock.timers.tick(1000);
      w.dispatchEvent(new Event("focus"));
      assert.equal(els["mac-status"].textContent, "");
    });
  }

  test("gives a second click a fresh timeout and offers help when focus returns", () => {
    const { w, els } = fakeWindow(invite);
    joinPage(w);
    click(els);
    mock.timers.tick(1000);
    click(els);
    mock.timers.tick(1000);
    assert.equal(els["mac-status"].textContent, "");
    w.document.focused = false;
    mock.timers.tick(1000);
    assert.equal(els["mac-status"].textContent, "");
    w.document.focused = true;
    w.dispatchEvent(new Event("focus"));
    assert.match(els["mac-status"].textContent, /Download it/);
    click(els);
    assert.equal(els["mac-status"].textContent, "");
    assert.equal(els.download.className, "mac");
  });
});
