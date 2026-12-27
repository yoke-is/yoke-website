// Shared release content exported from the app's What's new scenes. Email uses PNGs;
// the changelog can use the same section/bullet metadata to open its live demos.
export async function loadReleaseVisuals(env, tag) {
  if (!env.ASSETS || !/^v\d+(?:\.\d+)*$/.test(tag)) return null;
  try {
    const response = await env.ASSETS.fetch(new Request(`https://yoke.is/release-visuals/${tag}.json`));
    if (!response.ok) return null;
    const data = await response.json();
    return validVisuals(data, tag) ? data : null;
  } catch {
    // An unexported release still has the ordinary changelog email.
    return null;
  }
}

// v0.1.10's export is line drawings and mock-ups, made before the app exported screenshots.
const DRAWN = new Set(["v0.1.10"]);

/** An export's items that have a screenshot, for /changelog: `{ id, text, picture }`, in the notes' order. */
export function picturedItems(data) {
  if (!data || DRAWN.has(data.tag)) return [];
  return data.sections.flatMap((s) => s.bullets).map((b) => ({ id: b.demo?.id, text: b.text, picture: stillImage(b.demo) })).filter((i) => i.picture);
}

/** Whether email can use an export. Email leaves out a picture it can't show, and keeps the rest. */
function validVisuals(data, tag) {
  return data.tag === tag && Array.isArray(data.sections) && data.sections.length > 0 && data.sections.every((s) =>
    typeof s.title === "string" && Array.isArray(s.bullets) && s.bullets.every((b) => typeof b.text === "string"));
}

/** Whether email would show every picture of an export: the exporter's check on what it writes. */
export function showsEveryPicture(data, tag) {
  return validVisuals(data, tag) && data.sections.every((s) => s.bullets.every((b) => !b.demo || !!stillImage(b.demo)));
}

/** Only the export's immutable, same-site PNG stills are shown, and nothing else an export says about one. */
export function stillImage(asset) {
  if (!asset || !/^\/release-visuals\/[a-f0-9]{40}\/demo-[a-z0-9-]+\.png$/.test(asset.src)) return null;
  if (![asset.width, asset.height].every((n) => Number.isInteger(n) && n > 0 && n <= 2000)) return null;
  return { src: asset.src, width: asset.width, height: asset.height, alt: String(asset.alt ?? "") };
}
