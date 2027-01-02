// Who may work on the blog (src/contributor.js): a signed-in person whose linked GitHub account can write to
// yoke-is/yoke now. GitHub and the relay are fakes; the App's key is made here, and its signature is checked.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { createPublicKey, generateKeyPairSync, verify } from "node:crypto";
import { checkContributor } from "../src/contributor.js";
import worker from "../src/worker.js";
import { LIVE } from "./support-env.mjs";

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const PKCS1 = privateKey.export({ type: "pkcs1", format: "pem" });
const PKCS8 = privateKey.export({ type: "pkcs8", format: "pem" });
const ADA = "4242";
const APP = { GITHUB_APP_ID: "77", GITHUB_APP_INSTALLATION_ID: "88", GITHUB_APP_PRIVATE_KEY: PKCS1 };

const real = { fetch: globalThis.fetch, error: console.error };
let asked, answers, logged;

const reply = (status, body, headers) => new Response(JSON.stringify(body), { status, headers });

beforeEach(() => {
  asked = [];
  logged = [];
  console.error = (...args) => logged.push(args.join(" "));
  answers = {
    token: () => reply(201, { token: "ghs_test" }),
    user: () => reply(200, { id: 4242, login: "ada-example" }),
    permission: () => reply(200, { permission: "write", role_name: "write", user: { id: 4242, login: "ada-example" } }),
  };
  globalThis.fetch = async (url, init) => {
    const { pathname, origin } = new URL(url);
    assert.equal(origin, "https://api.github.com");
    asked.push({ pathname, init });
    if (pathname === "/app/installations/88/access_tokens") return answers.token(init);
    if (pathname === `/user/${ADA}`) return answers.user(init);
    if (pathname.endsWith("/permission")) return answers.permission(init, pathname);
    assert.fail(`asked GitHub for ${pathname}`);
  };
});
afterEach(() => {
  globalThis.fetch = real.fetch;
  console.error = real.error;
});

// The relay's answer for the one sign-in "tok-ada", and this site's.
function site({ signed = { github: ADA }, app = APP, ...env } = {}) {
  const whoami = async (token, { profile = false } = {}) => token !== "tok-ada" ? { ok: false, error: "signed_out" }
    : { ok: true, signed: { issuer: LIVE, user: "user_ada", ...(profile && { emails: ["ada@example.com"], email: "ada@example.com", name: "Ada", ...signed }) } };
  const all = { TRUSTED_ISSUERS: LIVE, IDENTITY: { whoami }, ...app, ...env };
  return async (token = "tok-ada", method = "GET") => {
    const res = await worker.fetch(new Request("https://yoke.is/api/blog/me", { method, headers: token ? { authorization: `Bearer ${token}` } : {} }), all, {});
    return [res.status, await res.json()];
  };
}
const refused = (status, error) => [status, { ok: false, error }];
const DOWN = refused(503, "unavailable");
const NOT_ONE = refused(403, "not_a_contributor");
const permission = (value, user = { id: 4242 }) => () => reply(200, { permission: value, user: { login: "ada-example", ...user } });

test("someone who can write to the repository, or administer it, is a contributor", async () => {
  for (const may of ["write", "admin"]) {
    answers.permission = permission(may);
    assert.deepEqual(await site()(), [200, { ok: true, login: "ada-example" }], may);
  }
  assert.deepEqual(await checkContributor(APP, ADA), { contributor: { githubId: "4242", login: "ada-example" } });
});

test("someone who can only read it, as anyone can, or whose role isn't known, isn't", async () => {
  for (const may of ["read", "none", "triage", "maintain", "Write", "", null, undefined, ["write"]]) {
    answers.permission = permission(may);
    assert.deepEqual(await site()(), NOT_ONE, String(may));
  }
});

test("a sign-in with no verified GitHub link is refused before GitHub is asked", async () => {
  // The relay gives `github` only for a link Clerk calls verified, so one that isn't looks the same as none.
  for (const signed of [{}, { github: "" }, { github: undefined }, { external_accounts: [{ provider: "oauth_github", provider_user_id: ADA }] }]) {
    assert.deepEqual(await site({ signed })(), refused(403, "github_not_linked"));
  }
  assert.deepEqual(asked, []);
});

test("an id that isn't a plain GitHub number is refused before GitHub is asked", async () => {
  for (const id of ["ada-example", "4242/../1", "0", "-4242", " 4242", "9007199254740993", 4242, true]) {
    assert.deepEqual(await site({ signed: { github: id } })(), NOT_ONE, String(id));
  }
  assert.deepEqual(asked, []);
});

test("a login that now belongs to someone else doesn't let the first person in", async () => {
  for (const id of [999, "4242", null, undefined]) {
    answers.permission = permission("admin", { id });
    assert.deepEqual(await site()(), NOT_ONE, String(id));
  }
  answers.permission = () => reply(200, { permission: "admin", user: null });
  assert.deepEqual(await site()(), NOT_ONE);
  answers.permission = permission("admin");
  answers.user = () => reply(200, { id: 999, login: "ada-example" });
  assert.deepEqual(await site()(), DOWN);
});

test("a GitHub account that is gone is refused", async () => {
  answers.user = () => reply(404, { message: "Not Found" });
  assert.deepEqual(await site()(), NOT_ONE);
});

test("each of the three answers GitHub gives can fail, and each failure refuses", async () => {
  const failures = {
    "a 401": () => reply(401, { message: "Bad credentials" }),
    "a rate limit": () => reply(403, { message: "API rate limit exceeded" }),
    "an outage": () => reply(502, { message: "zqxv-login is not well" }),
    "a redirect": () => reply(301, {}, { location: "https://api.github.com/repositories/1" }),
    "no JSON": () => new Response("<html>", { status: 200 }),
    "null": () => reply(200, null),
    "an empty object": () => reply(200, {}),
    "no answer": () => { throw new DOMException("zqxv-login", "TimeoutError"); },
  };
  for (const step of ["token", "user", "permission"]) {
    const works = answers[step];
    for (const [what, fails] of Object.entries(failures)) {
      answers[step] = fails;
      const got = await site()();
      // An answer that names nobody isn't about this person, so it reads as no access.
      assert.deepEqual(got, step === "permission" && what === "an empty object" ? NOT_ONE : DOWN, `${step}: ${what}`);
    }
    answers[step] = works;
  }
  for (const step of ["token", "permission"]) {
    const works = answers[step];
    answers[step] = () => reply(404, { message: "Not Found" });
    assert.deepEqual(await site()(), DOWN, `${step}: a 404`);
    answers[step] = works;
  }
  assert.doesNotMatch(logged.join("\n"), /zqxv|ada-example|4242|ghs_test/, "the log names nobody");
  assert.ok(asked.every(({ init }) => init.redirect === "manual" && init.signal instanceof AbortSignal));
});

test("a sign-in the relay refuses, or can't check, is refused before GitHub is asked", async () => {
  assert.deepEqual(await site()(null), refused(401, "sign_in_required"));
  assert.deepEqual(await site()("tok-other"), refused(401, "sign_in_required"));
  assert.deepEqual(await site({ IDENTITY: undefined })(), DOWN);
  assert.deepEqual(await site({ IDENTITY: { whoami: async () => { throw new Error("gone"); } } })(), DOWN);
  // Clerk can fail, or refuse a banned account, only once the profile is read.
  for (const [error, expected] of [["unavailable", DOWN], ["signed_out", refused(401, "sign_in_required")]]) {
    const whoami = async (_, { profile }) => profile ? { ok: false, error } : { ok: true, signed: { issuer: LIVE, user: "user_ada" } };
    assert.deepEqual(await site({ IDENTITY: { whoami } })(), expected, error);
  }
  assert.deepEqual(await site({ TRUSTED_ISSUERS: "https://other.example" })(), refused(401, "sign_in_required"));
  assert.deepEqual(asked, []);
});

test("without all three of the App's settings nobody is let in, and the answer says why", async () => {
  for (const name of Object.keys(APP)) {
    for (const value of [undefined, "", "  "]) {
      assert.deepEqual(await site({ app: { ...APP, [name]: value } })(), refused(503, "not_configured"), name);
      assert.equal((await checkContributor({ ...APP, [name]: value }, ADA)).error.status, 503, name);
    }
  }
  assert.deepEqual(await site({ app: {} })(null), refused(401, "sign_in_required"), "only someone signed in is told");
  assert.deepEqual(asked, []);
});

test("a key that can't be read refuses, and isn't logged", async () => {
  for (const key of ["not a key zqxv", PKCS1.replace(/\n[^-\n]{20}/, "\nzqxv"), PKCS1.replaceAll("RSA PRIVATE", "PRIVATE")]) {
    assert.deepEqual(await site({ app: { ...APP, GITHUB_APP_PRIVATE_KEY: key } })(), DOWN);
  }
  assert.deepEqual(asked, []);
  assert.equal(logged.length, 3);
  assert.doesNotMatch(logged.join("\n"), /zqxv|PRIVATE/);
});

test("the App proves itself with its key, and asks for one repository's metadata only", async () => {
  // As GitHub gives the key, converted to PKCS#8, and with its line breaks written out or lost on the way into a secret.
  for (const key of [PKCS1, PKCS8, PKCS1.replaceAll("\n", "\\n"), PKCS1.replaceAll("\n", " ")]) {
    asked.length = 0;
    assert.equal((await site({ app: { ...APP, GITHUB_APP_PRIVATE_KEY: key } })())[0], 200);
    const [app, ...rest] = asked;
    const [head, claims, signature] = app.init.headers.authorization.replace(/^Bearer /, "").split(".");
    assert.ok(verify("RSA-SHA256", Buffer.from(`${head}.${claims}`), createPublicKey(privateKey), Buffer.from(signature, "base64url")));
    assert.deepEqual(JSON.parse(Buffer.from(head, "base64url")), { alg: "RS256", typ: "JWT" });
    const { iss, iat, exp } = JSON.parse(Buffer.from(claims, "base64url"));
    const now = Date.now() / 1000;
    assert.equal(iss, "77");
    assert.ok(iat < now - 50 && exp > now && exp - now < 600, "GitHub refuses one good for over 10 minutes");
    assert.equal(app.init.method, "POST");
    assert.deepEqual(JSON.parse(app.init.body), { repositories: ["yoke"], permissions: { metadata: "read" } });
    assert.deepEqual(rest.map((r) => r.pathname), ["/user/4242", "/repos/yoke-is/yoke/collaborators/ada-example/permission"]);
    assert.ok(rest.every((r) => r.init.headers.authorization === "Bearer ghs_test"));
  }
});

test("access is asked for again on every call, so losing it counts at once", async () => {
  const ask = site();
  assert.equal((await ask())[0], 200);
  answers.permission = permission("read");
  assert.deepEqual(await ask(), NOT_ONE);
  assert.equal(asked.length, 6, "three questions a call, none remembered");
});

test("one account's calls are limited before Clerk or GitHub is asked", async () => {
  const keys = [];
  const whoami = async (_, { profile }) => profile ? assert.fail("read the profile") : { ok: true, signed: { issuer: LIVE, user: "user_ada" } };
  const ask = site({ IDENTITY: { whoami }, ACCOUNT_RL: { limit: async ({ key }) => (keys.push(key), { success: false }) } });
  assert.deepEqual(await ask(), refused(429, "rate_limited"));
  assert.deepEqual(keys, ["contributor:https://clerk.yoke.is user_ada"]);
  assert.deepEqual(asked, []);
});

test("the address only answers a GET", async () => {
  assert.deepEqual(await site()("tok-ada", "POST"), refused(405, "method_not_allowed"));
  assert.deepEqual(asked, []);
});
