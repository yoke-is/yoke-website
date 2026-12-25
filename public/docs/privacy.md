# Privacy

Yoke for Mac keeps your projects, chats and voice on your own Macs. When you share a project from your Mac in a [room](https://yoke.is/docs/multiplayer), its chat also goes through Yoke's server (the relay), encrypted so the server can't read it. Yoke's server can read the messages in a project [hosted on yoke.is](https://yoke.is/docs/privacy#hosted), and the problem reports and messages you send Yoke's support team.

## What stays on your Mac

*For newcomers:*

- **Your voice.** Speech is turned into text on your Mac, and the audio isn't sent anywhere.
- **Your chats and projects.** They're saved as plain files on your Mac, except for a project [hosted on yoke.is](https://yoke.is/docs/privacy#hosted), which is kept on Yoke's server. In a project you share from your Mac in a [room](https://yoke.is/docs/multiplayer), Yoke's relay also keeps the latest messages for up to a day, locked so only the room can read them ([how](https://yoke.is/docs/privacy#rooms)). You need a Yoke sign-in for rooms and for credits, which Memory uses, and to write to Yoke with **Create ticket** or **Send DM** in Help.
- **Your Library.** The files, text, links and recordings in a project's [Library](https://yoke.is/docs/chat-and-board#library) are kept on the Mac that hosts it. People you invite and let in can see them: the relay passes them along locked and keeps no copy. An Admin you let in can also see the project's People and what your Memory found in its chat, locked the same way; your saved memories stay with you. When the Owner chooses **Find memories**, Yoke sends the item's text to Sparkle.
- **Your choice to share usage.** Since v0.1.36, Yoke counts which features you use unless you turn that off, and counts nothing until it has shown you a note saying what it sends ([what it sends](https://yoke.is/docs/privacy#usage)). It sends how many tokens you use only if you turn on the Builder Index ([what it sends](https://yoke.is/docs/privacy#network)).
- **Keys stay in your Mac's Keychain.** Your agents use their own sign-ins. If you sign in to more Claude accounts in Add agents, they're kept in your Mac's Keychain, never in Yoke's files. Memory's Sparkle key lasts two minutes and is held only in memory. If credits aren't available and you saved a Sparkle key in an earlier version, Memory uses that key from the Keychain instead, and says so; it never does while AI Enabled is off.

*For builders:*

Chat history, projects and settings are plain JSON files in `~/Library/Application Support/is.yoke.app/`, and each project's Library is a folder of ordinary files there. Voice is transcribed on-device and the audio isn't sent anywhere. There's no crash reporting in the app, and you can turn usage counts off ([what they send](https://yoke.is/docs/privacy#usage)). Agents authenticate with their own CLIs. Sign-in to Yoke (Clerk, in your browser) is needed for credits, and so for Memory, for rooms ([what it shares](https://yoke.is/docs/privacy#sign-in)), and to write to Yoke with **Create ticket** or **Send DM** in Help; its refresh token lives in the Keychain. Extra Claude accounts' tokens are in the Keychain too, as is a Sparkle key saved by an earlier version until you remove it in Settings.

*For engineers:*

App support (`~/Library/Application Support/is.yoke.app/`): `projects.json`, `config.json` (tool paths, your name), `agents.json` (display names), `owners.json` (whose agent each one is, with past owners), `project-actions.json` (the undo log), `memory/<project>.json` (what Sparkle found), `library/<project>/` (the Library's list and files), `bots.json`, `deploys.jsonl` (each deploy, rollback and takedown), `threads/<project>.jsonl`, `rooms/<project>.json` (room keys), `guest.json`, `support-tickets.json` (each ticket made with **Create ticket** in Help: its number, subject, private link and when you made it), `usage.json` (your choice about [anonymous usage](https://yoke.is/docs/privacy#usage), and with it on the install's random id and the counts not sent yet), `usage-sent.jsonl` (the counts that were sent), `mode`, `voice-models/`. UI preferences are in WebView localStorage. Agent replies are written to `~/.yoke/replies/` on the agent’s Mac and moved to `shown/` once displayed. No analytics or crash-reporting dependency in `package.json` or `Cargo.toml`: the [usage counts](https://yoke.is/docs/privacy#usage) are Yoke's own code. Yoke never reads Plow's `agent.env` credential.

## What leaves your Mac

*For newcomers and builders:*

- Update checks, to GitHub, where Yoke is published.
- A one-time download of the speech engine the first time you use voice.
- A problem report, to Yoke's support team at yoke.is, only when you press **Send report** in **Report a problem** or **File** on a ticket Help wrote: your email address, the subject, the message, your Yoke version and, unless you untick them, diagnostics with Yoke's recent log ([what goes and how long it's kept](https://yoke.is/docs/privacy#support)).
- A ticket you make with **Create ticket** in Help, to Yoke's support team at yoke.is: your Yoke sign-in, your message and your Yoke version, and later your answers on that ticket ([what yoke.is keeps](https://yoke.is/docs/privacy#support)).
- Connections to your own other Macs, if you add a [remote project](https://yoke.is/docs/projects#remote).
- Encrypted room messages, the project's tasks, and Library items the people you invite open or add, only if you use [multiplayer](https://yoke.is/docs/multiplayer).
- What you write in a project [hosted on yoke.is](https://yoke.is/docs/privacy#hosted), to Yoke's server, which can read it.
- Your Yoke sign-in, when you use rooms or credits, or write to Yoke with **Create ticket** or **Send DM** in Help.
- While you're signed in, a check about every 30 seconds for messages from Yoke's support team, to yoke.is, carrying your sign-in, and the messages you write to that team in the app. Now and then Yoke also asks who is on that team, with your sign-in.
- While **Settings** is open and you're signed in, a request for your credit balance to Yoke's relay, carrying your sign-in ([credits](https://yoke.is/docs/chat-and-board#credits)).
- New lines from a project's latest 300 chat lines (with who said each), including your agents' conversations with each other: their requests, final replies, tickets and reports, at most 100 of the 300, never progress or roster notes. Since v0.1.30 that also includes new lines from your agents' terminal sessions, read when someone opens Memory, with words that look like keys or tokens hidden first; that check can miss some. They're sent once to its live conversation at [Sparkle](https://sparkle.ai) when someone opens Memory, only for projects you turn on in **Settings → Memory**. For a project you turned on before v0.1.15, the agents' conversations go only after you press **Send agent conversations too** in Memory; until then its chat goes without them. For a project you turned on before v0.1.30, the terminal sessions go only after you press **Send terminal sessions too** (or the other button, if Memory asks for both at once); until then they aren't read. Each request uses a two-minute key that Yoke's service issues against your credits, or, when credits aren't available and AI Enabled is on, a Sparkle key you saved in an earlier version. Yoke's service receives usage counts, never the chat. Even with a saved key, Yoke first asks its service for credits, sending the seconds needed and your sign-in, and uses your key only when that fails. Sparkle keeps what it's sent.
- Since v0.1.36, unless you turn off anonymous usage: which features you use and how often, with a random id for this install, to yoke.is, which passes it to PostHog without your network address, about every hour while Yoke runs. [Everything it sends](https://yoke.is/docs/privacy#usage).
- Only if you turn on **Settings → Integrations → Builder Index** (off by default) and save a username and API key: about every two hours, your username, an id for this Mac, and the input, output and cached tokens your Claude Code and Codex accounts used on each of the last 7 days, per model, to the Builder Index at `tokenmaxxing.odio.dev` (the site you visit is aiworthusing.com). Never a prompt, a reply, a folder or a file name. Turning it off stops new reports; what was already sent stays there. The API key is kept in your Mac's Keychain.
- When a reply is read aloud, its length in characters and your sign-in, to Yoke's relay, to charge your credits. The reply's text stays on your Mac unless you turn on **Use Google natural voice** in **Settings → Read aloud**: then the relay passes Google the text being read, after Yoke takes out code blocks and text that looks like a secret. A web address that chat recognizes is sent as just its site's name; one it doesn't recognize is sent as it is.
- When you turn on **Away** in the toolbar, new agent feedback for you, with its screenshots, copied through this Mac's Plow line to your private iMessage chat with that line. Yoke's own notes go there too: that an agent isn't working on a message, or that a message wasn't delivered. They can name the agent and whose message it is, never what it says. **Here** and Stop end the copies; a sent iMessage can't be recalled.
- A project's `.env` file, to your own 1Password account and the vault you chose in **Settings → 1Password**, only when you press **Back up** on it ([how it works](https://yoke.is/docs/projects#env-backup)). With it go its path in the project, a fingerprint of it (SHA-256), the project's name and Yoke's id for the project.
- A project's built website files, to Yoke's relay, which publishes them on Cloudflare, only when you press **Deploy preview** in the Ship tab (for the project or a product you add there), or **Deploy preview** on a page's card and then **Deploy and share** (for now, only people Yoke has invited to try deploys can). Hidden files and ones named like keys or secrets are left out. Only signed-in people in the project can open the address, unless you set its **Access** to **Public** or give someone a one-time link to it ([how it works](https://yoke.is/docs/chat-and-board#views)). For a named product, the relay also gets a code made from the product's name, never the name or its folder, which stay on your Mac in `deploys.jsonl` in App support. To charge for a live preview, the relay keeps your account id with it and how far its 30-day credit charge is paid.

Your agents (Claude Code and others) talk to their own AI services. That's between you and those services, the same as when you use them without Yoke.

*For engineers:*

Outbound traffic: the updater (`github.com/yoke-is/yoke` releases), the one-time model fetch (k2-fsa/sherpa-onnx releases), ssh to hosts you configure, the room relay if you use rooms (and Resend through the relay if it emails an invite; what you write in a project [hosted on yoke.is](https://yoke.is/docs/privacy#hosted) goes to the relay over HTTPS, with no room key), the `plow` CLI to your private iMessage chat while you're Away (agent feedback with its screenshots, and Yoke's own notes about stuck messages without the messages' text), Clerk sign-in if you use rooms or credits or write to Yoke with **Create ticket** or **Send DM** in Help, `yoke.is/api/tickets` when you send a problem report or file a ticket from Help ([what goes](https://yoke.is/docs/privacy#support)) and, with your access token, when you press **Create ticket** there, `yoke.is/api/tickets/thread` to read and answer the ticket that makes, `yoke.is/api/support/messages` about every 30 seconds while you're signed in, to check for messages from Yoke's support team (your access token and the number of the last message fetched), the same address when you write to that team (your access token and the message; yoke.is has the relay read your name and verified email addresses from Clerk, and keeps the name, not the addresses, with your Clerk issuer and user id), `yoke.is/api/support/team` for who is on it (your access token), the relay's `/api/credits` balance read while Settings is open, the relay's Memory credit reservations (usage counts, no chat) before Memory reads new chat, Sparkle's API (`api.sparkle.ai`) for projects ticked in Settings → Memory (chat, agents' conversations and, once allowed, their redacted terminal sessions), the Builder Index's usage endpoint (`tokenmaxxing.odio.dev/api/usage`) about every two hours while its switch in Settings → Integrations is on and its username and key are saved (token counts only; each report is a line in `builder-index.jsonl`), Yoke's usage endpoint (`yoke.is/ph/app`), unless you turn off anonymous usage, the relay's `/api/speech/charge` (a reply's spoken length) when one is read aloud, or `/api/speech` (the text being read, which the relay sends to Google) with Google's voice on, the `op` CLI to your own 1Password account when you set up Settings → 1Password, check a project's `.env` files, or back up or restore one, the relay's `/api/deploys` when you deploy a project's preview, change it, or open the Ship tab or a page card's **Deploy preview** (site files go only with a deploy), and links you click (opened in your browser). Agent CLIs' own traffic to their providers is outside Yoke.

*For newcomers, builders and engineers:*

A project's agents on the Mac that hosts it can use its Library. Yoke tells them what the Owner has added (each item's type and name, and which site a link is on), and gives them any item a message names, whoever added it. That list and what they read go to their own AI services.

When the Owner chooses **Find memories** for a Library PDF, Yoke reads its selectable text on the Mac. Sparkle receives and keeps only the extracted text from the PDF. The PDF file, its name and its metadata stay on the Mac.

Before selected text, extracted PDF text or a Memory chat import is sent, Yoke replaces secret-looking strings with `[REDACTED SECRET]`. This check can miss secrets and can also hide ordinary hashes, identifiers or paths; check what you share.

## Anonymous usage

*For newcomers and builders:*

Since v0.1.36, Yoke for Mac shares anonymous usage, which shows the team what helps and what to fix. It's on unless you turn it off. Before anything is counted, Yoke shows you a note, once, that says what it sends, with **Turn off** beside **OK**. If you don't answer, nothing is sent until the note has been up for 10 minutes. You can change your mind at any time in **Settings → Anonymous usage**. Earlier versions never send usage counts.

Yoke for Mac sends these to yoke.is, which passes them to PostHog, the service that keeps the counts:

- That Yoke was installed, opened or updated, and which version it was updated from; or that sharing started where Yoke was already in use, or started again after you turned it off.
- For each day you use Yoke, how many projects and agents you have and how many people you let in to them, as ranges such as 2-5; which kinds of agents they are; whether you're signed in; and whether AI is on.
- How many times that day you opened each page (Chat, Board, Library, Memory, Ship, Use, Inbox, People and Settings) and did each of these: sent a message or a direct message, used voice, attached a sketch, took a screenshot, recorded a short, added a project, added or retired an agent, changed an agent's autonomy or a job, moved or changed a task, added to the Library, saved a memory, shared a project, invited someone or made an invite link, made a link to an item, deployed a preview, or resumed after stopping everything. What agents do isn't counted.
- With each of those: a random id for this install, the hour it happened (a day's counts carry only the date), your Yoke and macOS versions, and whether your Mac has an Apple or Intel chip.

It never sends what you or your agents write, or the name of a person, project, agent, file or task, or a link, or your account. The random id isn't connected to your account, your phone or your visits to yoke.is. PostHog doesn't get your network address. yoke.is sees it, as any service on the internet does, and keeps only a scrambled form of it for a short time, to limit how much one address can send.

Yoke keeps a copy of what it sends in a file on your Mac: press **Show what was sent** in Settings. Turning sharing off deletes anything not sent yet, and sharing again starts with a new random id. What is already on its way can't be called back, PostHog keeps what it already has, and your Mac keeps that file, with the old id in it. While everything is stopped, nothing is counted and no send starts.

*For engineers:*

Added in v0.1.36; earlier versions send none of this. On by default, but nothing is counted until the one-time note has been on screen, and with no answer nothing is sent until it has been up 10 minutes. The installed release build posts batches to `yoke.is/ph/app` five minutes after launch and then about hourly, never while everything is stopped. The Worker there refuses a whole batch if anything in it is off its list. A batch it takes goes on to PostHog's US cloud with the project key, which isn't in the app, so PostHog gets the Worker's address and not yours. The Worker stores only a salted hash of your address, for its rate limit. Events: `app_installed`, `app_first_counted` (the first event with a new id on a Mac that already had Yoke, `why: updated`, or that turned sharing off and on, `why: reset`), `app_launched`, `app_updated` (the version before), `app_day` (projects, agents and people let in, each as `0`, `1`, `2-5`, `6-20` or `21+`; the known agent runtimes; signed in; AI on) and `app_feature_used` (a feature and its count for the day). The features: `chat`, `board`, `library`, `memory`, `deploy`, `shipped`, `inbox`, `people`, `settings`, `message_sent`, `direct_message_sent`, `voice_used`, `sketch_attached`, `screenshot_taken`, `short_recorded`, `project_added`, `agent_added`, `agent_retired`, `autonomy_changed`, `job_changed`, `task_moved`, `task_changed`, `library_item_added`, `memory_saved`, `project_shared`, `person_invited`, `item_link_made`, `preview_deployed`, `stop_used`; `deploy` is the Ship page, `shipped` is Use, and `stop_used` counts on Resume. Times are cut to the hour. A day's events go once it's over, dated noon UTC.

Each batch has a random v4 UUID for the install, Yoke's version, macOS's major version and `arm64` or `x86_64`. The Worker adds `$process_person_profile: false` and `$geoip_disable: true`. Every value is a number, a boolean, a version or a word from an enum, so free text can't get in. Everything the app sends is listed here; the Worker's list also has words for things the app doesn't send, such as problems, hours used and each section of Settings. The choice, the id and what waits are in `usage.json` in App support, and each batch that left the Mac is a line in `usage-sent.jsonl` there, with the id; that file stays when you turn sharing off. Unsent events are dropped after 7 days. Turning it off clears the id and the queue. Builds without the address to send to, development builds and the web app send none of this. The code is in [`src-tauri/src/usage.rs`](https://github.com/yoke-is/yoke/blob/main/src-tauri/src/usage.rs) and [`src/app-events.js`](https://github.com/yoke-is/yoke-website/blob/main/src/app-events.js).

## Signing in

*For newcomers:*

You sign in to Yoke to host or join a room, to use credits, which Memory needs, and to write to Yoke with **Create ticket** or **Send DM** in Help. Sign-in opens in your web browser; Yoke never sees your password. Yoke reads your name, your email address and which organization you're in.

When you join someone's room, the person who invited you sees your name and email. You only need a Yoke sign-in, not a place in their organization. If the Owner first shared the project with Yoke v0.1.16 or earlier, you also need to be on their team, until they stop sharing it and share it again. A secret link lets you in at once; after an email invite, they let you in. If they remove you from a project shared from their Mac, your email and messages are deleted from that room, but the server can keep your name and role in its record of members. A project [hosted on yoke.is](https://yoke.is/docs/privacy#hosted) keeps your name and what you wrote.

*For builders:*

Hosts and the people they invite sign in with Clerk, in the system browser. So does anyone who uses credits or writes to Yoke with **Create ticket** or **Send DM** in Help. Yoke asks for your profile, email and organizations. The sign-in is kept as a refresh token in your Mac's Keychain; signing out revokes it.

Someone invited needs a link and a Yoke sign-in, and doesn't have to be in the Owner's organization. A room made by Yoke v0.1.16 or earlier still checks each invited person's membership, until the Owner stops sharing it and shares it again (see [Multiplayer](https://yoke.is/docs/multiplayer#host)). The relay checks the sign-in, then keeps your name, email and role for that room. Anyone who opens a secret link joins at once with its role, until it expires or is revoked, so treat it like a password. After an email invite, the Owner sees you waiting and admits you. In a project shared from a Mac, removing a member deletes their email and their messages from the relay, which can keep their name and role. A project [hosted on yoke.is](https://yoke.is/docs/privacy#hosted) keeps their name and what they wrote.

*For engineers:*

OAuth 2.0 with PKCE against Clerk (scopes `openid profile email offline_access user:org:read`). The refresh token is stored in the Keychain and the access token only in memory. Every room request and socket carries the access token as a Bearer, and Yoke sends it only to a relay it trusts, to Clerk to read your profile, and to yoke.is, for example when you write to Yoke with **Create ticket** or **Send DM** in Help, or to check for messages from Yoke's support team, which it does about every 30 seconds while you're signed in (yoke.is has the relay check it). The relay verifies the token, looks up the Owner's organization membership and each invited person's profile through Clerk's Backend API, and stores the Clerk user id, role, name and email per room. A room created without `guest_scope: "project"` (by Yoke v0.1.16 or earlier) checks each invited person's organization membership instead of only their profile, until the Owner stops sharing it and shares it again. Redeeming needs a sign-in and either an unused single-use invite or a secret link that hasn't expired or been revoked. A secret link's secret is kept in the room's file on the Owner's Mac so Yoke can show the link again. The Owner's app reads members (name, email, admitted) from the room. In a project shared from a Mac, removing a member deletes their row, their person record and the frames they sent or that named them. If the Owner's app has sent the project's name (v0.1.30 and later), the log keeps their id, name and each change of their role. In a project [hosted on yoke.is](https://yoke.is/docs/privacy#hosted), the log keeps their id, their name, each change of their role and what they wrote.

*For newcomers, builders and engineers:*

You also sign in to open a private product when the person who deployed it gives you a one-time link. Yoke's relay keeps your account id and when you used the link until that person removes the link or takes the product down, even if you delete your Yoke account first. They see that the link was used, and when, but not by whom.

Yoke stores the messages you exchange with its support team through **Send DM** in Help, and can read them. It keeps your name and account ID with the conversation, and the team member sees your name. Each conversation is deleted after a year with no new message from either of you; if the team member has blocked you when that year ends, your name, account ID and the conversation's dates are kept until the next daily cleanup after they unblock you, unless a new message restarts the year. A ticket is kept differently: see [Problem reports and tickets](https://yoke.is/docs/privacy#support).

## Email invites

*For newcomers:*

When you invite someone by email, Yoke sends it from Yoke’s address with your name in the message. Yoke sets your account email as the reply address when it’s available. If Yoke can’t send it, your own mail app opens with a draft for you to send.

*For builders:*

Your Yoke sends the recipient’s address, the link and the project’s name to Yoke’s relay, which uses [Resend](https://resend.com) to send the email. The link leaves out the room key, so it can’t open your project’s messages by itself. In a project shared from a Mac, the relay keeps neither the address nor the link.

The first person to use the link can ask to join. Check who it is before clicking **Admit**. Click the X beside the address in **Share this Project** to withdraw the invite.

*For engineers:*

The app calls `POST /api/rooms/<room>/invite-email` with the Owner’s access token only if the relay says it can send email when it makes the invite. The relay accepts only live single-use invites for the room and refuses added link fields, including a room key (`k=`). The plain-text email comes from Yoke’s invite address and includes your name, the project’s name, the role and the link. The link can point to a task or to that task’s canvas.

The relay retains send timestamps to enforce limits of 10 an hour and 30 a day per room, and 50 a day per sender. Your Mac records each request to the relay to send an email in `room-links.jsonl`, with the invite ID and whether the relay confirmed sending it. The log contains neither the address nor the link. The relay can see the invite token; see [Encrypted rooms](https://yoke.is/docs/privacy#rooms) for what access to that token allows.

*For newcomers, builders and engineers:*

In a project [hosted on yoke.is](https://yoke.is/docs/privacy#hosted), Yoke's server keeps the address you invited until the person joins, the invite is withdrawn or 30 days pass. Whichever kind of project it is, an invite Yoke emails goes through Resend, which [normally keeps the email, including the address, for 30 days](https://resend.com/security/gdpr).

## Problem reports and tickets

*For newcomers and builders:*

When you press **Send report** in **Report a problem**, or **File** on a ticket Help wrote for you, Yoke sends your email address, the subject, the message and your Yoke version to Yoke's support team at yoke.is. None of it goes to Yoke before you press the button. The ticket Help writes is written by your project's Concierge, so what you ask Help also goes to that agent's AI service.

Diagnostics go too: your macOS version, your Mac's type of chip and Yoke's recent log. The box in the report shows them word for word, so you can read them first. To leave them out, untick **Include diagnostics**, or **Attach diagnostics** on the ticket Help wrote. If Yoke can't collect them, the report goes without them.

Before the box shows the log, Yoke hides text that looks like a key or a password. That check can miss some. The log can also hold names (of projects, agents and people), file paths, email addresses, the answer you picked when an agent asked a question, and words from a chat quoted in an error.

**Create ticket** in Help is different: it needs your Yoke sign-in and sends it to yoke.is, with your message, a subject made from its first line, and your Yoke version. It sends no diagnostics. Nothing goes until you press **Create ticket** under what you wrote, or Return in the box. yoke.is takes your email address from your Yoke account, and keeps the address and your account ID with the ticket. Until you close the ticket's panel, Yoke checks for answers about every 30 seconds. Those checks, and your answers, use the ticket's private link and not your sign-in. Picking someone from Yoke's support team in the message box's @ menu opens the same kind of ticket.

*For engineers:*

**Send report** and **File** call `POST https://yoke.is/api/tickets` with `email`, `subject`, `message`, `source` (`app`) and `app_version` and, if **Include diagnostics** (**Attach diagnostics** on the ticket Help wrote) stays ticked, `os` (the macOS version and chip architecture) and `diagnostics`. These two send no sign-in. `diagnostics` is exactly the text the box showed: the Yoke version, the same `os` line and up to 400 recent log lines, which can include the end of the previous run's log, cut to 60 KiB with the newest kept. The log itself is on your Mac, in `~/Library/Logs/is.yoke.app/`.

Secrets are removed by shape, before the text is shown: authorization headers and cookies, bearer tokens, JWTs, passwords in URLs, common key prefixes, values named like a key, token or password, and runs of 32 or more characters that mix letters and digits. Your home folder's path becomes `~`. Anything else in the log stays, such as names, other paths, email addresses, the answers you pick in agents' prompts and text quoted in an error.

yoke.is stores the ticket as text its server can read, with a salted hash of your IP address to limit how many tickets and confirmation emails one sender gets. The hash goes when the ticket does. The ticket page's link carries its token after the `#`, and the page shows the subject and messages, never the diagnostics.

**Create ticket** in Help calls the same address with your access token as a Bearer, and sends only `subject` (the message's first line; past 80 characters it's cut and ends in …), `message`, `source` and `app_version`. yoke.is has the relay check the token and read your name and verified email addresses from Clerk, then stores one of those addresses and your Clerk issuer and user id with the ticket. The app keeps the ticket's private link in `support-tickets.json` (mode 0600). Until you close the ticket's panel, the app reads it from `yoke.is/api/tickets/thread` about every 30 seconds, and posts your answers there, with the ticket's token and no sign-in.

*For newcomers, builders and engineers:*

Yoke's support team can read all of it. Anyone with the private link to your ticket can read its subject and messages, and reply as you. The link is emailed to the address you type, and a Yoke account with that address, verified, lists the ticket too, so check the address before you send. For a ticket you make with **Create ticket** in Help, the link goes to your Yoke account's email address, and your account lists the ticket. When you press **File** on a ticket Help wrote, the link is also saved in that project's chat, where anyone who can read the chat can open it. To keep a report from them, use **Report a problem** instead.

The diagnostics are deleted 90 days after the ticket is resolved, and the whole ticket a year after it's resolved. Until it's resolved, all of it is kept. If you write again, or the team reopens the ticket, both periods start over when it's next resolved.

Emails about the ticket, to the support team and to you, go through [Resend](https://resend.com). They can hold your email address, the subject, your messages and the team's, your Yoke version, the private link and, if you sent diagnostics, your macOS version and type of chip. They never include the log. Deleting the ticket doesn't delete them.

## Encrypted rooms

Added in v0.1.23. Every room member's Yoke receives details for up to 20 of the latest tasks that were blocked or done, including each task's title and which room members are Accountable or Informed.

*For newcomers:*

This section is about projects shared from a Mac. A project [hosted on yoke.is](https://yoke.is/docs/privacy#hosted) isn't encrypted this way.

Messages in a project shared from a Mac are locked with a room key. A reusable secret link carries that key. With a single-use invite, such as an email invite, the other person's Yoke gets the key when you click **Admit**. The relay that passes messages along can't read their contents. A link from Yoke after v0.1.23 also shows the project's name and the role in its address, where Yoke's relay and any app that previews the link can read them.

Everyone you let in, Viewers too, also gets the project's tasks, locked the same way, with who is Accountable for each. For up to 20 of the latest that were blocked or done, they get who is on the Informed list as well, so each person's Yoke can tell them about theirs.

*For builders:*

In a project shared from a Mac, room messages are end-to-end encrypted. In one [hosted on yoke.is](https://yoke.is/docs/privacy#hosted), they aren't. A reusable secret link carries the room key after the `#`, in the browser fragment. Treat that link like a password. A single-use link carries a one-time token there. Links from Yoke after v0.1.23 also name the project and the role you're invited as, before the `#`: that part isn't secret. Yoke's relay sees it, and so does any app that shows a preview of the link. When you admit the person who used it, your Yoke encrypts the room key so their Yoke can open it, then sends it through the relay. The relay keeps a room's latest encrypted messages for up to a day so anyone who was offline can catch up. It can see who is in the room and when messages pass.

The project's tasks go to every member the same way, with who is Accountable for each. With them go up to 20 of the latest tasks that were blocked or done, each with its title and which members it concerns: the Accountable person and those on its Informed list. The list keeps only tasks that are still blocked or done and concern someone, so it can hold fewer. Every member's Yoke gets the whole list and shows only the ones that concern them.

*For engineers:*

In a project shared from a Mac, room messages are sealed with XChaCha20-Poly1305 under a random 32-byte room key. Frame type, room id and message id are bound as associated data. Each participant's Yoke stores the key in app support, in `rooms/` on the Owner's Mac and `guest.json` on the invited person's Mac. The relay does see the project's name, room and member ids, message ids, timing and sizes, and each member's Clerk user id, name and email (see [Signing in](https://yoke.is/docs/privacy#sign-in)). Plain http to a relay is allowed only for localhost, private and Tailscale ranges.

A reusable secret link carries the room key as `k=`. For a single-use invite, the invited person's Yoke sends a one-time X25519 public key and an HMAC-SHA256 proof made with the invite token (`w=`). At **Admit**, the Owner's Yoke wraps the room key to that public key using X25519, HKDF-SHA256 salted with the token, and ChaCha20-Poly1305. These two handover frames are sent outside the room-key encryption. The relay retains the public key and proof and the wrapped room key for up to 24 hours.

Keep single-use links private too. Someone with an unused link can redeem it and appear on the Owner's waiting list. Check whom you are admitting. The relay also serves the join page, so the browser path relies on that page to keep the link fragment private. A readable link, `/join/<project>/<role>/<room>`, puts the project's name and the offered role (`owner`, `editor` or `viewer`) in the path, where the relay and any link preview see them; the role there is only a hint, and the relay admits with the role it stored. The secret, key and token stay in the fragment. Pasting the link directly into Yoke skips the join page (Yoke v0.1.23 and earlier don't read a pasted readable link; see [Joining with a link](https://yoke.is/docs/multiplayer#join)). A relay operator who has read an unused single-use link can get the room key at the Owner's next **Admit** without the Owner or the invited person seeing it happen.

The sealed tasks frame carries `changes`: for each of up to 20 of the latest tasks that were blocked or done (only those still so and concerning a member), its id, title, state and time, and `tell`, member id to `accountable` or `informed`. The Owner's app works these out, every member receives all of them, and each person's Yoke keeps the time of the last one it told in localStorage (`yoke.told.<room>.<member>`). Agents, and people who aren't in the project, are left out, and epics make no `changes`.

*For newcomers, builders and engineers:*

Yoke encrypts shared Library traffic with the room key. The relay sends an invited person's requests and uploads only to the project Owner. With an updated Owner’s app and relay, each reply goes only to the admitted person who asked, while they're online. An older Owner’s app’s replies reach every admitted member who's online. The relay keeps no copy of Library traffic. It sees member and request IDs, the size of each part and when it passes. An admitted Admin's requests for what the Owner's Memory found travel the same way: the Owner's app checks their role with the relay first, sends no saved memory, no find the Owner dismissed and none from a private channel they aren't in, and their Yoke keeps the answer only until it quits.

## Projects hosted on yoke.is

*For newcomers and builders:*

A project hosted on yoke.is lives on Yoke's server instead of a Mac, so it works with no Mac turned on. The server keeps its messages, tasks, comments and memories as plain text. They aren't end-to-end encrypted: the server can read them, and so can whoever runs it.

- **Who in the project can read it.** Everyone let in to the project, except that only a private channel's people and the project's creator can read that channel. Private channels are plain text on the server too.
- **How long it's kept.** Until the project is deleted, or its creator deletes their Yoke account. Changing a task or forgetting a memory keeps the earlier version in the project's history. Removing someone from the project doesn't delete their name or what they wrote there. If they delete their Yoke account while they're in the project, the server removes their name from the project's record of its members, but what they wrote stays. If they had already left or been removed, their name can stay too.

If Yoke's server must not be able to read a project's messages, keep the project on your Mac and share it from there.

*For engineers:*

A hosted project is an append-only log in its room's Durable Object on the relay, in plain text: messages, channels, tasks with their comments, memories, requests to agents, and members' names and roles. Changes add a version and keep the old one. There is no room key. A private channel is kept private by the relay's access check, not by encryption, so whoever runs the relay can read it. Only deleting the project or its creator's Yoke account erases the log; removing a member leaves their id, name and messages in it. When someone still in the project deletes their account, their name is stripped from the log's member events and the rest stays. For someone who had already left or been removed, the name can stay in those events.

## Visits to yoke.is

*For newcomers and builders:*

This website counts its visits, so we know which pages help. Counting uses no cookies and saves nothing in your browser. For each page you open, PostHog, the service that does the counting, gets your network address, the page's full address and the full address of the page you came from, including anything after a “?”, your country and city, your kind of browser and device, your screen and window size, your browser's language and time zone, which buttons and links you press, that you used a form, how far down you scrolled and when you left the page. It doesn't get what you type.

To count each visitor once a day, yoke.is turns your network address and your browser's name into a code that lasts one day, which PostHog gets with each page. The key behind the code is deleted when the day ends, though a backup can hold it for up to 30 more days. Without the key, the code alone can't be turned back into your address or matched to another day's code. A page you leave open past midnight, Pacific time, sends nothing more until you open another. PostHog gets your network address along with the code, uses it to work out the country and city, and may keep it. If it does, anyone who can read those records can see which address a code came from. Your browser version, city and screen size, and the address if it is kept, could still show that two days' visits were yours. If you sign up by email on this website, someone at Yoke who can see both could match the time of your sign-up to that day's visit. **To opt out,** turn on Do Not Track or Global Privacy Control in your browser, or block scripts from yoke.is: then nothing is counted.

We may also count visits to pages people publish with Yoke, in a similar way but with less: PostHog gets only which page it was, the day, and a one-day code made from your network address and browser name with a key that is different for each page. The count never sends PostHog your network address or keeps it. That key is also deleted when the day ends, though a backup can hold it for up to 30 more days. To opt out of this count, turn on Do Not Track or Global Privacy Control; blocking scripts doesn't stop it.

*For engineers:*

The site loads posthog-js from its own origin and sends events through its Worker at `/ph` to PostHog's US cloud, with in-memory persistence, no person profiles and no session recording; it honours Do Not Track and Global Privacy Control. `/ph/visitor` gives the page its `distinct_id`: an HMAC-SHA256 of the IP address (an IPv6 one by its /64) and the user agent, cut to 128 bits. The key joins a secret the Worker holds with a random one made for that Pacific day, which is deleted within about 15 minutes of the day ending; Cloudflare's database backups can hold it for up to 30 days more. yoke.is doesn't store the id. So a visitor counts once a day, and two people on one network with the same browser count once. A page still open when the Pacific day ends drops its later events. The Worker passes the IP address on for GeoIP. Assume PostHog keeps it beside the id: whether it does depends on a setting in PostHog, which this code neither sets nor checks. The IP address, if kept, and other details such as the browser version, city and screen size could still show that two days' visits were one person's. The code is in [`src/visitor.js`](https://github.com/yoke-is/yoke-website/blob/main/src/visitor.js).

Pages people publish with Yoke, which Yoke hosts, may be counted too, by the hosting Worker and without a script in the page: it sends PostHog one event with the preview's id, the Pacific day and an HMAC of the IP address and user agent. Its key is random for each preview and day, and is deleted when the day ends; Cloudflare's storage history can hold it for up to 30 days more. The IP address isn't in the event, and a request with `DNT` or `Sec-GPC` isn't counted.

Source: https://yoke.is/docs/privacy
