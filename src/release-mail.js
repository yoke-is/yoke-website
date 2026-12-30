// Published releases, rather than individual commits, are the email boundary. The release-date
// sync supplies publication instants; an Atom edit date alone must never trigger a delivery.
import { sendMail, sha256Hex } from "./worker.js";
import { digestMail } from "./changelog-mail.js";
import { loadReleaseVisuals, stillImage } from "./release-visuals.js";

const SITE = "https://yoke.is";
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// Each item's picture is the full width of the column, right above its words.
function visualSections(visuals, url) {
  const picture = (asset) => {
    const a = stillImage(asset);
    return a ? `<a href="${url}"><img src="${SITE}${a.src}" alt="${esc(a.alt)}" width="592" height="${Math.round(592 * a.height / a.width)}" style="display:block;width:100%;max-width:592px;height:auto;margin:0 0 10px;border:1px solid #ddd;border-radius:8px"></a>` : "";
  };
  return visuals.sections.map((section) => `<tr><td style="padding:20px 0;border-bottom:1px solid #ddd"><h2 style="margin:0 0 12px;font-size:22px">${esc(section.title)}</h2>${section.bullets.map((bullet) => `<div style="margin:0 0 ${stillImage(bullet.demo) ? 28 : 12}px">${picture(bullet.demo)}${esc(bullet.text)}</div>`).join("")}</td></tr>`).join("");
}

export function releaseMessage(release, entries, token, visuals = null) {
  // An exported manifest is the complete annotated release, replacing commit-derived cards.
  const { text, headers } = digestMail(visuals ? [] : entries, token);
  const url = `${SITE}/changelog#${encodeURIComponent(release.tag)}`;
  const cards = entries.map((e) => `<tr><td style="padding:20px 0;border-bottom:1px solid #ddd"><h2 style="margin:0 0 8px"><a href="${SITE}/changelog?item=${encodeURIComponent(e.slug)}">${esc(e.title)}</a></h2><p>${esc(e.summary)}</p>${e.bullets.length ? `<ul>${e.bullets.map((b) => `<li>${esc(b)}</li>`).join("")}</ul>` : ""}</td></tr>`).join("");
  return {
    subject: `What's new in Yoke ${release.tag}`,
    text: `Yoke ${release.tag} is here.\n${url}\n\n${visuals ? visuals.sections.map((s) => `${s.title}\n${s.bullets.map((b) => `- ${b.text}`).join("\n")}`).join("\n\n") + "\n\n" : ""}${text}`,
    html: `<!doctype html><html lang="en"><meta charset="utf-8"><body style="margin:0;background:#faf9f5;color:#15140f;font:16px/1.5 system-ui,sans-serif"><table role="presentation" style="max-width:640px;width:100%;margin:auto;padding:24px"><tr><td><p style="font-weight:bold;color:#775400">YOKE · WHAT’S NEW</p><h1>${esc(release.tag)} is here</h1><p><a href="${url}">Open the visual changelog</a></p></td></tr>${visuals ? visualSections(visuals, url) : cards}<tr><td style="padding-top:24px"><p>You get this because you subscribed to Yoke’s changelog.</p><a href="${SITE}/changelog/unsubscribe?token=${token}">Unsubscribe</a></td></tr></table></body></html>`,
    headers,
  };
}

export async function sendReleases(env) {
  if (env.RELEASE_MAIL_ENABLED !== "true") return { skipped: "release mail disabled" };
  if (!env.RESEND_API_KEY) return { skipped: "no RESEND_API_KEY" };
  await env.DB.prepare("INSERT INTO release_mail_activation (id, started_at) VALUES (1, ?1) ON CONFLICT DO NOTHING")
    .bind(new Date().toISOString()).run();
  const activation = await env.DB.prepare("SELECT started_at FROM release_mail_activation WHERE id = 1").first();
  const row = await env.DB.prepare("SELECT json FROM releases_cache WHERE id = 1").first();
  const releases = (row ? JSON.parse(row.json) : [])
    .filter((r) => /^v\d+(\.\d+)*$/.test(r.tag) && Number.isFinite(Date.parse(r.published)) && Date.parse(r.published) <= Date.now())
    .sort((a, b) => Date.parse(a.published) - Date.parse(b.published));
  let sent = 0, failed = 0;
  for (let i = 0; i < releases.length; i++) {
    const r = releases[i];
    if (Date.parse(r.published) <= Date.parse(activation.started_at)) continue;
    const { results: subs } = await env.DB.prepare(
      "SELECT s.id, s.email, s.token FROM changelog_subscribers s LEFT JOIN release_mail m ON m.subscriber_id = s.id AND m.tag = ?2 " +
      "WHERE s.status = 'confirmed' AND s.changelog = 'on' AND s.confirmed_at IS NOT NULL AND s.confirmed_at < ?1 AND m.sent_at IS NULL " +
      "AND (m.claimed_at IS NULL OR m.claimed_at < ?3) AND (m.retry_at IS NULL OR m.retry_at <= ?4) " +
      "ORDER BY coalesce(m.attempted_at, ''), s.id LIMIT 100",
    ).bind(new Date(r.published).toISOString(), r.tag, new Date(Date.now() - 15 * 60 * 1000).toISOString(), new Date().toISOString()).all();
    if (!subs.length) continue;
    const { results: rows } = await env.DB.prepare(
      "SELECT slug, title, summary, bullets FROM changelog_entries WHERE shipped_at > ?1 AND shipped_at <= ?2 AND notified_at IS NULL ORDER BY shipped_at DESC, sha",
    ).bind(i ? new Date(releases[i - 1].published).toISOString() : "", new Date(r.published).toISOString()).all();
    const entries = rows.map((e) => ({ ...e, bullets: JSON.parse(e.bullets) }));
    const visuals = await loadReleaseVisuals(env, r.tag);
    // Let the static visuals deployment catch up before freezing a plain fallback.
    if (!visuals && Date.now() - Date.parse(r.published) < 60 * 60 * 1000) continue;
    for (const sub of subs) {
      if (sent + failed >= 100) return { sent, failed };
      await env.DB.prepare("INSERT INTO release_mail (subscriber_id, tag, message) VALUES (?1, ?2, ?3) ON CONFLICT DO NOTHING")
        .bind(sub.id, r.tag, JSON.stringify(releaseMessage(r, entries, sub.token, visuals))).run();
      const now = new Date().toISOString(), stale = new Date(Date.now() - 15 * 60 * 1000).toISOString();
      const claimed = await env.DB.prepare("UPDATE release_mail SET claimed_at = ?1, attempted_at = ?1, attempts = attempts + 1 WHERE subscriber_id = ?2 AND tag = ?3 AND sent_at IS NULL " +
        "AND (claimed_at IS NULL OR claimed_at < ?4) AND (retry_at IS NULL OR retry_at <= ?1) AND EXISTS (SELECT 1 FROM changelog_subscribers WHERE id = ?2 AND status = 'confirmed' AND changelog = 'on') RETURNING message, attempts")
        .bind(now, sub.id, r.tag, stale).all();
      if (!claimed.results.length) continue;
      let accepted = false;
      try {
        const idempotencyKey = `release-${(await sha256Hex(`${sub.id}:${r.tag}`)).slice(0, 40)}`;
        const result = await sendMail(env, { kind: "release", to: sub.email, ...JSON.parse(claimed.results[0].message), idempotencyKey, signal: AbortSignal.timeout(10000) });
        if (!(result.status >= 200 && result.status < 300)) {
          throw new Error(`sender returned ${result.status}`);
        }
        accepted = true;
        await env.DB.prepare("UPDATE release_mail SET sent_at = ?1 WHERE subscriber_id = ?2 AND tag = ?3 AND claimed_at = ?1")
          .bind(now, sub.id, r.tag).run();
        sent++;
      } catch (err) {
        // An accepted send keeps its lease if recording success fails, rather than retrying
        // immediately. The frozen message and provider key protect the subsequent recovery.
        failed++;
        console.error("release mail failed", r.tag, err?.message, claimed.results[0].attempts >= 5 ? "persistent failure; retry backoff applies" : "");
        if (!accepted) {
          const delay = Math.min(24 * 60 * 60 * 1000, 15 * 60 * 1000 * 2 ** Math.min(7, claimed.results[0].attempts - 1));
          await env.DB.prepare("UPDATE release_mail SET claimed_at = NULL, retry_at = ?4 WHERE subscriber_id = ?1 AND tag = ?2 AND claimed_at = ?3 AND sent_at IS NULL")
            .bind(sub.id, r.tag, now, new Date(Date.now() + delay).toISOString()).run();
        }
      }
    }
  }
  return { sent, failed };
}
