# Release visuals shared by the changelog and email

`public/release-visuals/VERSION.json` is the shared section/bullet content. Each
section has `title` and `bullets` (and, through v0.1.34, a `key` nothing reads). Each bullet
has plain `text` and `demo` (null, or an image with its demo `id`). Images have
`src`, `alt`, `width`, and `height`; paths are rooted at `/release-visuals/APP_SHA/`.
Images are PNGs captured at 4x resolution (2x through v0.1.34). Email shows each one the full
width of the column, above its bullet, linking to the release's visual changelog.

Exports up to v0.1.34 also have a `banner` in some sections: a drawing for the section, which
email no longer shows. Its files stay, because emails already sent load them from here.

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

The exporter runs the app's `releaseNotes` (with the tag) and `demo`
functions, uses `prefers-reduced-motion: reduce` (the scene's own `--still` frame), and
writes one still per demo. A bullet whose release has its own capture
(`releaseCaptures.ts` in the app, bundled only in that release's checkout) gets that
capture as the app draws it, in place of the animated demo, so export from the app
at the release's tag. Missing exports retain the existing email
entry cards after a one-hour grace period for the static export deployment. The initial v0.1.10 export uses that version's annotated
`dev/whatsNewFixture.ts` notes and all 13 app scenes. v0.1.28 is exported from the app
at its tag (`8e6bedd`), with the release's own captures for its eight marked bullets.

The exporter checks its result with `showsEveryPicture`, next to the loader, and writes no JSON
that email would turn down or leave a picture out of.

After exporting, add the release to `src/release-changes.js`: for each pictured item, the changes on
/changelog that tell of the same feature, or an empty list. /changelog then shows them inside the item
instead of again as entries below the release. A test fails until every pictured item is listed.

`src/release-visuals.js` loads the shared JSON via the Worker ASSETS binding.
`src/release-mail.js` consumes the sections for both HTML and plain text. The
existing unsubscribe headers and persisted/frozen retry message remain intact.
The exporter and tests never send real email or enable release delivery.

Verification: `YOKE_SKIP_DRIFT=1 node --test test/*.test.mjs` (same exclusion as
PR CI). `test/release-visuals.test.mjs` covers the shared content, email-safe
markup, PNG existence, unexported fallback, and delivery through a fake sender.
