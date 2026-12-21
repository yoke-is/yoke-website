// Posts new changelog entries and new blog posts to a social network, once each: the engine shared by
// X (src/changelog-x.js) and LinkedIn (src/changelog-linkedin.js). Each network keeps its own rows
// (`posts`) and its own activation (`activation`), so one going live never marks or posts for another.
//
// The flag (`flag`, a Worker var) picks the mode: "true" posts, "dry-run" only logs what it would post,
// anything else is off (reads and writes nothing). "true" without the network's credentials is a dry run.
// The first live run marks every existing entry and post as history and posts none of them. Rows are
// keyed by an entry's sha or a post's URL, so edits never post again. A row is claimed before posting
// (a 15-minute lease) so overlapping runs can't post it twice.
//
// A blog post goes out alone. Changelog entries go out together, at most once every CHANGELOG_GAP; the
// batch's text is frozen into each of its rows when claimed, so a retry posts the same words and takes
// the same rows.
//
// A network supplies:
//   name, flag, posts, activation, migration   labels, the mode var, its two tables, the migration making them
//   hasCredentials(env)                         all the secrets live posting needs
//   blogText(post), changelogText(entries)      the frozen text of a post (opaque to the engine)
//   preview(text)                               how a dry run shows that text
//   accessToken(env), dropAccessToken(env, t)   sign-in; forget a token the network refused
//   send(env, token, text)                      post it: resolves to an outcome (below), throws on network errors
// Outcomes: { ok: true, postId } | { duplicate: true } | { stop: true, drop?: true } (the app or account,
// not this item: wait a run) | { wait: ms } (rate limit) | { soon: true } (the network's own error) |
// { refused: true } (this item: counts toward its cap). Each but ok may carry `log`, a status line.

const CHANGELOG_GAP = 4 * 60 * 60 * 1000;   // between changelog posts; entries that land meanwhile join the next
const PER_RUN = 1;                    // posts attempted per 15-minute run: spaced out, never a burst
const LEASE_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 8;               // item-specific refusals, then the item is left unposted so it can't crowd out new ones
const RETRY_SOON = LEASE_MS + 5 * 60 * 1000;   // past the next cron run
const UNRECORDED_HOLD_MS = 30 * 24 * 60 * 60 * 1000;   // long enough for someone to read the log and look
// BATCH_MAX keeps a claim within D1's 100 bound parameters.
const BATCH_MAX = 90;

export function makePoster(net) {
  // Everything that exists at the first enabled run is history. One batch (a D1 transaction) marks it
  // and records the activation, so a failed run marks nothing and the next run starts over.
  async function markHistory(env, blog, now) {
    const notActive = `NOT EXISTS (SELECT 1 FROM ${net.activation})`;
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO ${net.posts} (kind, key, text, history) SELECT 'changelog', sha, '', 1 FROM changelog_entries WHERE ${notActive} ON CONFLICT DO NOTHING`),
      ...blog.map((p) => env.DB.prepare(`INSERT INTO ${net.posts} (kind, key, text, history) SELECT 'blog', ?1, '', 1 WHERE ${notActive} ON CONFLICT DO NOTHING`).bind(p.url)),
      env.DB.prepare(`INSERT INTO ${net.activation} (id, started_at) VALUES (1, ?1) ON CONFLICT DO NOTHING`).bind(now),
    ]);
  }

  // Changelog entries not yet posted, oldest first. With `frozen`, the rows of batches an earlier run
  // froze (with their text), or only one batch's rows when `frozen` is its text; without, entries
  // never tried. Backfilled entries (notified_at set to created_at on insert, see src/changelog.js
  // write()) are history.
  async function pendingEntries(env, frozen) {
    const { results } = await env.DB.prepare(
      `SELECT e.sha, e.slug, e.title, coalesce(p.text, '') AS text, p.claimed_at, p.retry_at FROM changelog_entries e LEFT JOIN ${net.posts} p ON p.kind = 'changelog' AND p.key = e.sha ` +
      "WHERE p.posted_at IS NULL AND coalesce(p.history, 0) = 0 AND coalesce(p.attempts, 0) < ?1 AND (e.notified_at IS NULL OR e.notified_at <> e.created_at) " +
      `AND coalesce(p.text, '') ${frozen ? "<> '' AND (?3 IS NULL OR p.text = ?3) ORDER BY p.attempted_at," : "= '' AND ?3 IS NULL ORDER BY"} e.created_at, e.shipped_at, e.sha LIMIT ?2`,
    ).bind(MAX_ATTEMPTS, BATCH_MAX, typeof frozen === "string" ? frozen : null).all();
    return results;
  }

  // The next changelog post: an unfinished batch that is due again (its frozen text, its rows), else
  // every entry never tried, once CHANGELOG_GAP has passed since the last changelog post. A batch
  // waiting out its backoff doesn't hold back entries that landed after it. A batch is known by its
  // text: two batches with the same words are retried as one, which the network would refuse as a
  // duplicate anyway.
  async function changelogBatch(env, now = Date.now()) {
    const pending = await pendingEntries(env, true);
    const lease = new Date(now - LEASE_MS).toISOString(), at = new Date(now).toISOString();
    const due = (e) => (!e.claimed_at || e.claimed_at < lease) && (!e.retry_at || e.retry_at <= at);
    const frozen = pending.find(due);
    if (frozen) {
      const rows = await pendingEntries(env, frozen.text);
      return { kind: "changelog", keys: rows.map((x) => x.sha), text: frozen.text };
    }
    const fresh = await pendingEntries(env, false);
    if (!fresh.length) return null;
    const last = await env.DB.prepare(`SELECT max(posted_at) AS at FROM ${net.posts} WHERE kind = 'changelog' AND history = 0 AND posted_at IS NOT NULL`).first();
    if (last?.at && now - Date.parse(last.at) < CHANGELOG_GAP) return null;
    return { kind: "changelog", keys: fresh.map((e) => e.sha), entries: fresh };
  }

  async function candidates(env, blog) {
    const { results: rows } = await env.DB.prepare(`SELECT kind, key FROM ${net.posts} WHERE posted_at IS NOT NULL OR history = 1 OR attempts >= ?1`)
      .bind(MAX_ATTEMPTS).all();
    const done = new Set(rows.map((r) => `${r.kind} ${r.key}`));
    // The feed lists newest first; reversing before the (stable) date sort keeps same-date posts oldest first.
    const posts = blog.filter((p) => !done.has(`blog ${p.url}`)).reverse().sort((a, b) => a.published - b.published)
      .map((p) => ({ kind: "blog", keys: [p.url], text: net.blogText(p) }));
    const batch = await changelogBatch(env);
    return batch ? [...posts, batch] : posts;
  }

  // Claims a candidate's rows and returns the text to post and the rows it covers, or null if another
  // run holds them. A blog row keeps the text it was made with (an edit or a new template never changes
  // what a retry posts). A frozen batch is claimed by its text. A changelog batch is claimed whole or
  // not at all, so an overlapping run can't post a sliver of it; a new batch's text is then written
  // into each row. A frozen batch's turn follows its oldest-attempted row that is due, so a batch
  // released while another run holds part of it may yield to the next batch; either way each batch
  // posts once. A run that dies between the claim and its release leaves the claim until the lease
  // ends, at the cost of one attempt.
  async function claim(env, c, now) {
    const keys = c.keys;
    const marks = keys.map((_, i) => `?${i + 5}`).join(", ");
    await env.DB.batch(keys.map((k) => env.DB.prepare(`INSERT INTO ${net.posts} (kind, key, text) VALUES (?1, ?2, ?3) ON CONFLICT DO NOTHING`)
      .bind(c.kind, k, c.entries ? "" : c.text)));
    const { results } = await env.DB.prepare(
      `UPDATE ${net.posts} SET claimed_at = ?1, attempted_at = ?1, attempts = attempts + 1 WHERE kind = ?2 AND posted_at IS NULL AND history = 0 ` +
      `AND (claimed_at IS NULL OR claimed_at < ?3) AND (retry_at IS NULL OR retry_at <= ?1) AND (?4 IS NULL OR text = ?4) AND key IN (${marks}) RETURNING key, text, attempts`,
    ).bind(now, c.kind, new Date(Date.now() - LEASE_MS).toISOString(), c.kind === "blog" ? null : c.entries ? "" : c.text, ...keys).all();
    if (!results.length) return null;
    const claimed = results.map((r) => r.key);
    if (c.kind === "changelog" && claimed.length < keys.length) {
      await env.DB.prepare(`UPDATE ${net.posts} SET claimed_at = NULL, attempts = attempts - 1 WHERE kind = ?1 AND claimed_at = ?2 AND key IN (${claimed.map((_, i) => `?${i + 3}`).join(", ")})`)
        .bind(c.kind, now, ...claimed).run();
      return null;
    }
    const attempts = Math.max(...results.map((r) => r.attempts));
    if (!c.entries) return { keys: claimed, text: results[0].text, attempts };
    const text = net.changelogText(c.entries.filter((e) => claimed.includes(e.sha)));
    await env.DB.prepare(`UPDATE ${net.posts} SET text = ?1 WHERE kind = ?2 AND claimed_at = ?3 AND key IN (${claimed.map((_, i) => `?${i + 4}`).join(", ")})`)
      .bind(text, c.kind, now, ...claimed).run();
    return { keys: claimed, text, attempts };
  }

  // What a live run would post now, read-only. Before the first live run everything is history, so
  // the dry run shows a sample instead: the newest blog post and the changelog's last day. It logs on
  // every cron run, the same text until something changes; dry-run is meant to be temporary.
  async function dryRun(env, loadBlogPosts) {
    let active;
    try {
      active = await env.DB.prepare(`SELECT 1 FROM ${net.activation} WHERE id = 1`).first();
    } catch (err) {
      if (!/no such table/i.test(String(err?.message))) throw err;
      console.log(`${net.name} dry run: the ${net.posts} tables are missing; apply migration ${net.migration}`);
      return { skipped: `migration ${net.migration} not applied` };
    }
    const blog = await loadBlogPosts(env).catch(() => []);
    let texts;
    if (active) {
      const next = (await candidates(env, blog))[0];
      texts = next ? [next.text ?? net.changelogText(next.entries)] : [];
    } else {
      const { results: recent } = await env.DB.prepare("SELECT slug, title FROM changelog_entries WHERE created_at >= ?1 ORDER BY created_at, shipped_at, sha LIMIT 20")
        .bind(new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()).all();
      texts = [...(blog.length ? [net.blogText(blog[0])] : []), ...(recent.length ? [net.changelogText(recent)] : [])];
    }
    texts = texts.map(net.preview ?? ((t) => t));
    for (const t of texts) console.log(`${net.name} dry run${active ? "" : " (sample; the first live run posts none of these)"}, not posted:\n${t}`);
    return { dryRun: true, sample: !active, texts };
  }

  return async function postNew(env, loadBlogPosts) {
    const mode = env[net.flag];
    if (mode !== "true" && mode !== "dry-run") return { skipped: `${net.name} posting disabled` };
    if (mode === "dry-run" || !net.hasCredentials(env)) return dryRun(env, loadBlogPosts);
    const active = await env.DB.prepare(`SELECT 1 FROM ${net.activation} WHERE id = 1`).first();
    let blog;
    try {
      blog = await loadBlogPosts(env);
    } catch (err) {
      // Before activation this must stop the run: unmarked old posts would look new next time.
      if (!active) throw err;
      console.error(`${net.name} posts: blog feed unreadable; posting changelog entries only:`, err?.message ?? err);
      blog = [];
    }
    if (!active) await markHistory(env, blog, new Date().toISOString());
    const list = await candidates(env, blog);
    if (!list.length) return { posted: 0, failed: 0 };
    // Signed in only when there is something to post, so a quiet day never refreshes a token.
    let token;
    try {
      token = await net.accessToken(env);
    } catch (err) {
      console.error(`${net.name} sign-in failed; nothing posted this run:`, err?.message ?? err);
      return { posted: 0, failed: 0, signIn: "failed" };
    }
    let posted = 0, failed = 0, tried = 0;
    for (const c of list) {
      if (tried >= PER_RUN) break;
      const now = new Date().toISOString();
      const claimed = await claim(env, c, now);
      if (!claimed) continue;
      tried++;
      const { keys, text, attempts } = claimed;
      const label = `${c.kind} ${keys.join(",")}`;
      const these = `kind = ?1 AND claimed_at = ?2 AND key IN (${keys.map((_, i) => `?${i + 5}`).join(", ")})`;
      const done = (postId) => env.DB.prepare(`UPDATE ${net.posts} SET posted_at = ?3, post_id = ?4 WHERE ${these}`)
        .bind(c.kind, now, new Date().toISOString(), postId, ...keys).run();
      // `counts` is false when the failure isn't this item's fault (network, outage, credentials, rate
      // limit): the claim's attempt is given back, so an outage never uses up the cap.
      // A give-back that fails leaves the hold below in place: logged, and the item waits it out.
      const retryAt = (ms, counts) => env.DB.prepare(`UPDATE ${net.posts} SET claimed_at = NULL, retry_at = ?3, attempts = attempts - ?4 WHERE ${these} AND posted_at IS NULL`)
        .bind(c.kind, now, new Date(Date.now() + ms).toISOString(), counts ? 0 : 1, ...keys).run()
        .catch((err) => console.error(`${net.name} post: couldn't schedule the retry; held ${UNRECORDED_HOLD_MS / 86400e3} days`, label, err?.message ?? err));
      const backoff = Math.min(24 * 60 * 60 * 1000, LEASE_MS * 2 ** Math.min(7, attempts - 1));
      // Held past the lease before sending: if the post goes out but recording it fails, the expired
      // lease alone would let a later run post it again. Every outcome below replaces this hold when its
      // own write succeeds.
      await env.DB.prepare(`UPDATE ${net.posts} SET retry_at = ?3 WHERE ${these} AND posted_at IS NULL`)
        .bind(c.kind, now, new Date(Date.now() + UNRECORDED_HOLD_MS).toISOString(), null, ...keys).run();
      const record = async (postId) => {
        try {
          await done(postId);
        } catch (err) {
          console.error(`${net.name} posted, but recording it failed; held for ${UNRECORDED_HOLD_MS / 86400e3} days, not reposted`, label, err?.message ?? err);
        }
      };
      let out;
      try {
        out = await net.send(env, token, text);
      } catch (err) {
        // The post may have gone out; a retry of the same text may then be refused as a duplicate.
        failed++;
        console.error(`${net.name} post failed`, label, err?.message ?? err);
        await retryAt(RETRY_SOON, false);
        continue;
      }
      if (out.ok) {
        await record(out.postId ?? null);
        posted++;
        continue;
      }
      if (out.duplicate) {
        // The network already has this exact text from us: usually an earlier attempt that went
        // through, but an unrelated older post with the same words also lands here, so it's logged.
        console.log(`${net.name} post refused as duplicate; recorded as posted`, label);
        await record(null);
        posted++;
        continue;
      }
      failed++;
      console.error(`${net.name} post failed`, label, out.log ?? "");
      if (out.stop) {
        await retryAt(RETRY_SOON, false);
        if (out.drop) await net.dropAccessToken(env, token);
        break;
      }
      if (out.wait !== undefined) {
        await retryAt(out.wait > 0 ? out.wait : RETRY_SOON, false);
        break;
      }
      if (out.soon) {
        await retryAt(RETRY_SOON, false);
        continue;
      }
      if (attempts >= MAX_ATTEMPTS) console.error(`${net.name} post: giving up after`, attempts, "refusals", label);
      await retryAt(backoff, true);
    }
    return { posted, failed };
  };
}
