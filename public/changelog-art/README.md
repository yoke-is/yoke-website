# Blog artwork

Drawings for blog posts. /changelog and release emails show screenshots of Yoke instead
(`public/changelog-pictures/`), never drawings.

## Anatomy self-check (required)

Image generators draw extra or missing arms, hands and fingers. The v0.1.16 Chat drawing shipped with
a third hand reaching in from the bottom edge. No drawing ships until it passes this check, which
`anatomy-checks.json` records against the image's SHA-256. A test fails for any shipped drawing
that has no clean check for its exact bytes, so a replaced drawing needs a fresh check.

1. **Prompt for it.** End every figure prompt with: "Exactly N people. Each person has exactly two
   arms and two hands, and every visible hand connects through a continuous forearm and sleeve to its
   own shoulder. No hand enters from the frame edge, no floating or disembodied hands, no third arm,
   five natural fingers per hand, no duplicated faces." Say where each hand is (on the chin, pointing
   at the card, flat on the table), so no hand is left for the generator to invent. Keep hands close to
   their owner's body and away from the bottom edge: an arm reaching across the lower frame reads as a
   stray hand even when it's attached.
2. **Look at the full-size output.** For each person, trace every visible hand back along its arm to
   a shoulder; tracing, not counting, is the check (two hands per person can still include a stray one). Count arms, hands and fingers. Check faces, eyes and ears, and that no limb is fused
   with furniture or another person.
3. **Reject and redraw** anything that fails: a hand whose arm you can't follow, more than two arms,
   an extra or missing finger, a doubled face. Don't crop or paint over a flaw; generate again, up to
   six tries, then change the composition (fewer people, hands in simpler places).
4. **Record it** in `anatomy-checks.json`: file, `sha256`, the date, who checked, what you counted
   (`figures`, e.g. "2 people; each 2 arms, 2 hands; all hands traced to shoulders") and
   `verdict: "clean"`.

## Blog: Pulling together

`pulling-together.webp` is the approved hero for “Why I'm Building Yoke”. Generated
with OpenAI built-in imagegen on 2026-12-14; selected by DROdio from three options.
An earlier changelog drawing was supplied as a style reference only. The composition and fictional
person and robot are original; no real people, logos or text were requested.
The person and agent pull a cart of building blocks with a shared wooden yoke.
The original 1672×941 PNG was converted with `cwebp -q 85` without resizing or cropping.

Prompt: Create an original landscape 16:9 blog hero illustration. Supplied drawing
is STYLE REFERENCE ONLY: soft realistic graphite pencil shading, warm ivory textured
paper, fine hair and fabric detail, dimensional forms, erased highlights, calm mood,
airy fading edges. Entirely new invented subjects. Composition ONE: full body
three-quarter side view of one fictional ordinary human maker and one friendly
practical humanoid agent robot walking side by side toward the right, equally
pulling a small wooden cart containing simple unmarked building blocks. A single
beautiful wooden ox yoke stretches horizontally in front of them at waist height;
both hold its respective ends in their hands, clearly using it as a shared pulling
bar, NOT around their necks. Their strides and effort are coordinated and relaxed.
The wooden shared bar is the visual focus. Generous negative space around complete
figures and cart; all anatomy in frame. Realistic pencil drawing, not cartoon,
not 3D or photo. Neutral graphite on warm ivory, no color. No text, letters,
numbers, logos, watermark, real people or likenesses.

`pulling-together.jpg` is a JPEG companion for Open Graph and Twitter previews
only, encoded from the same original PNG with `sips -s format jpeg -s formatOptions 85`.
The post hero and RSS retain the WebP. Blog artwork uses a matching `.jpg` sibling
for social previews; the build checks that it exists and reads hero dimensions
from the WebP header rather than assuming an aspect ratio.
