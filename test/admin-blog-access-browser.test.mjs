// yoke.is/admin says whether whoever signed in may work on the blog: headless Chrome against the real
// Worker and its real check, with stand-ins for Clerk, the relay's answer and GitHub's.
import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { withBrowser, chromePath } from "./browser.mjs";
import worker from "../src/worker.js";
import { LIVE, setup } from "./support-env.mjs";

if (process.env.CI && !chromePath) throw new Error("CI requires Chrome for the admin page checks");

const CLERK = `(() => {
  const as = new URLSearchParams(location.search).get("as");
  window.Clerk = { load: async () => {}, session: as ? { getToken: async () => as } : null };
})()`;
// GitHub's id and login for each account, and what GitHub says it may do on yoke-is/yoke.
const GITHUB = { writer: [1, "ada-example", "write"], stranger: [2, "sam-example", "read"], down: [3, "kim-example", null], support: [4, "mark-example", "read"] };

test("admin page: says yes to someone who can write to the repository, and no with why to anyone else", { skip: !chromePath, timeout: 60000 }, async (t) => {
  const s = setup();
  await s.addMember("user_support", "Mark");
  await s.ticket("Cannot sign in");
  const key = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs1", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } }).privateKey;
  const whoami = async (token, { profile = false } = {}) => token === "ended" ? { ok: false, error: "signed_out" }
    : { ok: true, signed: { issuer: LIVE, user: `user_${token}`, ...(profile && { emails: [], email: "", name: "", github: GITHUB[token] ? String(GITHUB[token][0]) : null }) } };
  const env = { ...s.env, IDENTITY: { whoami }, GITHUB_APP_ID: "77", GITHUB_APP_INSTALLATION_ID: "88", GITHUB_APP_PRIVATE_KEY: key };

  const before = globalThis.fetch;
  t.after(() => { globalThis.fetch = before; });
  t.mock.method(console, "error", () => {});
  globalThis.fetch = async (url, init) => {
    const { origin, pathname } = new URL(url);
    if (origin !== "https://api.github.com") return before(url, init);
    if (pathname.endsWith("/access_tokens")) return Response.json({ token: "ghs_test" }, { status: 201 });
    const [id, login, permission] = Object.values(GITHUB).find(([n, name]) => pathname === `/user/${n}` || pathname.includes(`/${name}/`));
    if (pathname.startsWith("/user/")) return Response.json({ id, login });
    return permission ? Response.json({ permission, user: { id, login } }) : new Response("", { status: 500 });
  };

  let asked = 0;
  // Served as production would, with no issuer for the page itself so no real Clerk loads.
  const page = (req) => {
    const { pathname } = new URL(req.url);
    if (pathname === "/api/blog/me") asked++;
    return worker.fetch(req, pathname === "/admin" ? { ...env, TRUSTED_ISSUERS: "" } : env, s.ctx);
  };
  await withBrowser(async ({ origin, send, evaluate, sleep, errors }) => {
    await send("Page.addScriptToEvaluateOnNewDocument", { source: CLERK });
    const open = async (as) => {
      await send("Page.navigate", { url: `${origin}/admin${as ? `?as=${as}` : ""}` });
      const settled = `document.readyState === "complete" && document.getElementById("admin-status").textContent !== "Loading…" && !document.getElementById("blog-access").textContent.includes("checking")`;
      for (let n = 0; n < 250; n++) {
        if (await evaluate(settled)) return evaluate(`({ blog: document.getElementById("blog-access").textContent, queue: !document.getElementById("queue").hidden })`);
        await sleep(20);
      }
      assert.fail("timed out waiting for the page to settle");
    };
    const NO_WRITE = "Blog: no, you can't work on it. The GitHub account connected to your Yoke account doesn't have write access to yoke-is/yoke.";

    assert.deepEqual(await open("writer"), { blog: "Blog: yes, you can work on it, as ada-example on GitHub.", queue: false });
    assert.deepEqual(await open("stranger"), { blog: NO_WRITE, queue: false });
    assert.deepEqual(await open("support"), { blog: NO_WRITE, queue: true }, "a no for the blog leaves the support queue open");
    assert.deepEqual(await open("unlinked"), { blog: "Blog: no, you can't work on it. Your Yoke account has no GitHub account connected. Connect GitHub", queue: false });
    assert.equal(await evaluate(`document.querySelector("#blog-access a").getAttribute("href")`), "/sign-in/connect-github?from=admin");
    assert.deepEqual(await open("down"), { blog: "Blog: couldn't check whether you can work on it. Reload this page in a minute.", queue: false });
    assert.deepEqual(await open("ended"), { blog: "Blog: no, your sign-in has ended. Sign in again.", queue: false });

    asked = 0;
    assert.deepEqual(await open(), { blog: "", queue: false }, "signed out, only the sign-in link shows");
    assert.equal(asked, 0);

    await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await open("unlinked");
    assert.equal(await evaluate(`document.documentElement.scrollWidth <= innerWidth`), true, "no sideways scroll at 390px");
    assert.deepEqual(errors, []);
  }, page);
});
