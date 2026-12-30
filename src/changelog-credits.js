// Who shipped each changelog entry. yoke-is/yoke's changelog-sync workflow decides it and posts it here:
//   GET  /api/changelog/credits?rule=R   { entries: [{ sha, pr }] } with no credit, or one from another rule
//   POST /api/changelog/credits          { rule, credits: [{ sha, contributors: [{ id, login }] }] }
// and anyone can read it at /changelog/contributors.json, where an entry nobody is known for says "unknown".

const MAX_CREDITS = 100;
const RULE = /^[\w.-]{1,40}$/;
const SHA = /^[0-9a-f]{40}$/;
// A GitHub account's number and name, and nothing else: an email address fits neither.
const ID = /^gh-[1-9]\d{0,14}$/;
const LOGIN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,38}$/;
const matches = (re, v) => typeof v === "string" && re.test(v);

const json = (status, body, cache = "no-store") => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": cache } });

const validCredit = (c) => matches(SHA, c?.sha) && Array.isArray(c.contributors) && c.contributors.length <= 50
  && c.contributors.every((p) => matches(ID, p?.id) && matches(LOGIN, p.login));

export async function staleCredits(env, url) {
  const rule = url.searchParams.get("rule");
  if (!matches(RULE, rule)) return json(400, { ok: false, error: "bad_request" });
  try {
    const { results } = await env.DB.prepare(
      "SELECT e.sha, e.pr FROM changelog_entries e LEFT JOIN changelog_credits c ON c.sha = e.sha WHERE c.rule IS NOT ?1 ORDER BY e.sha",
    ).bind(rule).all();
    return json(200, { ok: true, entries: results.map(({ sha, pr }) => ({ sha, pr })) });
  } catch (err) {
    console.error("changelog credits:", err.message);
    return json(500, { ok: false, error: "read_failed" });
  }
}

export async function storeCredits(request, env) {
  let body;
  try { body = await request.json(); } catch { return json(400, { ok: false, error: "bad_json" }); }
  const credits = body?.credits;
  if (!matches(RULE, body?.rule) || !Array.isArray(credits)) return json(400, { ok: false, error: "bad_request" });
  if (credits.length > MAX_CREDITS) return json(413, { ok: false, error: "too_many" });
  const bad = credits.flatMap((c, i) => (validCredit(c) ? [] : [matches(SHA, c?.sha) ? c.sha : `credits[${i}]`]));
  if (bad.length) return json(422, { ok: false, error: "invalid", rejected: bad });
  const people = new Map(credits.flatMap((c) => c.contributors).map((p) => [p.id, p.login]));
  const stmts = [
    ...credits.map((c) => env.DB.prepare(
      "INSERT INTO changelog_credits (sha, contributors, rule) SELECT ?1, ?2, ?3 WHERE EXISTS (SELECT 1 FROM changelog_entries WHERE sha = ?1) " +
      "ON CONFLICT(sha) DO UPDATE SET contributors = excluded.contributors, rule = excluded.rule",
    ).bind(c.sha, JSON.stringify([...new Set(c.contributors.map((p) => p.id))]), body.rule)),
    ...[...people].map(([id, login]) => env.DB.prepare(
      "INSERT INTO changelog_contributors (id, login) VALUES (?1, ?2) ON CONFLICT(id) DO UPDATE SET login = excluded.login",
    ).bind(id, login)),
  ];
  try {
    const results = stmts.length ? await env.DB.batch(stmts) : [];
    return json(200, { ok: true, stored: results.slice(0, credits.length).filter((r) => r.meta.changes > 0).length });
  } catch (err) {
    console.error("changelog credits:", err.message);
    return json(500, { ok: false, error: "store_failed" });
  }
}

// People whose name isn't spelled as GitHub has their login, by account id.
const NAMES = new Map([["gh-838698", "DROdio"]]);

// A contributor's name for people to read. Addresses use their login.
export const nameOf = ({ id, login }) => NAMES.get(id) ?? login;

// Each entry with the ids of the people credited with it (none when nobody is known), and those people,
// the one with the most entries first.
export async function withContributors(env, entries) {
  const { results: rows } = await env.DB.prepare("SELECT sha, contributors FROM changelog_credits WHERE contributors <> '[]'").all();
  const { results: known } = await env.DB.prepare("SELECT id, login FROM changelog_contributors").all();
  const bySha = new Map(rows.map((r) => [r.sha, JSON.parse(r.contributors)]));
  const credited = entries.map((e) => ({ ...e, contributors: bySha.get(e.sha) ?? [] }));
  const counts = new Map();
  for (const id of credited.flatMap((e) => e.contributors)) counts.set(id, (counts.get(id) || 0) + 1);
  const people = known.filter((p) => counts.has(p.id)).sort((a, b) => counts.get(b.id) - counts.get(a.id) || a.login.localeCompare(b.login));
  return { entries: credited, people };
}

// Every request reads the whole list, so Cloudflare keeps one answer for each of its locations. The key is
// fixed: a query string can't get past it.
const KEPT = "https://yoke.is/changelog/contributors.json";
const KEEP_SECONDS = 300;

export async function handleContributors(request, env, ctx) {
  if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405, headers: { allow: "GET, HEAD" } });
  const cache = globalThis.caches?.default;
  const kept = await cache?.match(KEPT).catch(() => null);
  if (kept) return kept;
  try {
    const { results: rows } = await env.DB.prepare(
      "SELECT e.sha, e.slug, c.contributors FROM changelog_entries e LEFT JOIN changelog_credits c ON c.sha = e.sha ORDER BY e.shipped_at DESC, e.sha",
    ).all();
    const { results: people } = await env.DB.prepare("SELECT id, login FROM changelog_contributors ORDER BY id").all();
    const entries = rows.map((r) => {
      const ids = JSON.parse(r.contributors ?? "[]");
      return { sha: r.sha, slug: r.slug, contributors: ids.length ? ids : "unknown" };
    });
    const credited = new Set(entries.flatMap((e) => (e.contributors === "unknown" ? [] : e.contributors)));
    const res = json(200, { contributors: people.filter((p) => credited.has(p.id)), entries }, `public, max-age=${KEEP_SECONDS}`);
    if (cache) ctx.waitUntil(cache.put(KEPT, res.clone()).catch((err) => console.error("changelog contributors cache:", err.message)));
    return res;
  } catch (err) {
    console.error("changelog contributors:", err.message);
    return json(503, { ok: false, error: "unavailable" });
  }
}
