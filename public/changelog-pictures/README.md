# Changelog pictures

Screenshots of Yoke shown above the entries they picture on /changelog. `src/changelog-pictures.js`
says which entry titles each one goes with, and gives its size and description.

They are the app's own release captures (yoke-is/yoke, `src/assets/whats-new/release/` at the release's
tag), taken from its mock page with made-up people and projects, never from anyone's real Yoke.

To add one:

1. Take the PNG and its description from that release's `captures.json`. It should be 16:9 and at least
   760 pixels wide, the width an entry shows it at.
2. Convert it: `cwebp -q 86 -m 6 -resize 1800 0 NAME.png -o NAME.webp` (leave `-resize` out for one
   narrower than 1800 pixels).
3. Add its row to `src/changelog-pictures.js`, above any broader row that would match the same titles.
   A test fails for a file with no row, a row with no file, and a size that isn't the file's own.
