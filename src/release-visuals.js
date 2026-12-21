// Shared release content exported from the app's What's new scenes. Email uses PNGs;
// the changelog can use the same section/bullet metadata to open its live demos.
export async function loadReleaseVisuals(env, tag) {
  if (!env.ASSETS || !/^v\d+(?:\.\d+)*$/.test(tag)) return null;
  try {
    const response = await env.ASSETS.fetch(new Request(`https://yoke.is/release-visuals/${tag}.json`));
    if (!response.ok) return null;
    const data = await response.json();
    const valid = data.tag === tag && Array.isArray(data.sections) && data.sections.length > 0 && data.sections.every((s) =>
      typeof s.key === "string" && typeof s.title === "string" && Array.isArray(s.bullets) && s.bullets.every((b) => typeof b.text === "string"));
    return valid ? data : null;
  } catch {
    // An unexported release still has the ordinary changelog email.
    return null;
  }
}

/** Only the export's immutable, same-site stills (PNG demos, PNG or JPEG banners) may become email image URLs. */
export function stillImage(asset) {
  if (!asset || !/^\/release-visuals\/[a-f0-9]{40}\/(?:demo-[a-z0-9-]+\.png|banner-[a-z0-9-]+\.(?:png|jpg))$/.test(asset.src)) return null;
  if (![asset.width, asset.height].every((n) => Number.isInteger(n) && n > 0 && n <= 2000)) return null;
  return { ...asset, alt: String(asset.alt ?? "") };
}
