# Multiplayer: hosting and joining

Rooms v2 rejects older versions. The Owner and each invited person sign in to Yoke. On an older version, Yoke offers you the update (see [Updates](https://yoke.is/docs/install#updates)).

## What a room is

Added in v0.1.22: Admins and Collaborators can write to one of the project's agents, not just the Concierge, and you have a [People](https://yoke.is/docs/multiplayer#people) page.

*For newcomers:*

A room lets other people work in one of your projects with you. They see the chat and the Board. Unless you invite them as a Viewer, who only looks, they can also ask your Concierge for things, or one of the project's agents by starting with `@` and its name. Their Mac doesn't need any agents or setup: the project's own agents run on yours, using your accounts. An Admin can also add agents of their own, which run on the Admin's Mac, on the Admin's accounts.

*For builders:*

A room opens one project to the people you invite. Their Macs run no tools, except the agents an Admin adds from their own Mac, which run there under the Admin's sign-ins. An Admin's or Collaborator's messages become tickets to your Concierge, or to the project's agent a message starts with (`@app make the button blue`), and run on your Mac with your sign-ins. Admins and Collaborators can see the chat and the Board and use the [Library](https://yoke.is/docs/chat-and-board#library); Viewers can read the chat, view the Board and look in the Library. No one you invite can add projects, change Settings, open Live view, retire agents or use @bots such as Grok, which are outside the project. Board comments stay on your Mac.

*For engineers:*

The Owner and invited people exchange end-to-end encrypted frames through a relay (default `https://yoke.is`, overridable with `YOKE_RELAY`). A room made earlier on `https://relay-staging.yoke.is` stays there until the Owner presses **Move sharing to the live server** in Share. Messages from invited people (Admins and Collaborators; a Viewer's are refused) are executed by the Owner as tickets to the sous, or to the agent named in the frame's `cook` field, which the Owner checks is in the project. A Owner on v0.1.21 or earlier refuses that field, and the sender is told the Owner's Yoke needs an update. Invited people have no Settings, Live view, Retire, project creation or @bots. An invited Admin can see the agents' [latest pictures](https://yoke.is/docs/agents#pictures) (since v0.1.45, on both sides). An agent that an admitted Admin adds runs on the Admin's own Mac and sign-ins.

## Hosting: inviting someone

Each project has exactly one **Owner**, the person who created it. Invited people can be **Admins, Team leads, Collaborators or Viewers**. Existing invites to the role previously called Owner grant Admin access, with the same permissions.

Added in v0.1.15: **Settings → Shared projects** (then called Your rooms), and a limit of 50 per account.

Added in v0.1.18: invite as **Admin**, **Collaborator** or **Viewer**, and **Email invite**.

Added in v0.1.19: **Share this Project**, with a secret link for each role, and an invited Admin can share the project too.

Added in v0.1.21: invite links are on yoke.is, and the page they open names the project and the role.

Added in v0.1.22: someone waiting to join shows as a card in the project's chat.

Added in v0.1.23: single-use invite links leave the room key out. Your Yoke passes it to the person you invite when you click **Admit**. Yoke can also send email invites for you.

Added in v0.1.30: invite as **Team lead**, and an optional daily limit on other people's requests to each agent.

Added in v0.1.37: be in several projects other people share with you at once.

Changed in v0.1.39: one row makes a secret link for any role, and **Invite history** lists the links and invites. You can ask an agent for a secret link too. Changed in v0.1.53: also to an answer.

Changed in v0.1.54: people you invited can @mention Viewers in Yoke for Mac, and an Admin's own agents show whether they were added.

Changed in v0.1.55: a message written offline in a private channel goes only to the people the channel was for when it was written.

Changed in v0.1.56: Share this Project opens on one choice, who to invite and as what, with the rest folded below it.

Changed in v0.1.57: an agent an invited Admin asks for on your Mac starts without your **Approve**.

Changed in v0.1.60: an invited Admin signs in to Claude or Codex where they add their own agent, and a thread's secret link takes in later replies.

Changed in v0.1.49: when Yoke can’t email an invite, it turns that invite’s link off and offers **Copy invite link**.

*For newcomers and builders:*

1. Click **Invite people** in the bar at the top of the window (`⌘⇧I`). **Share this Project** opens. If you aren't signed in to Yoke yet, Yoke asks you to sign in first, in your browser. Since v0.1.55 it says why sharing needs an account and what to do in the browser, with **Open it again** and **Cancel**, and comes back to the front when you're done.
2. Under **Invite people**, pick a role: **Admin** (full access), **Team lead** (can add, like a Collaborator, and can change some of the [Library](https://yoke.is/docs/chat-and-board#library)), **Collaborator** (can add, can't delete) or **Viewer** (can only view). Click **Copy secret link**: the button says **Copied**, and you send the link. Anyone who opens it joins at once with that role, so share it only with people you'd let in. To make a link that stops working after a while, open **Link settings** and choose how long under **Expiry** first; the default is **Never**. If that role already has a live link, you get that one.
3. **Invite history**, folded below, lists the project's secret links and single-use invites: who made each one, whether it's open, used, expired or revoked, and who joined through it. For a secret link, copy it there, change how long it lasts, or revoke it. Each role has one link, and it keeps working until it expires or you revoke it. Revoking stops anyone else joining with it; people already in stay until you remove them.

To invite one person instead, pick the role, type their address after **or** and click **Email invite**. Yoke emails them the invite from Yoke’s address, with your name in the message. If Yoke can’t send it, Share says so, turns that invite’s link off and offers **Copy invite link**, which makes a new link for you to send yourself. An invite’s link works once within 7 days. The first person to use it can ask to join and waits for your approval. When they've opened it, a card at the end of the project's chat says they're waiting to join, and the project's [square](https://yoke.is/docs/projects#lights) turns red. Click **Admit \<name>** there, or under **People**. If they leave first, their Yoke tells yours, and the card goes.

**People** lists everyone in the project with their role. **Remove** takes someone out. Invited addresses are listed during this Yoke session as **Emailed**, or as **Link copied** when you copied the link to send yourself (**Link made** if it couldn’t be copied). Click the X to withdraw an invite and stop its link from working. If someone already used it, click **Remove** by their name to take them out. After this session, **Invite history** still lists each invite you haven't withdrawn, until 30 days after it expires, by its role and without the address; **Revoke all links** there stops every open link and invite.

A **Viewer** can read the chat and look at the Board and canvases, but can't send messages or draw. Since v0.1.54, everyone in the project can @mention a Viewer in Yoke for Mac, once the Owner's Yoke has that version too; before, only the Owner could. A **Collaborator** can chat and draw, but can't delete what's on a canvas. A **Team lead** can do what a Collaborator can, and can also edit and remove Library items that neither you nor an Admin added. An **Admin** has full access: everything a Collaborator can, plus deleting on a canvas, editing and removing Library items, sharing the project (see below), and seeing its [People](https://yoke.is/docs/multiplayer#people), what your [Memory](https://yoke.is/docs/chat-and-board#memory) found in the chat and, since v0.1.45, your agents' [latest pictures](https://yoke.is/docs/agents#pictures). Since v0.1.34, an Admin can also add their own agents to your project, from their own Mac, without waiting for your approval. Those can run on Claude or Codex, on the login the Admin has there, never yours, and work in a new folder for your project or one the Admin picks (since v0.1.56). To add one, the Admin presses **Add agents** and chooses **On my Mac**; since v0.1.60 the form shows which account the agent will use, lets them sign in there when they aren't, and **Start on this Mac** starts it. Since v0.1.54, the agent's row in the Admin's Yoke says it was added, or why it couldn't be. You can remove any of them in the agents panel. Admins, Team leads and Collaborators can add to the project's [Library](https://yoke.is/docs/chat-and-board#library); a Viewer can look at it. Everyone you let in, whatever their role, can also open the project's [deploy preview](https://yoke.is/docs/chat-and-board#views) while it's **Permissioned**, by signing in to Yoke at its address; **Remove** ends that too. To let in someone you haven't invited to the project, give them a secret link to the product instead, from [Use](https://yoke.is/docs/chat-and-board#views).

Each project you share gets a room on Yoke's relay, and you can share up to 50. **Settings → Shared projects** lists them, oldest first, with a count like "3 of 50 shared projects". Each is named after its project, or shows "Not open on this Mac" if you shared it from another Mac. To stop sharing one, click **Stop sharing…**, then **Stop sharing** to confirm: "Stop sharing for good? Everyone who joined is disconnected, and its links stop working." You can share it again later. If you're already at 50, Share this Project says so and asks you to stop sharing one first. Your iPhone's link isn't listed and doesn't count.

A message to your agents from someone you invited waits until you press **Approve** or **Deny**, in Share this Project or the [Inbox](https://yoke.is/docs/chat-and-board#inbox), unless the agent it's for [takes their messages without Approve](https://yoke.is/docs/agents#autonomy). To cap how many requests from other people each agent takes in a day, open **Settings → Autonomy** and, under **Requests from others per agent per day**, pick the project and type a number for each role. An empty box means no limit. Requests over a limit wait until the next day, or until you change it. Since v0.1.54, one that never reached the agent gives its place back. (Before v0.1.36 this was one limit, in Project details.)

An Admin can ask for an agent that runs on your Mac, on your accounts. Since v0.1.57 it starts without your **Approve**. The Admin chooses only its name and Claude or Codex; it works in the project's folder, on your default login. Your Inbox lists each one with who asked, until you press **Dismiss**. On a full Mac it waits for room and starts by itself. Requests that were waiting for your **Approve** when you updated still wait for it: the Inbox and Share this Project then say **Queued**, **Starting** or **Failed**, with the reason, and a failed one has **Retry** and **Deny**. While everything is stopped nothing starts; it goes on after Resume.

Someone who joined as **Admin** can share the project too. Their project facts have a **People** row (**Copy invite link** for a role, and **See who's here** with **Admit** and **Remove…**) and a **Secret links** row (**See secret links**, then, for each role, **Create Viewer link** or **Copy Viewer link** and **Revoke Viewer link**, named for the role). These are the same links your Share this Project shows, and your Yoke makes them, so your Mac has to be online.

People you invite don't need to be on your team, only signed in to Yoke. A project you first shared with Yoke v0.1.16 or earlier still admits only people on your team. To lift that, stop sharing it in **Settings → Shared projects** and share it again: that disconnects everyone in it and stops its links, so send new ones. Someone invited who is told they aren't on the Owner's team should ask the Owner to do this.

*For engineers:*

Each invite carries a role: `owner`, `collaborator` (the default) or `viewer`. A Viewer can read canvases and send presence. The relay also lets a Viewer ask for the room key when joining by a single-use link. The Owner's app, which holds the room key, refuses a Viewer's messages and canvas changes and puts back any canvas element a Collaborator deletes. **Email invite** has the relay send a single-use link through [Resend](https://resend.com) ([what each service receives](https://yoke.is/docs/privacy#email-invites)). When the relay doesn’t confirm it was sent, Yoke withdraws that invite, and **Copy invite link** makes a new single-use one with the same role. If Yoke can’t withdraw it either, Share says its link may still work and how to turn it off. The email includes the project’s name, the role and the link. The link carries a one-time token and leaves out the room key.

A reusable secret link has the room key in its fragment, as in `https://yoke.is/join/<room>#k=<key>&i=<secret>`. A single-use link has the fragment `#i=<secret>&w=<token>`. The room key is [sent when the Owner admits the person](https://yoke.is/docs/privacy#rooms). Either kind can also use `yoke://join/…`. The fragment can include `&relay=`, and `&r=` and `&n=` carry the role and the project's name for the join page. A room on a relay you set with `YOKE_RELAY` keeps that relay's own address. Yoke follows `relay=` only to one of its own relays or the one you've set, because your sign-in goes there. The role in the link is only what the page says; the relay holds the real one. A secret link is a reusable invite: at most one per role, with no expiry unless the Owner picks one (**Expiry**, or **New links last** in an Admin's own list, from 1 minute to 1 year), and the relay admits whoever redeems it at once with its role, until it expires or the Owner revokes it (`room_link`, `room_links`, `room_link_revoke`). Its row in **Invite history** lists the people in the room through that link. An email invite is single use, valid 7 days, and admission is manual. When someone invited leaves, their Yoke tells the relay with their own sign-in (`POST /api/rooms/<room>/leave`), once and not while everything is stopped. If they were still waiting, the relay forgets them and what they sent, and the Owner's card goes; someone already admitted stays until the Owner removes them. Yoke v0.1.21 and earlier don't send it. The Owner's app holds an admitted person's message to the agents until the Owner presses Approve or Deny, unless the agent it's for takes their messages without Approve.

Yoke after v0.1.23 makes readable links in place of `/join/<room>` ones: `https://yoke.is/join/<project>/<role>/<room>#k=<key>&i=<secret>`, where `<project>` is the project's name in lowercase words joined by hyphens (at most 40 characters) and `<role>` is `owner`, `editor` (the Collaborator role) or `viewer`. The fragment then leaves out `&r=` and `&n=`, and carries `&relay=` only when the room is on a relay other than the link's host. The secret, and the room key or one-time token, stay in the fragment, which a browser never sends. The path is not secret: the relay sees the project's name and the offered role in it, and so does any app that fetches the link to show a preview, such as a chat or mail app. Older links keep working: `/join/<room>` links, and readable ones with `collaborator` in the path. The join page hands Yoke every link in the older `/join/<room>` form, with the role and the project's name added to its fragment, so Yoke v0.1.23 and earlier open readable links through **Open in Yoke**. They don't read one pasted into the Join form.

An invited Admin's People and Secret links rows are asks sealed inside ordinary `send` frames. The Owner's app checks with the relay that the asker is an admitted Admin, refuses an ask that waited in the backlog, and acts with its own sign-in, so the relay's invite and member routes stay Owner-only. The answer is sealed again with a one-off key from the ask, so other invited people, who also hold the room key, can't read the links. Each link made or revoked this way is logged in `room-links.jsonl`, never the link itself.

Shared projects lists the rooms you created on the relay (`GET /api/rooms`) with the account's limit of 50, and Stop sharing calls `DELETE /api/rooms/<room>`, which removes every member and invite, then forgets the room on this Mac, live or saved. Creating a room past the limit gets `403 room_quota`; Share this Project shows the relay's message. An Owner connection closed with code 4005 treats its room as deleted and stops reconnecting. Phone links (control rooms) aren't listed and don't count toward the limit.

The Owner and the invited person both sign in with Yoke's account sign-in (Clerk, in the system browser). Every relay call and socket carries a fresh access token; the relay checks it and the Owner's membership in the room's organization (and, in a room made before v0.1.17, each invited person's; see below), and the creator is the only Owner. A token goes only to Yoke's relays (yoke.is, relay-staging.yoke.is, or `YOKE_RELAY`): an invite link naming another host is refused before any token is fetched, and a saved room on a relay the app no longer uses is set aside, never reconnected. The relay speaks protocol 2. Rooms v2 also authenticates whether each encrypted frame came from the Owner or an invited person; older sealed frames are refused, so every Mac in a room must update together.

A shared project belongs to the Owner's own organization, made on first use if they have none. The people invited to it don't need to be members: the room admits them by their invite. That holds for rooms created with `guest_scope: "project"`, which Yoke has sent since v0.1.17; the relay sets it only when a room is created, so a room made by an older Yoke still checks each invited person's membership until it is stopped and shared again.

*For newcomers, builders and engineers:*

Sharing projects on yoke.is is free. [Credits](https://yoke.is/docs/chat-and-board#credits) pay for AI features, and for a site you put up with **Deploy preview**. Fair use is about 1,000 hours a month that your shared projects are active, added up, and 1 GB stored on yoke.is. Today, going past that stops nothing and costs nothing.

## Who's who: the People page

Added in v0.1.22.

Added in v0.1.25: each person has a page with their roles, their agents and what they shipped.

Added in v0.1.56: who checked in to a shared project in the last hour.

*For newcomers:*

**People**, in the sidebar, lists everyone in your projects: you first, then the people you've let in. Under each name you see what they can do in each project, and which agents are theirs. Click an agent to go to it.

Click a person's name in People, or their @mention in the chat, to open their page: their roles, their agents, and a graph of what they shipped in the project over the last year.

In a shared project, People also says when each person last used Yoke with that project open, if that was in the last hour (since v0.1.56). Only the Owner and Admins see it. It doesn't say what anyone looked at, and never that someone is away.

*For builders and engineers:*

The Owner has **People**, and so does an Admin you've let in, for your project. Other invited people don't. Each person has a line per project with their role (Owner, Admin, Team lead, Collaborator or Viewer) and what it allows. Someone still waiting to be let in isn't listed. Each agent says whether it's free, working, paused or blocked, with its role, its model if you picked one, its project and the task it's on. Clicking it opens that project's chat with the agent's row open.

An agent is listed under its recorded owner (see [Agents](https://yoke.is/docs/agents#agents)), or under you when none is recorded. An owner who is in none of your rooms has an entry too, and so does a Mac's own account, for agents added there before anyone signed in to Yoke. The rooms are read again each time you open the page.

Since v0.1.56, People shows when each other person last clicked, typed or scrolled in Yoke with the shared project open, on a Mac or the web: **Checked in …**, for the last hour only. The Owner's Yoke keeps each person's latest time in memory, never in a file, and shows it to the Owner and Admins. Everyone needs v0.1.56 for it to show.

*For builders and engineers:*

A person's page shows what People says of them, then the tasks they shipped in the project, week by week for the last year. A closed task counts as theirs when they are its Accountable person, and as shipped when its closing names a merge, release or deploy; tasks closed without naming one are counted apart ("and 2 more closed without naming a merge"). Shipped work is matched by name, so when two people in the project share a name, neither page has a graph. A Mac's own account has no graph. In the Owner's chat, a person's @mention opens their page; in an invited person's window it isn't a link.

## Requests to join

Added in v0.1.25.

Since v0.1.34, a new secret link to a message, task or epic opens only for the project's members, unless you choose anyone with the link when you share it. Yoke remembers that choice for your next one. Since v0.1.35, **Secret link** at the top of a thread in your own project shares its messages and replies. Since v0.1.60, what is written in the thread later shows when the page is refreshed, while Yoke is open on your Mac. Nothing more is added once any of the thread is in a private channel, or it's named in one, or it gets too long for one page; the Secret link dialog says so. A link made before v0.1.60 stays as it was: revoke it and make a new one to have it follow. An embedded picture goes as its caption only. Your iMessages and what quotes them, interrupted messages and progress notes are left out.

Since v0.1.39, you can also ask an agent for a secret link to a message, task or epic in a project you own. It opens for the project's members only, unless your message plainly asks for a link anyone can open. The agent gives it to you where nobody else can read it, or tells you to use the item's **Secret link** button. The **Audit log** shows each link an agent makes.

Since v0.1.53, that works for an agent's answer too, such as a report: say "Send me a secret link to your report". The link opens that answer alone, and it's the one the answer's own **Secret link** button shows. An agent can't link an answer in a private channel, one only you can see, or one that was deleted.

*For newcomers:*

When you share a message, task or epic with a secret link, someone who opens it but isn't in the project can click **Request to join**, once they're signed in to Yoke. Their request shows as a card in the project's chat, and in **Share this Project** under **People**, with their name, their email and the item they asked from.

**Admit** sends them an invite as a Viewer; they're let in when they use it. **Dismiss** turns the request down, and they aren't told. Both have **Undo**.

*For builders and engineers:*

The shared item's page offers **Request to join** to a signed-in reader who isn't in the project: beside its links, and in the prompt that **Post** opens. A request records who asked (name, email and photo) and from which share; it lets no one in, and neither does the item's link. Each account has one request per project: asking again adds no second request and doesn't change its status, and a dismissed request still reads "Requested" to the person who sent it. A project holds up to 50 open requests; past that, the page tells the reader to ask whoever sent the link.

In People, each request reads "Asked from" the item (`msg-…`, `task-…` or `epic-…`), or "Asked from a shared link" when this Mac doesn't have that link, and "Removed before" when you removed them earlier. **Admit** sends a Viewer invite by email, and the row then reads **Invite sent**. Its **Undo** withdraws the invite and keeps the request open. If Yoke can't send the email, it turns that invite's link off, the request is open again, and **Copy invite link** makes a new Viewer link for you to send yourself; whoever uses that one waits for your **Admit**. If it can't turn the link off either, the row still reads **Invite sent**, and Share asks you to press **Undo**. An answered request has no card in the chat.

*For engineers:*

The relay serves `shares/<id>/join` on the room's Durable Object: `POST` records a request, and `GET` reads where the reader stands (`none`, `requested`, `waiting` or `member`). The page asks with the reader's browser sign-in, the app with its own. Requests live in the room's `join_requests` table with a status of `open`, `dismissed` or `invited`; asking again updates the name, email, photo and share but keeps the status and age, so a dismissed request can't climb back up the list.

## Joining with a link

To open a new single-use invite, use Yoke for Mac v0.1.23 or later. In an older Yoke, clicking the link does nothing. If you paste it into the Join form, Yoke says it isn't a Yoke invite link. [Update Yoke](https://yoke.is/docs/install#updates) and open the link again. A link that names a project and a role, like `yoke.is/join/arcanist/editor/…`, comes from a newer Yoke: in Yoke v0.1.23 or earlier, open it with **Open in Yoke** on the page it opens rather than pasting it.

*For newcomers:*

1. [Install Yoke](https://yoke.is/docs/install#download).
2. Open the invite link and click **Open in Yoke**. Yoke opens on its first screen with your link already under **Have an invite link?** If it isn't there, paste it in that box.
3. Click **Join**. If you aren't signed in to Yoke yet, Yoke asks you to: click **Sign in**, sign in on the page that opens in your browser, and Yoke finishes joining by itself. The Owner sees the name from your Yoke account.
4. With a secret link, you're in. With an email invite, wait for the Owner to let you in.

You don't need Terminal or agents, only a Yoke sign-in. If you go offline, your messages wait and send when you're back. Since v0.1.55, one you wrote in a private channel goes only to the people the channel was for when you wrote it, even if the channel has changed since. If Yoke can't tell who they were, it doesn't send it and says why. The project's Owner needs v0.1.55 or later for this. **Leave project…**, at the top of the project's chat, leaves; to come back, open a secret link that still works, or get a new invite. If a project closes to you, the greyed message box says why (since v0.1.44): its owner removed you or stopped sharing it, it no longer lets your Yoke account in, or it was deleted.

You can be in several shared projects at once. Open an invite to another one and click **Join**: you stay in the ones you're already in. Each is in your project list with the name of the person who shared it, and each has its own unread count. Leaving one doesn't touch the others. In a browser, you can have one shared project open at a time.

*For builders and engineers:*

Open the invite link: the join page's **Open in Yoke** hands Yoke a `yoke://join/…` link, which fills the Join form: on the first screen on a first launch, and under **Add project** on a Mac already set up to host or to join. An invite to a project you're already in opens that project. Or paste it under **Have an invite link?** on the first screen, or under **Join with a link** in **Add project**. Joining is always your click; sign in to Yoke when asked (browser sign-in; the Owner sees your account's name). A secret link lets you in at once with its role; an email invite waits for the Owner's Admit. Messages sent while offline queue in an outbox. "Owner offline" appears after 45 s without the Owner's presence beat. Auto-send in Speak defaults to off for invited people. **Leave project…** is final until you open a working link again. Each joined project has its own connection, room key, role and outbox: the first is kept in `guest.json`, the others in `guest-rooms/`. When you leave the project kept in `guest.json`, that file is deleted. The next project you join is kept there. A Yoke older than v0.1.37 opens only the one in `guest.json`.

## Drawing together

Changed in v0.1.22: a link from **Share** on a drawing opens that drawing, not the task's first one.

*For newcomers:*

In a room, a drawing that has been added to a task is shared with everyone in it. Open it from the card and draw: the others see your changes within a moment, and you see theirs. Each person's pointer shows with their name, and what they've selected is outlined in their colour. The Owner's pointer is labelled **Owner**.

To bring someone straight to one drawing, click **Share** on it. Share this Project opens, and a link you copy there opens on that card and its drawing once they're in.

The drawing's file stays on the Owner's Mac. If it is changed outside Yoke while nobody has it open on the Owner's Mac, for example by an agent or a file sync, everyone sees the new version within a few seconds.

The Owner, Admins and Collaborators can click **Send to agents**. An Admin's or Collaborator's send goes to the Owner's Concierge, like their messages, and waits until the Owner presses **Approve** or **Deny**, unless the Owner's agents [take their messages without Approve](https://yoke.is/docs/agents#autonomy).

*For builders:*

A canvas added to its task is shared live with the room; a new one stays on your Mac until it's added. An invited person's card lists the Owner's canvases, and one they open says "Shared live with the room. The Owner's Mac keeps the file." Edits merge by Excalidraw's own rule, so everyone ends with the same drawing. An Admin's or Collaborator's edits made while the Owner is away go when the Owner is back.

Pointers and selections show while someone's pointer is on the canvas and disappear when they leave it. Big drawings work: a late joiner gets the whole canvas in pieces. A change is refused over 8 MB, and a single pasted image over 1 MB isn't shared live; Yoke says so, and a smaller image goes.

The Owner's Mac keeps the file and checks it every few seconds. When it was edited outside Yoke and no tab on the Owner's Mac shows the canvas, the file wins: the room takes the new version, including anything it removed. While a tab on the Owner's Mac has the canvas open, that tab's copy wins and its next save replaces the file.

**Share** shows only to the Owner, on an added canvas, and opens Share this Project for that card: each link it copies or emails ends in `&b=<card>&c=<canvas>`; someone who joins with it lands on that card with that canvas open, or the card's first when the Owner doesn't list that one or their Yoke is v0.1.21 or earlier. An Admin's or Collaborator's **Send to agents** sends their latest strokes first, then asks the Owner, who snapshots its own live copy and tickets the Concierge as that person. **Admit**, **Approve** and **Deny** apply as for messages, and the invited person's chat shows how it went.

*For engineers:*

Each canvas (`<bead>/<canvas>`) is a Yjs document: Excalidraw elements and pasted files, each a map keyed by id. Peers swap state vectors and missing updates, then send edits batched every 250 ms as sealed `yjs` frames through the relay, which sees only ciphertext. A message is split into parts that fit one frame; a catch-up over 1 MB is cut into updates that each apply on their own, up to 8 MB in all. Concurrent edits are settled by Excalidraw's `reconcileElements` (higher version wins). Only the Owner reads and writes files, only for canvases already added to a bead of the project, and only from admitted, not-removed members.

Pointers and selections are `presence` frames, never stored by the relay: at most 10 per second per person, repeated every 3 s while still, dropped after 10 s of silence, and passed on by the Owner with each member's name.

The Owner stamps each room canvas no tab shows every 5 s: a SHA-256 of the file, computed where the project lives, so a remote project sends a hash, not the scene. A different stamp means an outside edit. The Owner reads the file and gives each changed element a version above every peer's; elements missing from the file are deleted. A canvas whose room edit isn't saved yet waits for the save. The stamp pauses with the global stop.

An Admin's or Collaborator's Send is a `send` frame naming `{bead, canvas}`. The Owner refuses one for a bead outside the project; held, it waits for approval; a pending Send survives a restart and is offered again after two minutes unanswered.

## Your Yoke account

*For newcomers:*

Your account is the row at the bottom of the sidebar: your name once you're signed in, or **Sign up / Sign in**. Click your name for a menu with **Settings**, **Sign out**, which signs this Mac out of Yoke, and Yoke's [version and updates](https://yoke.is/docs/install#updates). Signed out, the arrow beside the button opens the same menu. **Help** has its own row just above, where you can also create a support ticket or message the Yoke team. You can write to the Yoke team [from the message box](https://yoke.is/docs/chat-and-board#chat) too.

Click your name again at the top of that menu and two more appear, **Remove this Mac** and **Delete account**. **Remove this Mac** deletes what Memory kept for you on this Mac and signs you out here; your account, your credits and your other Macs stay as they are. **Delete account** deletes your Yoke sign-in and your team memberships for good, asks Sparkle to delete everything it keeps for your Memory, and can't be undone: credits left on the account can't be used afterwards. Before it does anything, it asks you to tick "I understand this deletes my account for good and can't be undone." Projects and chats on your Mac stay there either way. Deleting your account also deletes the projects you made that are [hosted on yoke.is](https://yoke.is/docs/privacy#hosted), for everyone in them. What you wrote in hosted projects other people made stays there, as does any mention of your name in what anyone wrote. Your name is removed only from the record of members, including past changes to it, and only in projects you're still in.

*For builders and engineers:*

The sidebar's bottom row is your account. Signed in, it shows your name and opens a menu: **Settings** (the Owner's only), **Sign out**, and Yoke's [version and updates](https://yoke.is/docs/install#updates). Signed out, it reads **Sign up / Sign in**, and the arrow beside it opens the same menu without the account items. `↑` and `↓` move through the menu; `Esc` or a click outside closes it. **Help** is the row above your account.

The menu's top line, your name over your organization's name (or your email), unfolds **Remove this Mac** and **Delete account**, and each opens a dialog that asks first. Remove this Mac deletes this Mac's Memory for you (Memory is kept separately for each person who signs in on a Mac) and signs you out, leaving the account, credits, Memory at Sparkle and other signed-in Macs alone. **Delete account permanently** stays disabled until you tick the "I understand" box; it has the relay, using your current sign-in, delete your Memory at Sparkle and then your sign-in account with its team memberships, then deletes this Mac's Memory for you and signs you out. Projects and chats on the Mac stay there. Projects you made that are [hosted on yoke.is](https://yoke.is/docs/privacy#hosted) are deleted with the account, for everyone in them. What you wrote in hosted projects other people made stays there, as does any mention of your name in what anyone wrote. Your name is removed only from the record of members, including past changes to it, and only in projects you're still in. If someone else has signed in meanwhile, the dialog says so and does nothing.

Next: [Privacy](https://yoke.is/docs/privacy)

Source: https://yoke.is/docs/multiplayer
