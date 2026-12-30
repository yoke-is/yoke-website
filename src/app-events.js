// POST /ph/app: anonymous usage events from Yoke's Mac and iPhone apps, on their way to PostHog. The
// apps send here, not to PostHog, so PostHog never sees a person's network address and no app holds a
// key. What goes on is built anew from values checked against the lists below, never copied from the
// request, so a batch with anything else in it is refused whole. Nothing is stored or logged but a
// failure's status. Anyone can post here: these numbers are a guide, not proof.

import { json, readBounded } from "./worker.js";
import { gate } from "./tickets.js";

const POSTHOG_BATCH = "https://us.i.posthog.com/batch/";
const POSTHOG_TIMEOUT = 10_000;
/** An app with more than this waiting, as after days offline, sends it in parts. */
export const MAX_BODY = 64 * 1024;
export const MAX_EVENTS = 300;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** An app drops what it couldn't send for 7 days; the eighth is for a clock or a time zone. */
const OLDEST = 8 * DAY;
const NEWEST = DAY;

const word = (...words) => (v) => typeof v === "string" && words.includes(v);
const whole = (min, max) => (v) => Number.isInteger(v) && v >= min && v <= max;
const yesNo = (v) => typeof v === "boolean";
const like = (pattern) => (v) => typeof v === "string" && pattern.test(v);
const listOf = (...words) => (v) => Array.isArray(v) && new Set(v).size === v.length && v.every(word(...words));

const version = like(/^\d{1,4}\.\d{1,4}\.\d{1,4}$/);
const range = word("0", "1", "2-5", "6-20", "21+");

/** The sections of Yoke for Mac's Settings, by the name each shows. */
const SETTINGS = [
  "accounts", "accounts_on_your_other_macs", "agents", "anonymous_usage", "appearance", "automatic_staffing", "autonomy", "blogs", "concierge", "credits", "disk_space",
  "guidelines", "help", "idle_agents", "integrations", "keep_improving", "keyboard_shortcuts", "knightwatch_reviews", "macs", "memory",
  "1password", "plow", "previews_from_removed_projects", "push_to_talk", "read_aloud", "risk_levels", "sending_messages", "shared_projects", "shipped_chart",
  "stop_everything", "text_replacements", "tool_paths_on_this_mac", "try_a_bot", "updates", "usage_limits",
  "what_leaves_the_mac", "your_macs", "your_phone", "your_voice",
].map((name) => `settings_${name}`);

/** What can be counted as used, by app. Counting something new starts with a word here. */
export const FEATURES = {
  mac: [
    "chat", "board", "library", "memory", "deploy", "shipped", "inbox", "people", "settings",
    "message_sent", "direct_message_sent", "voice_used", "sketch_attached", "screenshot_taken", "short_recorded",
    "project_added", "agent_added", "agent_retired", "autonomy_changed", "job_changed",
    "task_created", "task_moved", "task_changed", "inbox_item_answered", "search", "call",
    "library_item_added", "memory_saved", "project_shared", "person_invited", "item_link_made",
    "preview_deployed", "page_made_public", "stop_used", ...SETTINGS,
  ],
  ios: [
    "projects", "waiting", "settings", "paired", "unpaired", "signed_in", "signed_out",
    "message_sent", "voice_used", "notification_opened", "call", "stop_used",
  ],
};

/** Each event's own fields, all of them needed but those of `app_day`, which says only what the app knows. */
const events = (source) => ({
  app_installed: {},
  app_first_counted: { why: word("updated", "reset") },
  app_launched: {},
  app_updated: { from: version },
  app_day: {
    hours: whole(0, 24),
    projects: range,
    agents: range,
    people: range,
    agent_kinds: listOf("claude", "codex", "gemini", "antigravity", "grok"),
    signed_in: yesNo,
    voice: yesNo,
    ai: yesNo,
    // The iPhone app's own: whether it is paired with a Mac.
    ...(source === "ios" && { paired: yesNo }),
  },
  app_feature_used: { feature: word(...FEATURES[source]), count: whole(1, 100_000) },
  app_problem: { kind: word("crash", "update_failed", "sign_in_failed", "deploy_failed") },
});
export const EVENTS = { mac: events("mac"), ios: events("ios") };
const OPTIONAL = new Set(["app_day"]);

const BATCH = {
  v: (v) => v === 1,
  source: word("mac", "ios"),
  id: like(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/),
  app: version,
  os: like(/^\d{1,3}$/),
  chip: word("arm64", "x86_64"),
  events: (v) => Array.isArray(v) && v.length > 0 && v.length <= MAX_EVENTS,
};

/** On the hour, so it says little of when a person was there, and recent. */
const time = (now) => (v) => {
  if (typeof v !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:00:00Z$/.test(v)) return false;
  const at = Date.parse(v);
  // A day or an hour that doesn't exist reads as another one, or as none.
  if (Number.isNaN(at) || new Date(at).toISOString() !== v.replace("Z", ".000Z")) return false;
  return at >= now - OLDEST && at <= now + NEWEST;
};

/** `value`'s fields when each is in `fields` and passes its check there, else null. */
function checked(value, fields, optional = false) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  if (Object.keys(value).some((k) => !Object.hasOwn(fields, k))) return null;
  const out = {};
  for (const [name, ok] of Object.entries(fields)) {
    if (!Object.hasOwn(value, name)) {
      if (optional) continue;
      return null;
    }
    if (!ok(value[name])) return null;
    out[name] = value[name];
  }
  return out;
}

/** The events of `body` as PostHog takes them; null when anything in it isn't on the lists. */
export function forPostHog(body, now) {
  const batch = checked(body, BATCH);
  if (!batch) return null;
  const { source, id, app, os, chip } = batch;
  const out = [];
  for (const one of batch.events) {
    if (typeof one !== "object" || one === null || !Object.hasOwn(one, "event")) return null;
    const { event, at, ...rest } = one;
    if (typeof event !== "string" || !Object.hasOwn(EVENTS[source], event) || !time(now)(at)) return null;
    const own = checked(rest, EVENTS[source][event], OPTIONAL.has(event));
    if (!own) return null;
    out.push({
      event,
      distinct_id: id,
      timestamp: at,
      // No profile for the id, and no place looked up from the address this comes from, which is Cloudflare's.
      properties: { source, app, os, chip, ...own, $process_person_profile: false, $geoip_disable: true },
    });
  }
  return out;
}

const unavailable = () => json(503, { ok: false, error: "unavailable" }, { "retry-after": "60" });
// The app drops a batch answered this way, since sending it again can't help.
const refused = () => json(400, { ok: false, error: "not_on_the_list" });

export async function handleAppEvents(request, env, now = Date.now()) {
  if (request.method !== "POST") return json(405, { ok: false, error: "method_not_allowed" }, { allow: "POST" });
  // Open to anyone, so without its limit it takes nothing; the app keeps the batch and tries again.
  if (!env.POSTHOG_PROJECT_KEY || !env.APP_EVENTS_RL) return unavailable();
  try {
    const { error } = await gate(request, env, "app-events:", "APP_EVENTS_RL");
    if (error) return error;
  } catch (err) {
    console.error("app events rate limit unavailable:", err?.message ?? err);
    return unavailable();
  }
  const bytes = await readBounded(request, MAX_BODY);
  if (!bytes) return refused();
  let body;
  try { body = JSON.parse(new TextDecoder().decode(bytes)); } catch { return refused(); }
  const batch = forPostHog(body, now);
  if (!batch) return refused();
  try {
    const res = await fetch(POSTHOG_BATCH, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ api_key: env.POSTHOG_PROJECT_KEY, batch }),
      redirect: "manual",
      signal: AbortSignal.timeout(POSTHOG_TIMEOUT),
    });
    await res.body?.cancel();
    if (res.ok) return json(202, { ok: true });
    console.error("app events: PostHog answered", res.status);
  } catch (err) {
    console.error("app events: PostHog unreachable:", err?.name ?? "error");
  }
  return unavailable();
}
