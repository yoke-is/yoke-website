// GitHub REST errors name their cause in the JSON body's message: a rate limit ("API rate limit exceeded
// for <ip>") and a missing User-Agent both arrive as 403, so the status alone can't tell them apart.
export async function githubError(what, res) {
  let message = "";
  try { message = String((await res.json()).message || ""); } catch { /* not JSON */ }
  const left = res.headers.get("x-ratelimit-remaining");
  const limit = res.headers.get("x-ratelimit-limit");
  const parts = [message.slice(0, 120), left != null && limit != null && `${left} of ${limit} API calls left`].filter(Boolean);
  return new Error(`${what}: HTTP ${res.status}${parts.length ? ` (${parts.join("; ")})` : ""}`);
}
