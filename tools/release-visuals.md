# Release visuals shared by the changelog and email

`public/release-visuals/VERSION.json` is the shared section/bullet content. Each
section has `key`, `title`, `banner` (an image or null), and `bullets`. Each bullet
has plain `text` and `demo` (null, or an image with its demo `id`). Images have
`src`, `alt`, `width`, and `height`; paths are rooted at `/release-visuals/APP_SHA/`.
Images are captured at 2x resolution: demos as PNG, banners (drawings a full email column
wide) as JPEG, about a tenth of the PNG's weight. Email displays stills linking to the
release's visual changelog; the page can use each demo ID to show its live scene.

Export from a **clean, owned app checkout** at the commit whose scenes should be
shared. Start that checkout's Vite dev mock on a free port. Supply the release's
annotated What's new Markdown (`###` sections and `<!-- demo:ID -->` comments),
not commit-derived summaries. A release tag is explicit; never infer one from an
Atom edit date or silently replace an already exported release.

```sh
YOKE_APP_DIR=/path/to/owned/app \
YOKE_APP_URL=http://127.0.0.1:PORT \
PLAYWRIGHT_MODULE=/path/to/playwright-core/index.mjs \
CHROME=/path/to/headless-capable/chrome \
node tools/export-release-visuals.mjs v0.1.11 /path/to/notes.md
```

The exporter runs the app's `releaseNotes` (with the tag), `demo` and `sectionBanner`
functions, uses `prefers-reduced-motion: reduce` (the scene's own `--still` frame), and
writes one still per demo. A bullet whose release has its own capture
(`releaseCaptures.ts` in the app, bundled only in that release's checkout) gets that
capture as the app draws it, in place of the animated demo, so export from the app
at the release's tag. It exports section banners only when the app actually supplies
them. Missing banners remain null; missing exports retain the existing email
entry cards after a one-hour grace period for the static export deployment. The initial v0.1.10 export uses that version's annotated
`dev/whatsNewFixture.ts` notes and all 13 app scenes. Its source supplied no banners
because the banner style had not been chosen then. v0.1.28 is exported from the app
at its tag (`8e6bedd`), with section artwork for every section and the release's
own captures for its eight marked bullets.

`src/release-visuals.js` loads the shared JSON via the Worker ASSETS binding.
`src/release-mail.js` consumes the sections for both HTML and plain text. The
existing unsubscribe headers and persisted/frozen retry message remain intact.
The exporter and tests never send real email or enable release delivery.

Verification: `YOKE_SKIP_DRIFT=1 node --test test/*.test.mjs` (same exclusion as
PR CI). `test/release-visuals.test.mjs` covers the shared content, email-safe
markup, PNG existence, unexported fallback, and delivery through a fake sender.
