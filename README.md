# yoke.is

The website for [Yoke](https://github.com/yoke-is/yoke), the open-source multiplayer software factory, where a team of people and a swarm of agents work together.

This is the code https://yoke.is runs. Each deploy takes the newest commit on this repository's `main`, once its tests have passed, and adds our deployment's private settings, such as account and database ids. Pull requests are welcome here. Their commits carry no task ids, such as a `Bead:` line: a task in our own tracker names its pull request instead. Merging one doesn't deploy it: a maintainer starts the deploy, and the change shows up on yoke.is then.

A change to `wrangler.toml` (a binding, variable, rate limit, route or schedule) needs a maintainer to make the same change in our deployment settings first. Until they do, every deploy is refused, so say in the pull request that it changes them. Only `compatibility_date` and `run_worker_first` can change without that.

## What's here

Plain static files in `public/`, served by a [Cloudflare Worker with static assets](https://developers.cloudflare.com/workers/static-assets/). There is no build step and no framework, and the site loads no third-party fonts, scripts or CDNs: the CSP is `'self'` only, except on `/admin`, the support queue page for the customer success group, and `/support/mine`, where a signed-in person sees their own tickets, which load Clerk's script from the trusted issuer to sign in. `src/worker.js` handles what isn't a static file: the sign-up, changelog, ticket and admin APIs under `/api/*`, the `/ph/*` proxy for visitor stats, `/blog`, `/changelog`, `/contributors`, `/join/*` invite links and the `/app-images/*` screenshots.

```
public/         the pages, styles, scripts and images (index.html, features.html, docs/, blog/, ...)
src/            the Worker: worker.js routes requests to the other modules
migrations/     the D1 (SQLite) schema
test/           node --test test/*.test.mjs, with no dependencies to install
tools/          generators: blog.mjs (blog/*.md to public/blog), llms.mjs (llms.txt and the .md copies),
                handbook.mjs (the Handbook's index and its links between chapters),
                principles.mjs (the design principles' pages, and the pills on /features that open them),
                app-ui.mjs (public/app-ui.css from the Yoke app), og.html, and screenshot scripts
analytics/      a page of its own for a project's members, not part of this Worker ("The analytics page", below)
blog/           sources of the blog posts kept as files; other posts live in the database (src/blog-posts.js)
wrangler.toml   the Worker's settings: route, D1 binding, rate limits, variables and schedules
```

## Run it

You need Node 22 or newer. Chrome or Chromium is needed only for the browser tests.

```sh
npx wrangler@4 dev --port 8788                   # the site and its Worker at http://127.0.0.1:8788
YOKE_SKIP_DRIFT=1 node --test test/*.test.mjs    # the tests, as the Test workflow runs them
node --test test/*.test.mjs                      # also the app-drift checks
```

Start with `YOKE_SKIP_DRIFT=1`. The app-drift checks rebuild `public/app-ui.css` from the Yoke app's latest release over the network, so they fail whenever the app's CSS has changed since the copy here was made, whatever you changed on the site.

Any static file server also shows the pages (`python3 -m http.server -d public`), but only Wrangler applies `public/_headers` and runs the Worker.

The generated files are committed. After you edit their sources, rebuild them with `node tools/blog.mjs`, `node tools/principles.mjs` (before `llms.mjs`, which copies the pills it writes), `node tools/handbook.mjs` (also before `llms.mjs`), `node tools/llms.mjs` or `node tools/app-ui.mjs` (`YOKE_APP_DIR=../yoke` reads a local checkout of the app). The tests fail when a generated file is out of date.

## Host your own copy

1. With a Cloudflare account, create the database with `npx wrangler@4 d1 create yoke-waitlist`. Put its id in `database_id` in `wrangler.toml`, and apply the schema with `npx wrangler@4 d1 migrations apply yoke-waitlist --remote`.
2. In `wrangler.toml`, change `routes` to your own domain (or set `workers_dev = true` and remove `routes`). Also change `MAIL_FROM`, `SUPPORT_NOTIFY` and `WEB_JOIN_RELAY`, and set `DIGEST_TO` and `POSTHOG_PROJECT_ID` if you want the daily stats email.
3. Add the secrets with `npx wrangler@4 secret put NAME`. Only `IP_SALT` (any long random string) is required. Each optional one turns on a feature: `RESEND_API_KEY` sends email, `ADMIN_TOKEN` opens the `/api/admin/*` routes, `POSTHOG_API_KEY` adds visitor numbers to the daily email, and `CHANGELOG_TOKEN` lets the app's CI post changelog entries. The X and LinkedIn keys are listed at the end of `wrangler.toml`. Without them, posts to those sites are only logged, never sent.
4. Signed-in support (tickets tied to an account, the customer success group under `/api/support/*`) asks Yoke's relay who is signed in, through the `IDENTITY` service binding in `wrangler.toml`; it needs a deployed relay in the same Cloudflare account, and `TRUSTED_ISSUERS` naming your Clerk instance. Without them, leave the binding out: those routes answer 503 and tickets made signed out work as before. Members work every ticket at `/admin` (the API is `/api/support/queue` and `/api/support/tickets/:id`). Anyone signed in sees their own tickets and each one's status at `/support/mine` (`/api/support/my-tickets`): those made from their account, and those made signed out to an address Clerk verified as theirs, marked as opened without signing in since anyone could have typed it, never another account's; a ticket's secret link still opens it signed out. The app's Inbox reads `/api/support/ticket-updates`: for a member, every ticket waiting on support; for anyone signed in, support's newest reply in the last 30 days on each of the 500 tickets made from their account that changed most recently, the newest 100 of each. Anyone signed in can write to a member of the group from the app (`/api/support/messages`, `src/support-dm.js`): the site stores those conversations as sent and can read them, with limits per account. A conversation with no message for a year is deleted with its messages. A member's blocks are kept until the member unblocks or is removed; after that year, while a block stands, the messages are deleted but the conversation's record (the blocked person's account id and name, and its dates) is kept, so the member can still unblock them. Removing a member from the group deletes every conversation with them, the writers' messages included, and their blocks. Add or remove a member of the group with `node tools/cs-member.mjs` (it reads `ADMIN_TOKEN` and `CLERK_SECRET_KEY` from the environment).
5. Visitor stats use PostHog through the Worker's `/ph` proxy, with no cookies and no storage in the browser. Unique visitors are counted by an id made for one day from the visitor's address and browser name (`src/visitor.js`); the secret behind it is deleted when the day ends. Put your own project token in `public/analytics.js`, or remove that file's `<script>` tags to turn stats off.
6. Deploy with `npx wrangler@4 deploy`.

Yoke's apps can send anonymous usage events and crash reports through the site too (below). That is off until `POSTHOG_PROJECT_KEY` in `wrangler.toml` holds your project token.

A few links are still fixed to `https://yoke.is` in the code: the `SITE` constants in `src/tickets.js` (the support thread links in ticket emails) and `src/logs.js` (log links), `src/changelog-mail.js`, `src/blog-mail.js`, `src/release-mail.js`, `src/changelog.js` and `src/changelog-x.js` (links in emails, posts and the changelog page), the release-visuals address in `src/release-visuals.js`, the trusted invite origins in `src/join.js`, and `SITE_ORIGIN` in `src/identity.js` (the page origin browser sign-ins are pinned to). Change them to your own address.

The `Test` workflow in `.github/workflows/test.yml` runs the tests on every pull request. It doesn't deploy anything.

## The analytics page

`analytics/` is a small Worker of its own that shows a project's members how many people visit yoke.is and install and use Yoke for Mac. It reads PostHog on the server and sends the browser a finished page with no script, so the key and the queries never leave the Worker. `/totals.json` on the same address has the same totals for a program to read. Deploying the site doesn't deploy it.

Yoke builds it with the Wrangler installed in its folder, so install that first, from the repository's root: `npm install --no-save --prefix analytics wrangler@4`. Then add the `analytics` folder as a product in Yoke, save two keys under **Keys**, and deploy:

- `POSTHOG_READ_KEY`: a personal PostHog key with `query:read` and nothing else.
- `POSTHOG_PROJECT_ID`: the number of the project the site and the apps send to.

**Keep the page Private.** Yoke lets in only members then, before the Worker runs. The Worker has no sign-in of its own, so if the page is made Public anyone can read the numbers.

Any number of Macs under 5 shows as "fewer than 5", and a part PostHog can't answer says so instead of showing zero. `test/analytics-page.test.mjs` tests it with made-up answers.

## Usage events from the apps

`POST /ph/app` takes one batch of anonymous usage events from Yoke for Mac or iPhone, checks it, and passes it on to PostHog (`src/app-events.js`). PostHog sees the site's address, never the person's, and the site stores nothing.

```json
{
  "v": 1, "source": "mac", "id": "5f0c1b7e-3a52-4c1d-9e0b-2d6f8a714c90", "app": "0.1.36", "os": "27", "chip": "arm64",
  "events": [
    { "event": "app_updated", "at": "2026-12-24T17:00:00Z", "from": "0.1.35" },
    { "event": "app_feature_used", "at": "2026-12-24T17:00:00Z", "feature": "message_sent", "count": 14 }
  ]
}
```

- Every event, field and value has to be on the lists in `src/app-events.js`. `id` is a random version 4 UUID made for that install, in lower case. `at` is on the hour, at most 8 days old and at most a day ahead.
- `feature` is one of `FEATURES` there, a list for each app. To count something new, add its word and deploy the site before the app sends it: until then one new word gets the whole batch refused.
- A crash of Yoke for Mac comes as a batch of its own, with one `app_crash` event and an `id` made for that report alone (below). The app sends each one at a random time, apart from its counts and from other reports: PostHog stores when an event arrives, so ones sent together could be matched. `at` is noon UTC of its day.
- A batch holds at most 300 events and 64 KiB. An app with more sends it in parts.
- `202 {"ok": true}`: PostHog has the batch.
- `400 {"ok": false, "error": "not_on_the_list"}`: the whole batch was refused and nothing was passed on. The app drops it.
- `429` (more than 20 batches a minute from one address) and `503` (no token, no rate limiter, or PostHog didn't take it): the app keeps the batch and tries again later.

A crash report, with every field it needs:

```json
{
  "v": 1, "source": "mac", "id": "5b0c9f0e-3d5a-4c7e-9a41-0f6d2b8e7c13", "app": "0.1.57", "os": "27", "chip": "arm64",
  "events": [{
    "event": "app_crash", "at": "2027-01-12T12:00:00Z", "kind": "panic", "ended_app": true, "main_thread": false,
    "macos": "27.3.1", "model": "Mac16,11", "build": "9E87C022-64DD-3028-81A4-D0AA2027218B",
    "stack": [18350212, 18349004, 9120448, 771320], "test": false
  }]
}
```

- `kind` is `panic`, `segv`, `bus`, `ill`, `trap`, `fpe` or `abrt`. `build` is the program's build id in capitals, as `dwarfdump --uuid` prints it.
- `stack` holds at most 64 positions in Yoke's own program, in bytes from its start, the crash first; it may be empty. Each is a return address: PostHog looks up the byte before it, so an app that has the exact address of a fault adds 1.
- `model` has to start with one of the names Apple uses, listed in `src/app-events.js`. If Apple makes a new one, add it there first.
- It goes to PostHog as an `$exception` event (`exception` in `src/app-events.js`), where the symbol file uploaded for that `build` turns the positions into names.

## Log links

The Yoke app's Copy logs can put the log text it cleaned on the Mac behind a secret link, so a coding agent can read it with a plain GET (`src/logs.js`, table `logs` in `migrations/0018_logs.sql`).

- Making new links is off until the Worker secret `LOG_LINKS` is `on` (`npx wrangler@4 secret put LOG_LINKS`); until then `POST /api/logs` answers `not_available_yet` (503). Any other value turns it off again, without deploying code. Reading and deleting links work either way.
- `POST /api/logs` with `{"text": "..."}` (at most 64 KiB) and `Authorization: Bearer <a Yoke sign-in>` answers `{"ok": true, "url": "https://yoke.is/logs/<token>", "delete_token": "...", "expires_at": "..."}`. The sign-in is checked as for signed-in support, so it needs the `IDENTITY` binding and `TRUSTED_ISSUERS`. Errors: `text_required` and `invalid_json` (400), `sign_in_required` (401), `account_not_allowed` (403, an account Clerk has banned, locked or deleted), `forbidden` (403, a page on another site), `method_not_allowed` (405), `too_large` (413), `json_required` (415), `too_many_links` (429, past 10 live links from one account), `rate_limited` (429), `links_full` (503, once the site stores 2,000 links in all), `unavailable` (503).
- `GET /logs/<token>` serves the text as `text/plain`, marked `noindex` and `no-store`. A link that expired, was deleted, or never existed gets the same 404.
- `DELETE /logs/<token>` with `Authorization: Bearer <delete_token>` deletes it at once.
- Recoverable uploads use `POST /api/log-uploads`, with the same sign-in, limits and switch as `POST /api/logs`, and with `delete_hash` beside `text`: lowercase SHA-256 hex of `yoke-logs-delete:<delete_token>`, where the Mac saves its random 24-byte token before POST. The response omits `delete_token`. Missing or invalid hashes give `bad_delete_hash` (400). Existing clients and per-link deletion keep working; the new route prevents older servers from silently ignoring the hash.
- Even without the response URL, `DELETE /api/log-uploads` with `Authorization: Bearer <delete_token>` and no sign-in deletes every row matching its hash. It returns 200 when none remain, including if none were uploaded, and works while new links are off. A cancellation keeps only the delete hash for seven days, so a delayed POST cannot recreate the deleted upload and answers `upload_cancelled` (409); at most 2,000 receipts are retained, with rate-limited deletes. If the receipt store is full, the stored text is still deleted, but the answer is 503 and the app retains its capability for retry. The scheduled purge removes expired receipts.
- Apply migration `0026_log_upload_cancellations.sql` before deploying this code: making any link and the scheduled purge read its table too.

An admin can act on links, with `Authorization: Bearer <ADMIN_TOKEN>` on `/api/admin/logs`:

- `GET` lists every account that stores links, with how many, their size and when.
- `POST` with the JSON body `{"url": "https://yoke.is/logs/<token>"}` says which account made that link, and leaves it.
- `DELETE` with the same body removes that link; `{"issuer": "...", "user": "user_..."}` removes all of an account's; `{"unowned": true}` removes those made before links had owners.

For a reported link: `POST` it to learn the account, ban the account in Clerk, `DELETE` the account's links, and `DELETE` them once more a minute later, in case one was being made during the ban (`not_found` then means none was). A link its maker already deleted, or that expired, no longer says whose it was. `SUPPORT_NOTIFY` gets a mail once a day while links take half or more of their room, and another once it is full.

The site keeps only the text encrypted under a key derived from the token, a hash of the delete token, the account that made the link (its sign-in issuer and user id), and the two times. The row's id is derived from the token under its own label, so the database alone can't open the text. Expired rows are already unreadable, and the Worker's scheduled runs delete them.

## License

MIT, the same as Yoke itself: see `LICENSE`. Bundled third-party icons and libraries keep their own licenses, listed in `LICENSES/`, the `NOTICE-*` files and `public/vendor/posthog-LICENSE.txt`.
