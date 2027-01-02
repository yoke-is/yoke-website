# Chat and Board

The bar at the top of the window has **Discuss**, **Build**, **Ship** and **Use**. Chat is in Discuss, and the Board is Build; the Inbox, People, Library and Memory are in the sidebar.

## Discuss, Build, Ship and Use

Added in v0.1.19: the **Build** | **Deploy** | **Shipped** bar, and **Memory** in the sidebar.

Added in v0.1.20: **Shipped** shows what the project has deployed.

Changed in v0.1.22: a new deploy preview opens only for signed-in people in the project, unless you make it public. You can also deploy one from a page's card in chat, and Shipped says who can open each product and lets you change it.

Added in v0.1.23: **Add a product**, in Deploy, publishes a folder of the project as its own named preview.

Added in v0.1.23: **Add people**, on a private product in Shipped, gives someone outside the project a one-time link to it.

Changed in v0.1.35: the bar is **Discuss** | **Build** | **Ship** | **Use**, in the middle of the header. Ship was called Deploy, and Use was called Shipped.

Added in v0.1.52: a preview's **Access** can be **Admins only**.

Changed in v0.1.56: a private product offers **Invite by email** and **Secret link**, in place of **Add people**.

Added in v0.1.59: **Ship** lists the merge queue, with **Jump queue**, and one secret link to a private page can let in several people.

*For newcomers:*

In the middle of the bar at the top of the window are four tabs, and the open one is amber. **Discuss** is where you talk to the Concierge: in the bar below it, **Chat** shows the conversation and **Sketch** lets you draw something and send it to the chat or, since v0.1.48, to one or more people as a DM. **Build** is the Board, with the project's tasks. **Ship** shows how the project ships. **Use** shows what has gone out: each deploy is a tile with a picture, whether it's up, and when it was deployed. Click a tile to see its address and who built it, then **Go to** to open it. **Private** and **Public**, on the tile, show who can open it: people in the project (and anyone you give a secret link), or anyone with the address. Since v0.1.52, a Private one can be kept to you and the project's Admins (and anyone who used such a link); its details say which. Click **Private** or **Public** to change it; Yoke asks before it makes one public. Going from Public back to Private lets in everyone in the project, not only Admins. To let one person outside the project open a private one, click its tile. **Invite by email** writes them a message with a link, for you to send. **Secret link** asks who it's for, then **Copy link** copies one you can paste anywhere. They sign in to Yoke to open it. A link for **One person** works once, for 7 days and for that product only, and **Remove** takes the access back. The product stays private. (Before v0.1.56, both were one button, Add people.)

To let in several people with one link, choose **Several people** under **Secret link** (since v0.1.59). Up to 25 people can use it within 7 days. The product lists who came in by it. **Remove** beside a name takes that person's access back, **Stop new people** closes the link and leaves those already in, and **Remove link** ends it for everyone.

If your project uses a merge queue on GitHub, **Ship** lists the pull requests in it (since v0.1.59): which one is being checked and what waits behind it. You and the project's Admins can press **Jump queue** to move one to the front. You have 10 seconds to press **Undo**. Everyone else you let in sees the list, without the button.

When a task needs you, the [Inbox](https://yoke.is/docs/chat-and-board#inbox) lists it, and the project's [square in the sidebar](https://yoke.is/docs/projects#lights) tells you. An amber number on Build counts the tasks that are waiting on other work.

In a project on your Mac, **Ship** can also put the project's website at a preview address. For now, only people Yoke has invited to try deploys can do this. Only signed-in people in the project, and anyone you give a secret link from Use, can open the address, until you change **Access** from **Permissioned** to **Public**: then anyone who has it can. Since v0.1.52, **Admins only** keeps it to you and the project's Admins, and anyone who used a secret link. When an agent shows you a page that runs only on your Mac, its card has **Deploy preview** too: it puts the built site at the preview address, and the card then opens that for everyone in the project whom its Access lets in.

One project can publish more than one site. In Ship, press **Add a product**, give it a name and choose its folder inside the project. It gets its own preview address, with its own Access, history and **Take down**, and its own tile in Use. Each live preview costs 5 Yoke credits for every 30 days it's up.

The [Inbox](https://yoke.is/docs/chat-and-board#inbox), [People](https://yoke.is/docs/multiplayer#people), [Library](https://yoke.is/docs/chat-and-board#library) and [Memory](https://yoke.is/docs/chat-and-board#memory) are rows in the sidebar, just above **Search**.

*For builders and engineers:*

The project bar's view switch is **Discuss** | **Build** | **Ship** | **Use**, in the middle of the header, with the open one amber. The members' circles, a plus to invite someone and Here | Away are at its right. While Discuss is open, a slim bar below holds its Chat | Sketch toggle; on Build that bar holds the Board's filters. With no task that needs you, Build carries the amber blocked count; tasks that need you are in the Inbox, and Build's tooltip says how many there are. In a narrow window the four tabs fall back to their icons.

Use lists the project's deploys as tiles: picture, description, state (Live, Paused, Down or Status unknown), when it was deployed and who built it. Clicking a tile opens a panel with its address, who can open it and **Go to**, which opens a private one as you. The **Private** | **Public** switch, on the tile and in the panel, is the Ship tab's Access under another name: Private is Permissioned or, since v0.1.52, Admins only, and the panel says which people can open it. Pressing **Private** on a public one makes it Permissioned, so choose Admins only again in the Ship tab. To let in someone who isn't in the project, open a live private product (since v0.1.56, pressing **Private** shows this too). **Secret link** asks who it's for, then **Copy link** makes the link and copies it. **Invite by email** takes an address, and **Write email** opens a message with a link for you to send: Yoke doesn't send it. A link for **One person** works once, for 7 days: whoever opens it first and signs in to Yoke gets in, and can come back without it until you **Remove** the link or take the product down. Under Access, the panel lists each link by the name you gave it and the day it was used, not who used it, so send each of these to one person. The Inbox, People, Library and Memory have their own sidebar rows above Search, and so does Chat since v0.1.56, when the Yoke logo began to open the chat too; Memory keeps `⌘⇧M`. Viewers, Collaborators and Team leads see Discuss, Build and the Library of your project and, since v0.1.59, a Ship tab with only its merge queue: no Use, People or Memory. An Admin you've let in also gets its People, and Memory shows them what yours found in the chat, but not your saved memories. They have the Ship and Use tabs too, but those only say that the details are on your Mac.

Since v0.1.59, **Secret link** asks **One person** or **Several people**. A link for several lets in up to 25 people within 7 days, each signed in to Yoke. The panel lists the name on each person's Yoke account and since when they've been in; people choose those names, so a name is no proof of who someone is. **Remove** takes one person's access back: no link for several people lets that account open the page again until the page is taken down, but while the link is open they could come back with another account. **Stop new people** closes the link for good and leaves those already in. **Remove link** ends it for everyone who came in by it.

Since v0.1.59, **Ship** lists the project's GitHub merge queue: each pull request's place, title and author, whether its checks are running, and what it waits behind. The Owner and Admins have **Jump queue** on every one but the first. It counts down 10 seconds, with **Undo**, and nothing goes to GitHub until then. GitHub can't move a queued pull request, so Yoke takes it out and adds it back at the front with the `gh` sign-in of the Mac that has the project; checks already running start again. It first posts a comment on the pull request naming who asked. If a step fails, the tab says where the pull request ended up.

**Deploy preview**, in the Ship tab, publishes a static site from a project on this Mac; for now, only people Yoke has invited to try deploys can do this. **Access** there sets who can open the address. **Permissioned**, where a new preview starts, lets in you and the people admitted to the project's [room](https://yoke.is/docs/multiplayer), once they sign in to Yoke, and anyone you give a secret link from Use. **Admins only** (since v0.1.52) lets in, of the project's people, only you and its signed-in Admins, plus anyone who used a secret link: Team leads, Collaborators and Viewers are refused, and someone who stops being an Admin is refused at the next file they open. **Public** lets in anyone with the address. You can switch a live preview without deploying it again; **Public** asks you first. **Deploy preview** is also on the card of a page that only your Mac can reach, in chat and in a task's Media. Its dialog says which folder it publishes, who can open it and the price; **Deploy and share** deploys that built site and posts its address to the project, and matching cards switch to it, for the project's other people too; its Access decides who can open it. It's a copy: newer changes need another deploy. A preview deployed before Access existed shows as Public, and can't be switched until you deploy it again.

Since v0.1.56, when a preview runs your project's own Cloudflare Worker, its section in Ship has **Keys**. Press **Add a key**, name it as your code reads it, paste it once and deploy. The key stays in this Mac's Keychain and goes to the Worker with each deploy; Yoke never shows it again. Visitors get it only if your code sends it to them.

**Add a product**, below the project's own preview in Ship, takes a name and a folder inside the project; its **Deploy preview** deploys that folder as a separate preview. Each product has its own address, Access (it starts Permissioned), history, **Roll back**, **Take down** and credit meter, as the project's own preview does. **Roll back** points the address back at the upload before; no files are sent. A live preview costs 5 credits for each 30 days it's up; if your credits can't cover the next 30 days, its address shows a paused page, and Use shows it as Paused, until you deploy it again. Use shows each product as its own tile. The relay names a product's preview with the project's id plus a code made from the product's name; the name and folder stay on your Mac.

## Inbox and unread counts

Added in v0.1.22.

Added in v0.1.25: an item that needs you opens as a card with **Approve** and **Discuss**, and the sidebar folds to its icons, with the Inbox as a bell.

Changed in v0.1.44: a card's first button is the next step, such as **Approve** or **Open PR #N**, and **Discuss** is a link after it.

Added in v0.1.54: **Catch up**, one project's questions, unanswered messages and decisions on one page.

Added in v0.1.56: **Support tickets**, **Your ask is out. Did it work?** and an offer to lower Urgent tasks nobody has touched.

Changed in v0.1.57: a task that asks you to merge a pull request has **Review** in place of **Approve**.

Changed in v0.1.59: mentions and replies from projects you joined are listed too, and a task under **Only you can do** has **Approve**.

*For newcomers:*

**Inbox**, in the sidebar, gathers what's waiting for you in all your projects' chats. **Needs you** lists questions, which stay until you write back. Since v0.1.47 one can also go once the task it's about no longer needs you, and since v0.1.54 one comes back if you delete the message that answered it. **Mentions** lists messages that name you, and **New in your threads** lists answers to your own messages; both clear once you've looked at that project's chat. Click an item to open it there.

A number beside a project counts what's new in its chat since you last looked. Below the projects, **Agent conversations** does the same for what each project's agents say to each other: click a project there to read it.

Click a question that's waiting on you, or a blocked task, and it opens as a card: **What it needs from you**, **Why it's waiting** and **Recommended**. **Approve** says yes to what's recommended and tells the agent to go ahead. When Approve isn't all it needs, the first button takes you to the next step instead: **Show in the chat**, **Open PR #N** or **Open on the Board**. **Discuss**, after the buttons, lets you write to the project's lead right in the card. If the agent asked several things at once, or its question neither asks for your go-ahead nor recommends an answer, the card has no Approve: answer it in the chat.

To catch up on one project, click **Catch up** under its name in the sidebar (since v0.1.54). **Your turn** lists the questions and tasks that need you, **Waiting on others** your messages nobody has answered yet, and **Decisions and updates** what was decided or said since. Click a row to open that exact message or task, then **Catch up** above it to go back to the same place. Looking answers and approves nothing.

When the work from a message of yours is out, the Inbox asks **Your ask is out. Did it work?** (since v0.1.56). **Works** records your answer. **Not yet** lets you say what's wrong, reopens the task and tells the Concierge. Both have **Undo**.

If you wrote to Yoke's support while signed in, the answer shows in the Inbox under **Support tickets** (since v0.1.56); press it to open it in your browser. A ticket sent while signed out is still answered by email.

Need more room? Click the button at the top of the sidebar to fold it to its icons. Hover over an icon to see its name. The Inbox becomes a bell with its count on it, red while something there is unread. Click the button again to open the sidebar.

**Only you can do** lists steps that only you can take, such as signing in somewhere, and choices an agent is waiting for on its screen. Click its title, or **Needs you**, to close the section; it stays closed until you open it again.

Since v0.1.59, a task listed there also says what's in the way, what your agent proposes and what you can do. **Approve** says yes, and **Undo** takes that back, though what agents did in between stays done.

If you've joined someone else's project, the messages there that name you, and the replies to yours, show in your Inbox as well (since v0.1.59). You need a project of your own on this Mac to have an Inbox.

Since v0.1.49, each project's Concierge rechecks the steps that came from a message while Yoke is open. One that's already done, or that agents decided because your Autonomy setting lets them, is crossed out with the reason, and no longer counted. **Undo** puts it back. The others say what to do in one line.

*For builders and engineers:*

**Inbox** covers the chats of every project in your sidebar, and its count is the number of items. An item is in one list only, the first it fits: **Needs you** (the questions the chat marks as waiting on you), **Mentions** (`@` and your name) or **New in your threads** (final answers to your messages). A question in a reply clears when you next write in that project's chat, whoever you write to; one that another agent sent you stays until you write to that agent. Since v0.1.47 a question in a reply can also clear once its task no longer needs you (see [Chat](https://yoke.is/docs/chat-and-board#chat)). Since v0.1.54 a question waits for you again when you delete the message that answered it. The other two lists clear once that project's chat has been on screen with Yoke in front, or when you click **Mark all read**. **Tasks that need you** lists blocked tasks you're Accountable for or Informed on, and tasks labelled `needs-you`.

The number beside a project counts the new lines in its chat from anyone but you, without progress notes. What its agents say to each other has its own count under **Agent conversations**, where a row opens the project's **Agent-to-agent chat log**. Counting starts when Yoke first sees a chat, so old history doesn't add up. Someone who has only joined projects has no Inbox and no counts.

A question waiting on you, or a blocked task under **Tasks that need you**, opens as a card instead of the chat. A question's card is read from the agent's message: a line labelled `Why:` or `Recommendation:` is taken as such; otherwise the question is what's needed and the sentence before it is why. A blocked task's card comes from its latest `Unblock:` comment, as on the Board. **Approve** on a question sends the agent that asked (the Concierge when none is named) `Approved your recommendation: "<recommendation>". Go ahead.`, or `Approved. Go ahead.` when it made no recommendation. On a blocked task it posts `Approved. Go ahead.` as a comment and tells the Concierge, as the Board's Approve does. A blocked task stays listed until the Concierge has been told. A message with a list of asks, more than one question or recommendation, a picture the card can't show, or no question that asks for your go-ahead or comes with a recommendation gets no Approve. Since v0.1.44 a card without Approve starts with the place its step names: **Show in the chat** for a question, or for a task whose step cites a message in the chat; **Open PR #N** when a task's step names a pull request GitHub doesn't say is merged or closed; else **Open on the Board**. While Yoke checks a pull request, a greyed **Checking…** holds that place. The chat or the Board stays a button on every card, except for a question asked inside another card, and **Discuss** opens a conversation with the project's lead in the card. Pull requests the card names are links.

Since v0.1.54, **Catch up**, under a project's name in the sidebar, works out its lists from the project's messages and tasks each time, and keeps nothing: opening a row never takes it off a list, only what happened to it does. **Your turn** is what the Inbox would list for the project. **Waiting on others** is your messages nobody has answered yet. **Decisions and updates** has each decision the Concierge made for you, the newest message from someone else in each thread you're in, and what the Concierge posted on its own, newest first. People you invited have Catch up too, with their own questions and messages.

Since v0.1.56, when a project has more than ten Urgent tasks, the Inbox can offer to lower to High the ones left untouched and free to work on. You choose which to lower or keep, with **Undo**. After you update, the first list takes at least a day to appear. Pressing a task in the Inbox now opens the task itself beside the Inbox, with what it needs from you first.

Since v0.1.57, a task that asks you to merge a pull request has **Review**, not **Approve**, in the Inbox and on the Board. Review opens a card that checks the pull request on GitHub first, and offers **Approve** only when that check allows it.

**Collapse the sidebar**, at its top, folds it to a 56-pixel rail of icons; **Open the sidebar** brings it back. Folded, each button's name is its tooltip, a project's square carries a dot for new lines or mentions (the counts are in its tooltip), and the Inbox is a bell with its count. The count is red while something in the Inbox is unread, and white once you've seen everything. The fold is saved for this window with the panes' widths.

**Only you can do** lists each step an agent left for you, with **Mark handled** (**Undo** puts it back), and each choice an agent is waiting for on its screen. **Needs you** and **Only you can do** both start open (since v0.1.43), and Yoke remembers on this Mac which you closed. The top bar says whose Inbox it is, such as "Ana's Inbox"; clicking that clears a search and shows the whole Inbox.

Since v0.1.59, an item there that stands for a task shows the task's latest `Unblock:` note: the blocker, the proposed fix and your steps. **Approve** posts `Approved. Go ahead.` on the task and tells the Concierge; **Undo** posts that the approval is withdrawn. One that asks for a merge has **Review** instead, and a task with no note has neither.

Since v0.1.59, **Mentions** and **New in your threads** also list messages from projects you joined: ones that name you as you're known there, agents' answers to you, and people's messages that quote yours. Nothing shows from a channel you can't read. A Mac that only joined projects, and has none of its own, has no Inbox.

Since v0.1.49, the Concierge's scheduled review of blocked tasks also rechecks the steps under **Only you can do** that came from a message, up to 60 at a time, and its own questions that you haven't answered. It marks a step handled when it's settled, or when Autonomy lets agents decide it and they did, and gives the reason. A step you put back with **Undo** isn't rechecked, and neither is another agent's question. The reviews run at most every 5 minutes; while nothing changes, what waits for you is looked at again after 1 hour, then less often, up to every 8. A project where **Review blocked tasks and assign ready work** applies has [a schedule of its own](https://yoke.is/docs/agents#work-order). All these reviews use the Concierge's own AI plan, and Stop pauses them.

## Chat

Added in v0.1.12: images saved with chat messages.

Added in v0.1.15: **Show 100 earlier** for long chats, and the **Agent-to-agent chat log**, which replaces **Show agent chats**.

Added in v0.1.16: **Cancel request** and **Resend…** on requests your agents send each other.

Added in v0.1.17: **Listen** and **Read aloud**, **Reply** to one message, and thumbs up, thumbs down and **Annotate** (called **Sketch** since v0.1.46) on images.

Added in v0.1.18: `⌘⇧R` turns **Read aloud** on or off.

Added in v0.1.19: `⌘←` goes back to where you were.

Added in v0.1.20: steer a busy agent with `⌥↩`, and take a screenshot from any app with `⌘⇧2`.

Added in v0.1.21: **Interrupt** an agent that's busy, find old messages with `⌘K`, and see the file name under a picture you sent.

Added in v0.1.22: a note when nobody has picked up your message, a line that says how far its tasks have got, an optional Google voice for **Read aloud**, and a Library icon on files and replies (see [Library](https://yoke.is/docs/chat-and-board#library)).

Changed in v0.1.22: **Reply** is a button of its own, beside Copy, and every reply is read aloud in one voice, picked in Settings.

Changed in v0.1.23: **Speak** reads each new reply aloud, and the top bar's **Read aloud** switch is gone. Until v0.1.60, `⌘⇧R` muted reply audio there.

Changed in v0.1.34: replies, and agents' answers, open in a thread beside the chat instead of filling the channel.

Added in v0.1.36: **Threads**, a list of the threads you're in from every channel; an emoji button; **Camera** in screen videos; and @-messages to an agent an Admin added from their own Mac.

Added in v0.1.37: **@** also lists people on the Yoke team.

Changed in v0.1.36: an agent's permission prompt goes to the project's lead first.

Added in v0.1.38: choose an option by its picture, and screen videos up to 10 minutes long.

Changed in v0.1.39: an agent's permission prompt stays with the project's lead, however long it takes. Rest the pointer on the line under a message with replies to read the newest ones.

Added in v0.1.40: go from picture to picture with arrows, and zoom in on one.

Changed in v0.1.41: in a project you own, a message is saved in the chat before it goes, so quitting Yoke while it sends doesn't lose it.

Changed in v0.1.42: in a project you own, a message that couldn't be sent for a day says **Not sent to …**, with **Ask again**. When an agent's message to another agent needs you, it has an **Open card** button.

Changed in v0.1.43: what other people write is larger, and an agent's routine answers are gray.

Added in v0.1.55: threads have names, and a new project's chat gives examples of what to ask.

Added in v0.1.56: **Follow** a thread or pin it, search with filters, put an agreed time in your calendar, and share a picture to X, LinkedIn or Facebook.

Added in v0.1.57: bold, lists and other formatting show in the message box as you type.

Changed in v0.1.58: **New chat** is a page where you type who it's for, Yoke tells you in the thread when something you asked for ships, and pictures have **Copy** and **Download**.

Added in v0.1.59: **instant replies**, **Search chats** above the chat, and **Move to channel**.

Changed in v0.1.60: a **Not started yet** note opens the agent's live screen, and **Read replies aloud in Speak**, in Settings, takes the place of Speak's mute button.

*For newcomers:*

Chat is where you ask for things. Type (or [say](https://yoke.is/docs/voice)) what you want in plain words, like "Make the sign-up page work on phones", and send it.

In a project on your Mac that has agents, Yoke answers you at once (since v0.1.59). You get a reply if it knows the answer, or the name of the agent it passed your message to, and the line under your message follows that agent. It uses your own Claude account, and there's nothing to turn on. When none of your accounts has room, your message goes to the Concierge, or to the agent you named, as before. Here is [what it's sent](https://yoke.is/docs/privacy#network).

Under your message Yoke shows what's happening: **Sending to …** until it has gone, in a project you own, then (since v0.1.56) **Received** as soon as it's saved, then one line that changes as an agent takes it: **Waiting for … to pick it up**, then **… is working on it** with a timer, and short progress notes along the way. The Concierge writes back in the chat when it's done. Since v0.1.51, a message that @-mentions only people shows no such line, since Yoke isn't waiting for an agent. If there's no answer to a message you sent in your own project, Yoke asks the agent again by itself for about a day, less and less often, unless the agent was interrupted. Since v0.1.54 it doesn't ask while the agent is working on your message. After five tries, a line under your message says so. A paused or held agent with your message in its queue is reminded too, and reads the reminder once it's running again. It doesn't do this for messages from people you invited. You can press **Ask again** beside that line at any time, which starts the day over. If the agent still has your message, that sends it a short reminder instead of a second copy. Messages you send while an earlier one still waits are answered together, each with its own reply.

Once your message is filed as tasks, a line under it says how far they've got: **Received**, **Assigned**, **Working**, **Blocked** or **Done**. It says Done only when all of them are.

When something you asked for ships, Yoke tells you in the same thread (since v0.1.58). The message names you, says what shipped and links to what's new in that release. In a project without releases, it says the work is live or merged, and links to what changed. People you invited are told too, about what they asked for.

In a project you own, a message is saved before it goes. If Yoke quits while sending it, the message is still in the chat when you open Yoke again. If it hadn't gone yet, Yoke sends it then, or once the agent's Mac can be reached; while everything is stopped, it waits. Once it's a day old, Yoke stops trying. If Yoke can't tell whether it went, the line under it says **Waiting for …**, and later that there's no answer. Hold the pointer over that line and it says Yoke couldn't confirm the message arrived. Yoke doesn't send that one again by itself, so check before you send it again or press **Ask again**. If Yoke couldn't send it, or it has waited a day, the line says **Not sent to …**, with **Ask again**. A message that can't be saved isn't sent, and your words stay in the message box.

If nobody has started on your message after 5 minutes, and it isn't just waiting behind the agent's other work, a **Needs you** note says so, and why when Yoke knows: the agent is paused, for example.

Since v0.1.35, a reply shows as soon as Yoke reads it, exactly as the agent wrote it. No other agent reads it first.

What other people write is a size larger than the rest. In a thread, an agent's routine answers are gray, while one marked as needing you isn't. A thin line in the chat marks where another person starts the next conversation.

To ask a different project's Concierge, type **@** and pick it from the list.

To write to someone on the Yoke team, type **@** and pick a person marked **Yoke support**. A conversation with them opens beside your project. What you write there goes to that person, not into the project's chat, and Yoke's server can read it ([what yoke.is keeps](https://yoke.is/docs/privacy#sign-in)). You need to be signed in to Yoke.

To jump anywhere, press `⌘K` or click **Search** in the sidebar, then type part of a project, task, agent, Settings section or chat message and press `Return`. A task opens on its project's Board, and a message opens in its chat. Every other shortcut is listed under [Keyboard shortcuts](https://yoke.is/docs/chat-and-board#shortcuts).

To find something that was said, press **Search chats** in the bar above the chat (since v0.1.59), type a few words and press a message to open it. It looks through the chat history this Mac has loaded and shows up to 50 messages, newest first.

When an agent replies with a table, it shows as a real table; a wide one scrolls inside the message. An agent's name in chat shows as a small badge with its icon: click it to watch that agent's screen.

Changed your mind? While your message is waiting or being worked on, click the trash can next to the working dots. The agent drops the task, and stops it if it had already started. This works for messages to a Concierge and to any agent you @-mentioned. You can cancel only messages you sent yourself, and only on the Mac hosting the project; someone invited to a [room](https://yoke.is/docs/multiplayer) can't cancel.

Wrote to an agent that's busy with something else? The line under your message says so and offers **Interrupt**, which stops the agent in the middle of what it's doing. Yoke asks first, because the step it's on is lost; **Keep working** leaves it alone. Changes it had already made stay. The agent then waits until you click **Tell it to go on**. You can interrupt any agent you @-mentioned, but not a Concierge, and only on the Mac hosting the project.

To change an agent's course while it works, without stopping it, type **@** and its name, then one line, such as "@app use the blue button instead", and press `⌥↩` (Option and Return). Yoke types your line straight into what the agent is doing, and the chat shows **Steered** under it. A steer is words only, and goes to an agent you name, not the Concierge. If the agent is asking you something, answer that first: Yoke won't steer it then. To send a file, picture or quote, send it with the [key that sends](https://yoke.is/docs/chat-and-board#send-key), and the message waits for the agent's turn instead.

To show an agent something on your screen, click the screenshot button next to the paperclip in the message box and drag over the part you want. The first time, macOS asks whether Yoke may record your screen: say yes. If you said no, open **System Settings → Privacy & Security → Screen Recording**, turn Yoke on, then reopen Yoke. If Yoke isn't in that list, click **+** and choose Yoke in Applications.

You don't have to be in Yoke to take one: press `⌘⇧2` in any app, drag over the part you want, and it's attached to the project open in Yoke, ready to send. `Esc` takes nothing.

To make a video instead, drag over part of Yoke's window and press **Video**. Tick **Camera** to appear in a round bubble in the video. You can turn the camera off and on while you record, and it goes off when the video ends. The first time, macOS asks whether Yoke may use your camera; if you say no, the video is made without it. Screen videos need macOS 15 or later.

When an agent shows you options as pictures, labelled **Option A**, **Option B** and so on, point at the one you want and press the check mark. Your choice goes back as a reply to that picture, and your latest choice stays marked.

A screenshot, drawing or file can be the whole message: once something is attached, **Send** works even with nothing typed.

You can also drop files from Finder on the message box, one or several (since v0.1.58; before, only PNG pictures worked). A dashed line shows while you hold them over it. If a file can't be attached, Yoke names it and says why. In a project you were invited to, you can attach only pictures.

Pictures stay in the chat. A picture you attach shows in your message, and an agent can put pictures in its reply, for example to show you two designs to choose between. Click a picture to see it larger; press `Esc` or **Close** to go back. If the message has more, go through them with the arrows at the sides or with `←` and `→`. To zoom, pinch on a trackpad, double-click, or press **+** and **−**, then drag, or scroll with two fingers (since v0.1.55), to move around. Pictures are still there after you restart Yoke. A picture you send shows its file name underneath; on the Mac hosting the project, click the name to find the file in Finder.

Sometimes an agent stops to ask permission, for example before it runs a command. Since v0.1.36 the project's lead sees that first and can answer yes or no for that one time. You see it when the lead passes it on, when no lead is running, when the lead is the one asking, or when it needs more than a yes or no. Since v0.1.54 that includes an agent that has stopped taking tickets. If the lead is slow, Yoke asks it again, and the agent's row says it waits on the lead. A card at the end of the chat, with an amber edge, says "\<agent> is waiting on you", shows what it wants to do, and has a button for each answer. Click one and Yoke answers for you, but only if the agent is still asking that same question.

A long chat opens with its newest 30 messages, and Yoke adds the rest of the newest 100 when you scroll up. To read further back, click **Show 100 earlier** at the top; Yoke adds them above and keeps your place. While you're scrolled up, new messages arrive below without moving what you're reading. A message you open from Memory, the Board or a link always shows, highlighted, and a question waiting on you stays in the chat however old it is. A message from the last 7 days that @-mentions you and that you haven't read has a blue mark on the line down the right of the chat: press it to go there. Ones further back than the chat shows share one mark at the top of that line, which goes to the nearest and says how many more there are.

Your agents also talk to each other. To read it, click the monitor icon beside the **Agents in** heading, or the project under **Agent conversations** in the sidebar. A project on another Mac gets its own monitor icon beside **Remote** once its agents have talked through Yoke. The **Agent-to-agent chat log** opens in a panel beside whatever you have open. It reads like a log file: one line per message, the newest at the top. A pull request in a line opens on GitHub, a task opens beside the chat, and an agent opens its live screen; click anywhere else on the line to read all of it. It shows the newest 200 lines, and **Show 200 earlier** adds more. Close it with **X** or `Esc`, and drag its inner edge to make it wider or narrower. When an agent asks *you* something, that question also shows in the chat, in red, until you answer that agent; a message to the Concierge doesn't answer it. **Open card**, on the question, shows what it needs and why, with **Discuss** and, when it asks one question that needs only your go-ahead or recommends an answer, **Approve**. A question from an agent you can no longer write to, because it was retired or belongs to another project, is answered by your next message to the Concierge.

As the Owner, you can cancel a request one of your agents sent another, or send it again. Expand the request in the log. **Cancel request** asks the other agent's Concierge to drop it. **Cancellation requested** means that notice arrived, not that the agent has stopped; if Yoke can't confirm the notice, the row says **Cancellation unconfirmed** and Yoke doesn't send it again, so check with the other agent. When Yoke can't confirm a request was delivered, the row says **Delivery unconfirmed** and offers **Resend…**: the other agent may already have it, so Yoke sends a new request only after you tick **Send as a new request** and click **Resend anyway**. The new request stays linked to the original, and **Cancel original request** cancels only the first one. Stop pauses resending, not cancelling. The log and these buttons are only on the Owner's Mac: what agents say to each other never goes to the people you invite.

To see who wrote a message, rest your pointer on their name or picture. Since v0.1.45 a small card opens with a larger picture of them, their name and, when you can write to them, **Message**. Click the name to open their panel instead.

A message that mentions you, by your name, `@all` or `@all-people`, is tinted blue across its width since v0.1.46, and your name in it stands out. In your own messages only your own name counts. The tint stays once you've read the message.

To write to someone privately, open **Help** and press **Send DM**. It starts on DROdio, Yoke's founder. Since v0.1.45, **To** at the top lets you pick someone else: the Yoke team, a person in one of your shared projects, or **Yourself**, for notes that stay on this Mac.

To hear a reply, press **Listen** beside it. Your Mac reads it in its own voices and highlights the word being read; **Stop** ends it. Choose **Speak** in the message box and each new reply is read to you as it finishes (see [Replies read aloud in Speak](https://yoke.is/docs/voice#reply-audio)). Pick the voice and speed in **Settings → Read aloud**; every agent's replies use them, and trying a voice is free. Reading aloud uses 1 credit per started 1,000 characters, at least 1 per reply, and needs AI Enabled on; with no credits, a reply isn't read. The speech is made on your Mac, so the reply's text isn't sent anywhere, unless you turn on **Use Google natural voice** in **Settings → Read aloud**. Then Yoke sends Google the text it reads, after taking out code blocks and text that looks like a secret. A web address that chat recognizes is sent as just its site's name; one it doesn't recognize is sent as it is. That voice uses credits at its own rate.

To answer one message in particular, point at it and click **Reply in thread**, beside Copy. Its thread opens over the right of the chat, and what you write there goes in it. Agents' answers go in threads too. Under a message with replies, one line says who replied, how many replies there are and when the last one came. It turns bold when something in it is new, and says in red when an agent needs your answer. Rest the pointer on it to read the newest replies, or press it to open the thread. The card scrolls, so you can read long replies in full and up to the newest 20.

**Threads**, above your channels, lists the threads you started, replied to or were mentioned in, from all the project's channels. Since v0.1.45 it starts on **Unread**, and a thread drops out once you open it; pick **All** to see the rest. **Most recent** puts the newest reply first, and **Mentions first** the threads that mention you. Ones with replies you haven't read are marked **New**. One that waits for you says **Needs you** in red. Since v0.1.46 it leaves **Unread** once you've read it, like any other, and a red line above the list says how many threads you've read need you; click it to open **All**. Since v0.1.47 a thread that needs you shows the question that waits, and opens at it. When the question is about one task that needs you, **Needs you** is a button that opens the task's card, which says what it needs (not in a project you were invited to). Click a thread to open it beside the list and answer there. Since v0.1.50, an open thread moves to each new reply while you're at its end. If you've scrolled up, it stays where you're reading, and a button at the bottom says how many new replies came in below; press it to go to the first.

Since v0.1.56 you can keep up with a thread you haven't written in: open it and press **Follow**. It joins **Threads**, with its new replies unread, and nobody is told. Press **Following** to stop. The pin at the top of a thread keeps it in a **Pinned** list below Threads, newest first. Pins are yours alone and stay on your Mac.

Since v0.1.55, a thread has a name that says what it's about, over its messages and in **Threads**. The agent that answers you names it, and since v0.1.58 the name follows the newest answer, so it says what the thread is about now. Until then it shows the first words of the message it began with. In your own project, press the pencil beside the name (**Rename thread**) to change it; a name you typed stays, and **Undo** puts the old one back.

Since v0.1.55, a new project's chat shows you how to start until its first message: what your Concierge does, and four examples. Press one to put it in the message box, change it if you like, and send it. Nothing is sent until you do. The **X** hides the examples for good, in every project.

The orange dot on the line beside the chat shows where you are in it; drag it to move through a long chat. Since v0.1.55 it moves smoothly as you scroll and stays under the pointer as you drag, and the red and blue marks for questions and mentions show over it.

Switch to another app partway through a message and, when you come back, the caret is where you left it. Since v0.1.55 that holds just after an accent such as é, or a letter from an input method, too.

A question can also stop counting as **Needs you** once the task it's about no longer needs you (since v0.1.47). That takes about two minutes, and a newer question about the task that you haven't answered can keep it waiting. It works when the question names just that one task, in its first paragraph. A question from before you had v0.1.47 can keep waiting too. If Yoke was closed for a while, a question that came meanwhile can clear before you've answered it, so look through **All** in **Threads** after a long break.

To write in a channel, click its name (since v0.1.47): the cursor goes to the message box, and an open thread closes, keeping any reply you had started. The message box says where your words will go, such as "in #General" or "in this thread". **+ New channel**, under the list, makes a new one.

Is a message in the wrong channel? In a project you own, open **More** on it and choose **Move to channel** (since v0.1.59). Its replies go along, and **Undo** brings it back. Messages can't be moved into or out of a private channel.

A **group** is a channel for some of the project's people (since v0.1.50). In a project you own, choose **+ New group** under **Groups**, beside the chat, then name it and tick its people. Only you, those people and the project's agents can read what's said there. Type **@** and the group's name, such as `@engineering`, to mention everyone in it. If you were invited, you see the groups you're in.

**New chat**, at the top of the same list, writes to a channel, a group, or one or more people. Since v0.1.58 it is a page: type who it's for, press `Return` to add the top match, write your message and press **Send**. With one person, what you said to each other before shows underneath. In a project you own, a message to several people starts one conversation you all share, and picking the same people again goes back to it. The page says who can read it; the project's agents can read one with several people. In a project you were invited to, each person gets a direct message of their own. What you typed stays if you look at something else. Writing to people is in Yoke for Mac: in a browser it offers channels and groups only. If you were invited as a Viewer, you don't have it.

To add an emoji, press the smiley at the right of the message box's tools and pick one, or type a colon and the start of its name, such as `:hap`.

Since v0.1.57 the message box shows your formatting as you type: bold, italic, strikethrough, headings and lists, with their marks dimmed. Select some words and press a button above the box, or a key such as `⌘B` for bold. `⇧↩` (Shift and Return) carries a list on to the next line. Text you paste from a page or a document keeps its headings, links and lists.

When people settle on a time to talk, an agent's answer can offer it as a card, in your time zone (since v0.1.56). **Add to my calendar** opens it in your calendar app, which asks before adding it. Each person adds their own.

To post a picture outside Yoke, open its **Share** menu and pick **X**, **LinkedIn** or **Facebook** (since v0.1.56). Yoke copies the picture, opens a new post in your browser and shows how to add the picture to it. On X and Facebook, **Paste for me…** can paste it, once you give the permission macOS asks for. That permission also covers programs Yoke starts, so give it only if you're comfortable with that. Yoke never presses Post.

You can type **@** and the name of an agent an Admin added from their own Mac, too. The message box says whose agent it is. That person approves or denies your message, unless they let people task their agents without asking. If you added an agent of your own before v0.1.36, press **Add** beside it once so it can take messages. These messages are words only: no pictures, files or quotes.

An image in chat has three buttons: thumbs up, thumbs down and **Sketch** (someone invited to a room gets only the two thumbs, and no **Listen**). A thumb sends your reaction as a reply quoting that image, so the agent knows which picture you mean. Since v0.1.50 the buttons are under the picture: point at it to see them, and on a touch screen they always show. A click on the picture only opens it. Press your own thumb again to take it back, even after an agent has read it. The agent is told, and your message says **Taken back**. Someone on an older Yoke still sees it counted until they update. **Sketch** opens the image on the canvas so you can draw on it and send it back.

*For newcomers, builders and engineers:*

`Return` sends your message, and `Shift` with `Return` adds a line. If you'd rather not send one by accident, open **Settings** and, under **Sending messages**, choose **⌘Return sends, Return adds a line** (since v0.1.49). If Settings isn't offered, click your name at the bottom of the sidebar and choose **Send messages with ⌘Return** (**Ctrl+Return** in a browser that isn't on a Mac). It covers every box you write a message in, on this Mac or in this browser, and a line under the box names the keys.

*For builders:*

The composer says "Message \<Concierge> — @ to ask another". **@** suggests other projects' Concierges and any bots in Plow chats you added with the **Plow agent** tile in Add agents, such as `@grok`; `Tab` or `Return` picks one. Each project keeps its own draft.

Since v0.1.59, in a project on this Mac that has agents, each message you write goes first to a Claude session Yoke keeps ready on one of your own Claude accounts. It has no tools and does no work: it answers, or hands the message to the Concierge, a researcher or the agent you chose, and Yoke follows it until it's answered. In v0.1.59 that covers only messages you write yourself. These go the usual way instead: messages from people you invited and answers that quote them, messages in a private channel, to several agents, only to people, or with a sketch, everything in a project moved to yoke.is, and any message while no Claude account has room. There is no switch for it alone; turning off **AI Enabled** ends it, and Stop pauses it.

A sent message shows "Sending to X" until it has gone (since v0.1.41, on the Owner's Mac), then "Received" as soon as it's saved (since v0.1.56), with one line about who has it: "Waiting for X to pick it up", then "X is working on it" with a timer and "· progress" notes. Since v0.1.51, a message that @-mentions only people has none of these waits: the Concierge still gets it, but Yoke doesn't ask again or say there's no answer. If Yoke quit first and couldn't send it since, or it has waited a day (since v0.1.42), it shows "Not sent to X." with **Ask again**. If Yoke can't tell whether X has it, the line says "Waiting for X", then "No answer from X after 10 minutes." with **Ask again** if none comes; hovering either shows "Yoke couldn't confirm that X got this message. It may have arrived: check before sending it again." Yoke doesn't send that one again by itself. A message that can't be saved isn't sent, and its words stay in the composer. With no answer, Yoke asks again on its own, 13 times over about a day: after 10 seconds, then with gaps that double each time (since v0.1.35). Since v0.1.54, no reminder goes and no count shows while the agent is at work on the message; once it goes quiet, the gaps count from when it was last seen at work. That covers only messages from the person whose Mac runs the project, and it leaves alone an agent that was interrupted. After five tries, about five minutes in, a line says how often Yoke has asked, with **Ask again** beside it, which starts the gaps over. Since v0.1.56 a red mark says when Yoke's own tries have run out. It reminds an agent that still has the message, under the same message, and sends the words again only when the agent doesn't have it. Messages you send while an earlier one is still queued join its turn, and each gets its own reply. Replies render Markdown (lists, code, bold, links); links open in your browser.

Under a message that's been filed as tasks, a line gives their state: "Received" (nobody is on them yet), "Assigned to X", "Working: X", "Blocked", "Blocked, needs you" or "Done". One blocked task makes it Blocked, and it's Done only when every task is. Point at it to see which tasks say so.

Since v0.1.58, Yoke posts in a message's thread when its work ships, naming the person who asked. Yoke goes by the pull requests on the finished task: a task that names none gets no message, and neither does work finished before you had v0.1.58.

Since v0.1.43, other people's words are 15 px, where yours and the agents' are 14. An agent's answer in a thread is gray unless the agent marked it as needing your answer or as urgent, or it asks how to read two people's requests that may conflict; a question the agent didn't mark is gray too. A line goes above another person's message when an agent's line, or the line for a thread, comes just before it. In a project you own, the time of an invited person's message comes after their role when Yoke knows it, such as "admin, 10:32". In a project you were invited to, it's the time alone, since your Yoke isn't told the others' roles.

Since v0.1.48, the time of a Concierge's reply is followed by the model that wrote it, such as "8:25 AM · Opus 5.5"; rest your pointer on it for the full name. It comes from the Concierge's own session log, usually within half a minute of the reply. Only the project's Owner sees it. A reply has no model when the log doesn't say clearly which one wrote it, or when the Concierge wrote unasked.

When nobody has been on a message for 5 minutes, one **Needs you** note says so and why: the agent isn't working on it, is paused or blocked, or has left the swarm. If the swarm can't be read, the note says Yoke can't tell whether the agent has it. Time behind the agent's other work, or under Stop, doesn't count. The note closes when the message is answered, cancelled or picked up, or when you write to that agent or the Concierge. Since v0.1.60, when the agent just hasn't started, the note says **Not started yet** and opens the agent's live screen, and if it ends while you look, a line says how. An interrupted agent isn't asked again until you press **Ask again**. A request from one agent to another gets its note only in the **Agent-to-agent chat log**: since v0.1.47 it isn't marked **Needs you**, and Yoke doesn't notify or text you about it.

Since v0.1.35, replies and outbox posts show as the agent wrote them: nothing reviews, holds, edits or labels them. Tasks labelled `needs-you` still get a check from a reviewer agent, and nothing waits for it.

The trash can behind the working dots cancels a message you sent, to a Concierge or to any agent you @-mentioned. The agent drops the task (stopping it if it had started), the message is marked **Cancelled**, and Yoke stops waiting for a reply. Cancel is available only on the Owner's Mac, and only for messages the Owner sent. Messages from someone invited show no trash can, for them or for the Owner.

A message to an @-mentioned agent that's on other work reads "Waiting for X, who is busy", with **Interrupt**. It asks first: "Escape ends X's current turn mid-step, and the step under way is lost." **Interrupt** then presses Escape in that agent's session, and **Keep working** backs out; unanswered, the question goes away after 15 seconds. The chat notes who interrupted the agent and when. No answer comes until the agent is told to go on, so your latest message to it offers **Tell it to go on** once it's idle. Yoke presses nothing when the agent is waiting on a question, is blocked or isn't in the middle of a turn, or when its screen can't be read. Only the Owner can interrupt, and never a Concierge.

`⌥↩` in the composer steers instead of queueing: a message that starts with one agent's **@name** is typed into that agent's current work, and its line reads "Steered: typed into X's current work". A steer is one line of at most 500 characters, with no attachment, paste, task reference or quote, and goes to one agent, not a Concierge. Yoke refuses it while the agent is at a question or blocked, since the line could answer the prompt; answer the prompt first, or use the [key that sends](https://yoke.is/docs/chat-and-board#send-key) to queue the message. The Owner steers; in a shared project, so can an Admin.

The chat opens with its newest 30 turns and draws the rest of the newest 100 once you scroll up and stop. **Show 100 earlier (N more)** at the top adds up to 100 more and keeps your scroll position; scrolled up, new turns arrive below without moving the view. A message opened from Memory, the Board or a reference is drawn and highlighted even if it's older than what's shown, and a question waiting on you is always drawn. A message from the last 7 days that @-mentions you has a blue mark on the line at the right edge until you read it; since v0.1.42 one older than what's shown isn't drawn, and all of those share one mark at the top ("Mentions you: … (and 2 more above)"), which opens the nearest.

The **Agent-to-agent chat log** button ("Show what the agents in this project said to each other") is the monitor icon to the right of the **Agents in** heading. A remote agent's project keeps its own log: once its agents have talked, an icon for it sits to the right of **Remote**. The chat doesn't show this traffic, but an agent's request that Stop or a running review holds back says "Held: …" there and goes out by itself once it can. The button opens a side panel beside the current view with every agent-to-agent line in the project as a collapsed row, the newest at the top: the time, then sender → recipient (or an agent joining or leaving the roster), then the text. Pull requests, tasks and agents in a row open from there, and closing a task brings the log back. With none yet it says "No messages between agents yet." It draws the newest 200 lines, with **Show 200 earlier (N more)** under them. **X** or `Esc` closes it, and dragging its inner edge resizes it, up to almost the full width of the view. An agent line waiting on you also shows in project chat, marked **Needs you** and addressed "X → you", with **Open card** for its Inbox card (since v0.1.42), and counts as waiting until you send a message that starts with that agent's name; a message to no agent answers only questions from agents that are no longer in the project. When an agent's own request to another isn't delivered, Yoke's note about it doesn't wait on you: Yoke tells the agent that sent it. Since v0.1.47 a note that one isn't picked up doesn't wait on you either.

The composer's **Take a screenshot** button captures a region you drag out and attaches it to your next message. Yoke asks macOS for Screen Recording the first time, which also puts Yoke in **System Settings → Privacy & Security → Screen Recording**. Without the permission, Yoke shows a card explaining how to turn it on instead of attaching a capture that would only show your desktop picture.

`⌘⇧2` does the same from any app, with Yoke in the background: drag out a region and it's attached to the project on screen in Yoke. It needs the same Screen Recording permission, and takes nothing while everything is stopped.

Attachments sit inside the message box, above the words; an image shows as a small thumbnail. With something attached, **Send** and the [key that sends](https://yoke.is/docs/chat-and-board#send-key) work on an empty box, and the message is the list of attached files. Since v0.1.58, files dropped from Finder on the message box attach too: any kind **Attach a file** takes, or pictures only in a project you were invited to.

Images show in the message itself: your attached images as a preview, and images an agent puts in its reply as a standalone Markdown image line with the picture embedded (PNG, JPEG, GIF or WebP). Click one to enlarge it; `Esc` or **Close** dismisses it. Since v0.1.40, the arrows at the sides, or `←` and `→`, go through a message's pictures and PDFs, the ones waiting in the message box, or a task's Media, and the viewer says which one is shown ("2 of 4"). A picture zooms up to 8 times its fitted size with a pinch, `⌘`-scroll, a double-click or **+** and **−**, and moves with a drag or, since v0.1.55, a two-finger scroll; a PDF scrolls and doesn't zoom. A sent picture's file name sits under it: on the Owner's Mac it shows the file in Finder, if the file is on that Mac; for invited people, and for files they sent, it's plain text. The image is saved with the thread, so it survives a restart even if the original file is gone. Since v0.1.41, a message, task description or comment that holds only a picture's data as text shows the picture too, or "This image can't be shown." In a project you were invited to, a picture loads when it comes near the view, in a space already kept for it. Yoke never loads an image from a web address, a file path or SVG. In a room, a message too big to share whole reaches invited people with a note in place of the image; the full image stays on the Owner's Mac.

Since v0.1.36, an agent's permission prompt goes to the project's lead first, which can answer a plain yes or no once or pass it to you; each answer is in the project's audit log. You see a prompt when the lead passes it on, when no lead is running, when it is the lead's own, or when it needs more than a yes or no. Since v0.1.39, a lead that hasn't answered is asked again after 10 minutes, then less and less often, up to an hour apart; the agent's row says it waits on the lead meanwhile. Since v0.1.54, a prompt that is yours also shows when its agent has stopped taking tickets. When an agent (the Concierge or any other) is stopped at a numbered prompt, such as a permission prompt with Yes, Yes and don't ask again, and No, and it is yours to answer, the thread ends with an amber-edged card: "\<agent> is waiting on you", the whole prompt (the command or file it's about), and one button per option. A click re-reads the agent's screen and presses that option only if the same prompt is still there; otherwise nothing is pressed and the card says so. A pressed key can't be taken back. If the top of the prompt has scrolled off the agent's screen, the card offers no buttons: answer it in the agent's own terminal (see [Live view](https://yoke.is/docs/agents#live-view)). Invited people don't see these cards.

**Listen** sits beside each reply and turns into **Stop** while it reads; the word being spoken is highlighted. In **Speak**, each reply that finishes in the open chat is read, one at a time, never over another reading. Both need AI Enabled on; with no credits a reply isn't read, since a reply is read only after its charge succeeds: 1 credit per started 1,000 characters (1,001 characters cost 2), at least 1 per reply. An invited person's window has no **Listen**. One voice and speed, set in **Settings → Read aloud**, read every agent's replies, and previewing a voice is free. Before v0.1.22 each agent could have its own; those choices are no longer used.

**Use Google natural voice**, in **Settings → Read aloud**, is off until you turn it on. It reads replies in one Google voice, at the speed you set there, and uses credits at its own rate. The text goes through Yoke's relay to Google, with code blocks and text that looks like a secret taken out. A web address that chat recognizes is read, and sent, as just its site's name: any that starts with `http://` or `https://`, and ones without it that look like a site's, such as `example.com/page`. One it doesn't recognize is sent as it is. When the relay can't offer that voice, Yoke says so and reads with your Mac's voice at the usual rate.

Hover a message for Copy, **Reply in thread** and [**More (…)**](https://yoke.is/docs/chat-and-board#more-menu). When the top of a long message is out of view, they show at the top of the part you can see (since v0.1.41). Reply in thread opens that message's thread, with the message box writing in it. Each reply is saved with a quote of the message it answers, and threads are worked out from those quotes, so replies you quoted before v0.1.34 are in threads too. A reply whose message isn't in the loaded history shows in the channel, with its quote.

Since v0.1.58, a thread is named by the newest answer in it that gives a name; from v0.1.55 until then, the first one named it for good. A name you type with the pencil comes before that one; empty the box to go back to the answers' name. Only the project's Owner can rename a thread. Invited people see the names too, except one you typed for a thread that began before you shared the project, or for one in a channel they can't read. A thread's **Secret link** carries its name.

Each image in a message gets a small toolbar: **Thumbs up**, **Thumbs down**, **Sketch** and, since v0.1.58, **Copy** and **Download**. A thumb sends a reply quoting that image; if it can't send, the composer says "Couldn't send your reaction. Try again." Since v0.1.50 the toolbar is under the image, and pressing your own thumb again sends another reply quoting it, "Took back my 👍", which removes it from the count; versions before v0.1.50 show those words as a message and keep counting it. **Sketch** quotes the image in your next reply and opens it on the canvas at its own size to draw over, across the whole window since v0.1.47. This button is the Owner's; an invited person's window doesn't offer it. A message with two or more pictures also has **Download all**, in its row of buttons. Pictures are saved to your Downloads folder and never replace a file that is there.

*For engineers:*

Since v0.1.59, a message you write may be answered at once, or handed to another agent, by an instant reply (the builder level says which messages are). Every other message becomes a swarm ticket to the sous with a preamble asking it to write its reply to `~/.yoke/replies/<message-id>.md` on the agent's Mac and to file the work as beads. Yoke polls for that file every 4 s for up to 24 h, then moves it to `shown/`. Threads are kept as `threads/<project>.jsonl` in app support. A person's message is written there before the ticket is asked for, followed by `delivery` lines that say how far it got: `saved`, `sending`, then `queued`, `unconfirmed` or `refused`. After a restart Yoke sends one still at `saved` if it's less than a day old; one at `sending` becomes `unconfirmed`, which shows only as hover text on its waiting or no-answer line, and isn't sent again by itself. `refused` after a restart shows as "Not sent to". Those lines stay on the Owner's Mac. Replies render a safe Markdown subset (paragraphs, lists, fenced code, headings, emphasis, inline code, http(s) links); raw HTML is never rendered. Bead IDs become chips linked to the Board.

Cancelling a message to a Concierge or to any agent you @-mentioned sends that project's sous a swarm notice that quotes the message (and names the cook, for a message to one) and asks for that ticket to be dropped without a reply: stopped if it started, skipped if it hasn't come up. Yoke records a `cancelled` event in the thread and stops polling for that reply. The control is offered only for the Owner's own messages.

Whether a message was picked up comes from the swarm's own record (`kitchen status --full`), looked up at most every 30 s. Two looks in a row must find nobody on it before the note is written, as an `agent_chat` line in the thread.

Interrupt reads the agent's screen, then runs `kitchen press --expect` with Escape, which presses only while the working line's interrupt hint is on that screen, so an agent whose turn just ended gets no key. It records an `interrupted` event in the thread. The Concierge checks `needs-you` tasks. Since v0.1.42 it gets one ticket for all that wait, and no other while that one is unread or being worked on. The checks are kept in `reply-reviews/` in app support, one JSON file each, and the ticket in `review-tickets.json`, both written before it goes out so a restart doesn't send it twice. `"no_reply_review": true` in `config.json` turns them off.

A steer (`⌥↩`) reads the agent's screen first and refuses while the swarm runtime marks it at a question or blocked. Then it types the line into the agent's live session and presses Enter, recording a `steered` event in the thread, with whether Enter went through. The Owner's steer spells out each named Library item on that line (title, kind, and a link's address or the file's path) within the one-line limit; an invited Admin's steer travels sealed to the Owner's app, which checks their role and steers with the Owner's checks. `⌘⇧2` is a system-wide shortcut that runs macOS `screencapture` for a region and attaches the picture as the composer's button does; for a project on another Mac the picture is copied there over the SSH bridge.

Yoke reads the screens of held agents (the swarm runtime marks an agent at an approval prompt as blocked) and of a working Concierge with each status-light read. The card's text, and the id an answer is checked against, cover the whole prompt box, from its top corner or the rule above it; an answer presses the number with `kitchen press --expect`, which presses only while the prompt's most specific line is still on screen, and writes one line to Yoke's log. Image thumbnails are made by `sips` on the Mac (160 px PNG), for a remote project only after the file passes the size check. A person's image attachment also gets a PNG preview (at most 1,600 px on the longest side and 4 MiB) stored in the message, while the swarm ticket carries only the agent-readable path. An agent embeds an image as a line of its own, `![label](data:image/png;base64,…)`, in its reply or outbox Markdown, up to 6 MiB per data URL; fenced examples stay code. Image bytes persist in `threads/<project>.jsonl`. Memory receives an image placeholder, never the bytes, and room frames keep their 190 kB limit. Screenshots run `screencapture -i`. Before the first capture Yoke calls `CGRequestScreenCaptureAccess`, so macOS prompts and lists Yoke under Screen Recording; until access is granted, Yoke shows the permission card and takes no capture.

The chat and the agent log are windowed lists: the chat opens with the newest 30 turns, then draws up to 100 when you scroll up, and the log the newest 200 lines, and each **Show … earlier** press adds one more page above, restoring the distance from the bottom. The log keeps its rows across polls, so a row you opened stays open across redraws, and it reads the same thread the chat already polls; opening it starts no new polling. Its width is saved and capped by the stylesheet, so a saved width can't squeeze the view beside it.

Since v0.1.55, the orange dot on the line beside the chat follows the scroll position instead of jumping from message to message, and the marks for questions and mentions are drawn over it. Message boxes also leave the caret alone while a letter is still being composed, so it no longer lands one character early when you come back from another app.

**Listen** and replies read in **Speak** use macOS's own voices on the Mac, and no reply text is sent unless **Use Google natural voice** is on. Before a reply plays in a Mac voice, the Mac sends the relay that reply's spoken length (a character count) and a fresh operation id with your Yoke access token, and the relay debits your credits. It refuses at zero, and then the reply isn't spoken; after a refusal, Speak reads no more replies until credits or AI Enabled come back. A double press charges once. With Google's voice, each paragraph's prepared text goes to `/api/speech` on one of Yoke's own relays, which calls Google, charges for the audio it hands back, and returns MP3 clips with word timings. **Reply in thread** stores a snapshot of the message you answer with yours in `threads/<project>.jsonl` and threads are worked out from those snapshots, so nothing else is stored or sent for them. An image's thumbs and **Sketch** each answer with a reply quoting that image, which goes in the message's thread and to the agent.

*For builders and engineers:*

Since v0.1.47, clicking a channel puts the cursor in the message box and closes an open thread, keeping a reply you had started in it. The message box names the channel, or says "in this thread". **+ New channel** is under the list of channels.

Since v0.1.59, **Move to channel**, under a message's **More**, moves a message and its thread in a project you own, with **Undo**; later replies follow. Nothing moves into or out of a private channel, nor does what was written while a channel was private. A thread waits while an agent that isn't in the new channel is working on it. Each move is a line in `channels/<project>.jsonl`. Invited people can't move messages, and a project hosted on yoke.is can't yet.

Since v0.1.50, a channel with chosen people is listed under **Groups**, private channels made before included. The Owner makes one with **+ New group**. Its name as a handle (`@go-to-market` for "Go to market") mentions its people, unless a person, an agent, a project or an earlier group already has that name. **New chat** sends one message to a channel or a group. Since v0.1.58, several people in a project you own become a group, which you can name as you start it; people you already have a group with get it there. In a project you were invited to, each person gets a separate direct message; if some fail, it says who, and pressing **Send** again goes only to them. A message it starts never counts as the answer to an agent's last question.

Since v0.1.56, Viewers can join and leave public channels too, once the Owner's Yoke has that version. In a project you own, the settings of a channel or group nobody has written in have **Remove channel** or **Remove group**; **Undo** adds it back with the same name, agents and people. One with messages stays.

In **Threads**, a thread that needs you shows the question that waits and opens at it (since v0.1.47). When the question names one task that needs you, **Needs you** is a button that opens that task's card; an invited person sees the question without the button. Once the task has needed nothing from you for two minutes, the question can stop counting, in Threads, the channel and the Inbox; a newer question about the task that you haven't answered can keep it waiting. That works only when the question names just that one task, in its first paragraph. A question from before you had v0.1.47 can keep waiting too. If Yoke was closed for a while, a question that came meanwhile can clear before you've answered it, so look through **All** in **Threads** after a long break.

## Keyboard shortcuts

*For newcomers:*

Most buttons have a keyboard shortcut. Rest the pointer on a button in the sidebar or the project bar and its shortcut shows as a small grey tag on the right. Press `⌘/` to see them all; press it again or `Esc` to close the list.

The ones you'll use most: `⌘K` to search, `⌘L` to start typing a message, `⌘1–⌘9` to open your first nine projects, and `Esc` to close a panel.

Since v0.1.55, three work with one key in Yoke for Mac: `F` to find, `C` for Chat and `B` for Build. They wait while you type, and while a dialog, a menu or a sketch is open. To turn them off, untick **One-key shortcuts, when you aren't typing** in the `⌘/` list or in Settings.

Since v0.1.56, `⌘F` opens search from every screen. In Settings it searches Settings, and in a text box or the terminal it keeps its usual meaning on a Mac.

You can narrow a search without remembering the exact words (since v0.1.56): choose **From me**, **Includes me**, **Has a link**, **Threads only** or **In Activity**, one or several. **Clear** takes the filters off and keeps your words.

*For builders and engineers:*

| Keys | What it does |
| --- | --- |
| `⌘K`, `F` or `⌘F` | Search: jump to a project, task, agent, Settings section, action or chat message |
| `⌘,` | Settings |
| `⌘1–⌘9` | Projects, in sidebar order |
| `⌘[` / `⌘]` | Previous / next project (hold to keep going) |
| `⌘←` | Back to where you were (in a text field, it still moves to the start of the line) |
| `⌘⇧C` or `C` | Chat |
| `⌘⇧B` or `B` | Board (in Build) |
| `⌘⇧D` | Deploy |
| `⌘⇧M` | Memory (in the sidebar) |
| `⌘L` | Message box |
| `↩` or `⌘↩` | In a message box: send, whichever you [chose](https://yoke.is/docs/chat-and-board#send-key) (`↩` unless you change it) |
| `⌥↩` | In the message box: steer a busy agent, so your words go into its current work |
| `⌘⇧2` | From any app: take a screenshot and attach it to the project on screen |
| `⌘N` | New project |
| `⌘⇧A` | Add agents |
| `⌘⇧I` | Invite people |
| `⌘⇧.` | Emergency stop (asks first) |
| `Esc` | Close a panel |
| `⌘/` | Show all shortcuts |

In search, `↑` and `↓` move through the results, `Return` opens one, `Tab` moves between the search field and its close button, and `Esc` closes it. Search also offers actions: Open Chat, Board, Library or Memory, Focus message box, Add agents, Invite people, Open Settings, Add project and Report a problem.

Since v0.1.49, in a menu `↑`, `↓`, `Home` and `End` move through the items. A window such as Share this Project takes the keyboard when it opens, and `Tab` stays inside it. In the terminal drawer, `←` and `→` move between tabs, and `Return` shows one.

Chat messages come last in the results, newest first, up to 50. Type at least two characters: a message matches when it holds every word, whatever the capitals or accents. Each result shows who wrote it, the matching words and the project, and opens the chat at that message. An invited person's search covers only the rooms they're in. Since v0.1.56 the filters **From me**, **Includes me**, **Has a link**, **Threads only** and **In Activity** narrow them, and you can type `is:thread` or `with:@name`. With filters and no words, search shows the newest messages that match, from the history this window has loaded.

A shortcut does what clicking its control does, so it does nothing where that control isn't offered: in a project they were invited to, only an Admin who's been let in has Memory or Ship, and Invite people needs the relay. While a dialog is open only `⌘,`, `⌘⇧.` and `⌘/` work. Most are also in Yoke's menus, under Go, File and Help.

`F`, `C` and `B` work on their own since v0.1.55, unless a text box, the terminal, a dialog, a menu or a sketch may want the letter. **One-key shortcuts, when you aren't typing**, in the `⌘/` list and in Settings, turns all three off.

*For engineers:*

One table, `src/shortcuts.json`, drives the native menus, the window's key handler, the hover tags and the `⌘/` sheet, and each control carries `aria-keyshortcuts`. Letters match the character they type, so `⌘⇧C` follows the keyboard layout; digits and punctuation match by key position. A combination with Control or Option is never a shortcut, so `⌃K` stays delete-to-end in text fields and the terminal; with Command, search is `⌘K` or, since v0.1.56, `⌘F`. A shortcut that also works as a letter alone has that letter as its `key` in the table (since v0.1.55).

## Task and memory pills

*For newcomers:*

When a message names a task, it shows as a small pill: a coloured dot (red needs you, amber blocked, green in progress, gray not started), its id, then its priority and, once it has one, its size. A big piece of work (an epic) shows a small stacked icon instead of the dot. The same pill appears in chat, in agent rows, on Board cards and at the top of a task's details. Click a pill to read the task: beside the chat, or on the Board from anywhere else. When the Concierge files your request as tasks, they appear under its reply as **Filed as**. A green pill with a memory icon is a saved memory: click it to open it in [Memory](https://yoke.is/docs/chat-and-board#memory).

*For builders:*

A bead pill reads **\[status\] \[id\] \[priority\] \[size\]**, with the id written by kind (`task-…` or `epic-…`); the size shows only once one is saved. Chat, **Filed as**, the agents panel, Board cards and task and epic headers all use this one pill. The dot uses the same four colours as agents and project squares: red labelled `needs-you`, amber blocked, green in progress, gray not started; a done bead keeps the Board's done colour. An epic's pill shows the layered epic icon in the colour of its status (red if it or a task needs you, else amber if it or a task is blocked, green under way, gray not started). The tooltip names the status and priority. An ask whose bead cites it is never marked "Not filed yet"; once answered, beads the reply didn't name show in a **Filed as** row. `mem:<key>` in a message renders as a green memory pill that opens the Memory view on that memory, ready to edit (for invited people it's only a label).

*For engineers:*

One rule decides a bead's mark (epic icon or task dot, plus colour) and one component draws it, so chat and the Board can't disagree; pills redraw when a bead's status, priority or parent epic changes. "Filed as" comes from bead descriptions that cite the message ("Yoke msg \<id>"), mapped whenever the bead list refreshes. The line that says how far a message has got reads those beads' Board columns and assignees, with the tasks under an open epic standing in for it; a reply alone never moves it. Ids match whole, so `yoke-7k2` doesn't match `yoke-7k2.4`.

## Open a message in another app

*For newcomers and builders:*

Every message, yours or a reply, has a **More (…)** menu after Copy and Reply. Under **Draft in…**, pick **Grok** or **Codex**: that desktop app opens with the message ready to send; nothing is sent until you send it there. If the message is too long for the app's link, the app opens on its own and the text goes on your clipboard to paste. If the app isn't installed, Yoke says so.

*For engineers:*

Grok uses Grok Bot's `grokbot://app/v1/prompt?text=` link (up to 1,000 characters, and only into an empty composer); Codex uses `codex://new?prompt=` (up to 8,000). Past those limits, or a 32 KB encoded link, Yoke runs `open -a` and puts the text on the clipboard. The link is built in the Rust core from the app and text; the window never passes a URL.

## Project facts

*For newcomers, builders and engineers:*

Beside the chat, the project's facts list its **Concierge**, **Folder** and **Beads**; on your own Mac, who's in the project is under **Share this Project** (someone invited as Admin has a **People** row instead, see [Multiplayer](https://yoke.is/docs/multiplayer#host)). If the folder isn't set up for task tracking yet, **Run bd init** sets it up in one click.

Added in v0.1.25: the project's **Accountable** person, in Project details.

*For newcomers:*

**Accountable**, in **Project details**, names the one person who answers for everything done in the project, agents' work included. It's you unless you pick someone else: an Admin, Team lead or Collaborator you've let in. **Undo** puts it back. People you invited see who it is in Yoke for Mac, but can't change it.

*For builders and engineers:*

Until you pick someone, the **Accountable** row in Project details reads "(project owner, by default)" after your name. You can pick yourself or any admitted Admin, Team lead or Collaborator; a Viewer can't be picked. If the person you picked leaves or becomes a Viewer, it's you again until they're back in one of those roles. Only the Owner's window can change it. The person you pick is also Accountable for any task that has no pick of its own and no epic, creator or chat message to take one from (see [Who's on a task](https://yoke.is/docs/chat-and-board#people)).

*For engineers:*

Yoke's core keeps the pick in `accountable.json` beside the tasks' picks, under the empty id no bead has, and logs each change in `accountable.jsonl`. A change carries the version it was made against, so an Undo after someone else's change is refused.

## Board

Added in v0.1.18: pick a task's **Assignee** (now **Responsible**) in its details, and the Board reopens with the list you last saw.

Changed in v0.1.22: an epic's status comes from its tasks, and a task needs someone Responsible before it goes In progress (see [Who's on a task](https://yoke.is/docs/chat-and-board#people)). A task has an **Audit log**.

Changed in v0.1.44: in a wide panel, a task's or epic's title is larger, its description comes right under it, and its status, priority, size, risk, labels and people sit in a column on the right.

Added in v0.1.25: each task in progress says when it was last updated, and **In progress, not updated in** keeps only the ones that have gone quiet.

Changed in v0.1.30: each epic sits once, in the column its tasks put it in, and the separate Epics column is gone. The filters are buttons beside the Board tab. A task has the same **Discussion** as an epic, in place of its Comments list.

Added in v0.1.38: **Deploy** in an epic's details. The Board also reopens the card you had open, and a message you typed on a card and didn't send is still there, even after you quit Yoke.

Added in v0.1.52: **+ Epic** and **+ Task**, at the end of the filters above the Board.

Added in v0.1.56: a **Status** picker on a task's card, **Undo** for every move between columns, and a link to the live session of the agent on a task.

Added in v0.1.57: **@** in a task's or epic's Discussion, and who has each message.

*For newcomers:*

The Board is the to-do list your agents keep for you. Every task the Concierge creates appears as a card in one of four columns:

- **Backlog**: not started yet.
- **Blocked**: waiting on something, often an answer or another task.
- **In progress**: someone is on it.
- **Done**: finished.

Big pieces of work (called epics) sit in the same columns, drawn as a stack of cards and numbered #1, #2 and so on in the order you want them done. Click an epic's number to pick a new place; **Undo** puts it back. Agents take the highest priority first, then what people asked for (since v0.1.51), then follow that order. An epic holding an urgent (P0) task shows first.

Click any card to read its details and its **Discussion**: every chat message about it, with the replies, and the comments left on it. Write in the box under it to post in the project's chat; start with **@** and a name to ask one agent or person. Since v0.1.50 the details and the Discussion are one scroll, so the conversation has the whole panel. It opens at the newest message, or at the details when there are no messages or the task needs you. When both don't fit, **Details** and **Chat** at the top take you to either. The **Audit log** keeps agents' progress notes and each change of who's Accountable; click it to open it. A card an agent is working on says which agent and whose agent it is. Click a message's pill in the Discussion to jump to it in the chat. A task's labels show as small chips: click one to see only the tasks with that label, and **Clear** to see them all again. To ask about a task, click the speech-bubble button beside Close: Yoke switches to Chat with `re: <task id>` at the start of your message, ready to type. Once sent, the id shows as the task's pill. A blocked task's details say why it's stuck and, after **Next**, what would get it moving: the steps an agent left, or the tasks to finish first, each with an **Open** button to jump to it. A task that needs you (red) gets the same note, headed **Needs you**. When an agent says all it needs is your go-ahead, click **Approve**; a task that asks you to merge a pull request has **Review** there instead (since v0.1.57). Agents move the cards as they work, and the Board updates by itself. You can drag a card to another column too, or pick its **Status** on its card, and Yoke tells the Concierge; every move offers **Undo** (since v0.1.56).

Since v0.1.57, **@** in a Discussion picks a person, agent, chat, task or Library item, as in the chat. Name an agent and your message goes to that one, even when another has the task. Each message shows which agent has it and whether it has answered, and the answer comes under it.

Each card in **In progress** says when it last changed, like "Last update 3 hours ago". To find work that has gone quiet, click **Not updated in** in the bar above the Board and pick a time: **Over 1 hour**, **Over 1 day**, **Over 1 week**, or **Over…** to type your own. The lane then keeps only the tasks that haven't changed for that long and says how many it hides. The **×** on the button shows them all again.

Empty Board? Ask the Concierge for something, or add a task yourself, and it shows up here.

To deploy what an epic made, open the epic and find **Deploy**. Choose one of the project's previews, see who can open it and what it costs, then press the deploy button. Yoke remembers the choice for each epic. You see this only in your own projects on this Mac, and for now only people Yoke has invited to try deploys can use it.

*For newcomers, builders and engineers:*

To add something yourself (since v0.1.52), press **+ Epic** or **+ Task** at the end of the filters, type its name and press `Return`. It opens at once, so a filter can't hide it, and **Undo** closes it again. If it can't be added, your words stay in the form. Viewers don't see these buttons, nor does anyone invited to a project on someone else's Mac, and a Board kept in Linear or Postgres has none. In a project you own, a task's card links to the live session of the agent on it, while that agent is still here (since v0.1.56).

Going back to a project's Board while Yoke is open shows the tasks it last loaded at once, then refreshes them; an invited person's Board still waits for the Owner. If the tasks can't be read in time, the last list stays on screen, with a line that says so and **Try again**. An open task keeps its last copy the same way.

Each epic has a mini board showing its tasks by column, and its status comes from them: Blocked if any task is, Done once they all are. Task and epic references appear as clickable pills in chat, and typing **@** offers tasks to mention. Click a sent task mention to read its details.

*For builders and engineers:*

A task's last update is the later of bd's `updated_at` (status, assignee, labels and other fields) and its newest comment, since a comment leaves `updated_at` alone. The **Last update** line counts on every 5 seconds; hover over it for the exact time. **Not updated in** filters tasks only, never epics, and keeps a task that has no time at all, since nothing says it moved. Since v0.1.53, a task that has just gone in progress has no time until its comments are read, and the bar says "Couldn't read last updates. Trying again…" while they can't be. **Over…** takes a whole number of minutes, hours or days. The choice is kept per project on this Mac (`localStorage` key `yoke.board.stale.<project>`). An invited person's Board shows neither the line nor the filter.

*For builders:*

The Board shows the project's [beads](https://github.com/gastownhall/beads) issues, refreshed every few seconds: four columns, **Backlog**, **Blocked**, **In progress** and **Done**, with each epic once, in its status column, as a stacked card. Each open epic shows its rank; click the badge to pick a place, with Undo. Dragging an epic card only moves it between Backlog and In progress. The filters **Show** (epics, tasks or both), **Size**, **Priority**, **Risk** and **Not updated in** are buttons in the bar above the Board; a choice shows on its button. The Concierge's work order is priority, then what people asked for (since v0.1.51), then epic rank, then age, and an epic holding an open P0 task shows first while keeping its #N. Invited people see ranks but can't change them. A card an agent is on shows "\<agent> · \<owner>'s agent" (a person assigned in bd stays). Click a card for a drawer with [who's on it](https://yoke.is/docs/chat-and-board#people), its status, epic, priority, size, risk and labels, the description and **Discussion (N)**: the chat's messages about the task, each with its replies, and the task's own comments among them by time. A message's pill jumps to it in the chat. A post from the box under it goes to the project chat, to the agent that has the task unless it opens with `@` and another name. **Audit log (N)**, above the Discussion, is closed until you open it: it holds the comments that start with `Log:`, which agents are asked to put on anything that isn't for you to answer, and each change of who's Accountable. A comment with a question mark or `Unblock:` stays in the Discussion either way. `Esc` closes the drawer. Since v0.1.50 the details and the Discussion share one scroll between the title and the message box: the drawer opens at the newest message, unless there are none or the task needs you, and **Details** and **Chat** switch between them when both don't fit. Since v0.1.44, a drawer at least 620 px wide, in a window at least 720 px high, puts the status, epic, priority, size, risk, labels and people in a column on the right, beside the description; a smaller one keeps the status under the title, and the risk, labels and people below the description. Size comes from the `size:` label. A risk chip reads, say, "High risk": point at it for what that level means. Each other label is a chip: clicking one closes the drawer and narrows the lanes to every task with that label, done ones included, under a **Showing tasks labelled …** bar with **Clear**. **Write about this in the chat**, beside Close, puts `re: <id> ` at the start of the project's draft (once, replacing a reference to another of its tasks) and switches to Chat; sent messages draw task ids as pills, as replies do. Dragging a task card to another column sets its status, leaves a comment and tickets the Concierge; dropped on Blocked, it asks why first. Invited people can't drag.

A blocked task's details show a **Blocked** section with an amber border: why, if it's "Waiting on …" other tasks or "Stalled", and **Next:** the latest `Unblock:` comment an agent left, or else the open tasks it waits on, each with **Open**. If the instructions start with "approve", **Approve** posts "Approved. Go ahead." on the task and tells the Concierge; the button goes once the task is approved. An open task labelled `needs-you` gets the same section, headed **Needs you** with a red border, with the latest `Unblock:` comment as its instructions (or a note that there are none yet) and **Approve** on the same terms. Invited people, who don't see comments, are told to ask the Owner. The Concierge is asked to leave an `Unblock:` comment on every task that's blocked or needs you, starting `Unblock: approve` when approval is all it needs.

*For engineers:*

The Board reads `bd` every 4 s. A card lands in Blocked if its status is `blocked`, it's labelled `needs-you`, `blocked` or `stalled`, or it has an open `blocks` dependency; otherwise it goes by status, except that an `in_progress` task with no assignee stays in Backlog. An epic is Done once it's closed, or all its tasks are and it doesn't need you; else Blocked if it or any task is; else In progress if any is under way or done. Epic rank is `rank` in the epic's bd metadata (`bd update ID --set-metadata rank=N`), so agents read the same order from the CLI; the first move writes 1..N down the column, writes run one batch at a time, and a batch that fails partway is put back. Only a person's pick in the rank menu changes it. The unblock text is the latest comment containing a line that starts `Unblock:`, up to the first blank line; Approve shows only when it starts with the word "approve" and no later comment reads exactly `Approved. Go ahead.` The sidebar square's rules are in [Projects](https://yoke.is/docs/projects#lights).

## Who's on a task

Added in v0.1.22. **Responsible** replaces **Assignee**.

Added in v0.1.23. Invited people hear when a task they're Accountable for or Informed on is blocked or done.

*For newcomers:*

A task's details say who's on it, in four roles:

- **Accountable**: the person who answers for it. It's always a person, and agents can't change it. Until someone picks one, Yoke works out who it is, often the person who filed the task or asked for it in chat.
- **Responsible**: the person or agent who does the work.
- **Consulted**: who should have a say in it.
- **Informed**: who should hear how it goes.

Change any of them there; **Undo** puts it back. A task needs someone Responsible before it goes In progress. Nobody yet? Pick someone, or click **Start now** to have the Concierge assign an agent. When a task you're Accountable for or Informed on becomes blocked while Yoke is open, it waits in your Inbox. If Yoke is in the background when one becomes blocked or done, you also get a notification. People you've let in are told about theirs too.

In chat, a small coloured **A**, **R**, **C** or **I** in front of a name says which of the four that person or agent is.

*For builders:*

**Accountable** is the Owner, or an Admin, Team lead or Collaborator you've let into the project's room. Until you pick someone, Yoke works it out and shows the name. Point at it to see why: "(from the epic)" when the epic has its own, "(created it)" for the person who filed the task, "(asked in chat)" for whoever wrote the message it came from, "(Accountable for the project)" for the person you picked in [Project details](https://yoke.is/docs/chat-and-board#project-facts), or "(project owner)". **Responsible** is the task's assignee in `bd`: pick a person, an agent or **Nobody**. While you're the only person in the project, **+ Invite people** is there too.

**Consulted** and **Informed** are lists in Details, of people and agents. Someone you've let in is told once when you put them on either list of a task or epic: that you're consulting them, or keeping them informed. Yoke doesn't tell an agent it is Consulted. When a task you're Accountable for or Informed on becomes blocked or done while Yoke is in the background, you get a notification. A blocked one also waits in your Inbox. The people you've let in are told about theirs too, by a notification, or a notice in the window while Yoke is in front. So is anyone you've let in whose chat message is linked in a comment on the task, other than an agent's status note or its request to you. In a browser, people are told any of this only while they're at Yoke's tab. When a task is blocked or done, Yoke also tells the agents on its Informed list, in the project's chat. It doesn't tell the Concierge. The Informed row shows who won't be told. Nobody is told when an epic is blocked or done.

A task with nobody Responsible can't go In progress. Dragging it there is refused, and **Start now** asks the Concierge to assign an agent; the task moves once someone has it. **Ask again** repeats the request, and a note says when no agent is free. In Yoke for Mac, invited people see who is Accountable and Responsible, not who is Consulted or Informed, and the Admins, Team leads and Collaborators among them can change who is Accountable. In a browser, they see only who is Responsible. Either way, their Yoke is sent who is Informed on the latest tasks that were blocked or done, whose chat message a comment on one links to, and whom you last put on either list, so it can tell them ([what's shared](https://yoke.is/docs/privacy#rooms)). When nobody has been picked and Yoke works it out from a chat message, they see the name the Owner's Mac worked out, such as "Ana", and see why when they point at it: "Ana (asked in chat)". Until that Mac has sent one, they see "Default (Dan's Mac works it out)", with the Owner's name.

Agents put `[A]`, `[R]`, `[C]` or `[I]` right before an `@` mention to say why they name someone. Chat draws it as a coloured letter, with the word on hover. You can type them too.

*For engineers:*

Responsible is bd's `assignee`. The others are Yoke's own, so an agent writing to `bd` can't change them: `accountable.json` and `arci-lists.json` (up to 40 names a list) in app support, each change a line in `accountable.jsonl` or `arci-lists.jsonl` with what was there before. Accountable's default is worked out, not stored: the epic's, unless that only falls back to the project's Accountable person or the Owner; then the bead's `created_by`, if a person; then the author of the first `msg-<id>` its description cites, skipping authors who can't be Accountable; then the person picked for the project, while they may be Accountable; then the Owner.

Yoke refuses to set a task `in_progress` with no assignee. One set that way straight in `bd` shows in Backlog. In chat, a letter is drawn only right before an `@` mention; anywhere else `[A]` stays text.

## Canvas

*For newcomers:*

Every task and epic can hold drawings. Click a card on the Board, then its **Canvas** tab, to sketch a screen, a flow or a plan. Each time, you start with a blank canvas. Nothing is kept until you click **Add to task** (or **Add to epic**). If you close it before then, Yoke asks first. A card can hold several drawings. They show as small pictures under **Canvases**, above the comments. Click one to open it again; your changes save as you go.

When a drawing is ready, click **Send to agents**. Yoke keeps a copy of it as it is right then, with a picture and a description in words, and asks your Concierge to work from it. Drawing more afterwards doesn't change what was sent.

**Export** saves the drawing as a picture or as an Excalidraw file, to send to someone who doesn't use Yoke. **Share** invites someone to draw on it with you (see [Drawing together](https://yoke.is/docs/multiplayer#canvas)). When you send a sketch as a DM, you can pick a group to tick everyone in it, then change who is ticked (since v0.1.56). Each person gets one copy, in their own conversation with you.

*For builders:*

A task or epic card's drawer has **Details** and **Canvas** tabs. The Canvas tab opens a new, blank drawing each time. **Add to task** (or **Add to epic**) saves it in the project folder, writes a PNG of it beside it for agents that read images, labels the card and comments with the file's path. The comment reaches whoever is Responsible like any other comment. Closing a drawing you haven't added asks first (**Close without adding**). A card's added drawings show as thumbnails in **Canvases (N)** above the comments. Reopen one to keep editing; it saves on its own.

**Send to agents** on an added canvas saves it, then freezes a snapshot: the scene, its picture and `brief.md`, the drawing in words (frames and their text, sticky notes and labelled shapes, arrows as `A → B`, links). Yoke comments the snapshot's folder on the card and tickets the Concierge to work from it. A blank canvas isn't sent, and while everything is stopped, Send is refused like other sends to agents.

**Export** saves the drawing as *Picture (.png)* or *Excalidraw file (.excalidraw)*, which excalidraw.com opens, to a place you pick. **Share** opens Share this Project for this card; see [Drawing together](https://yoke.is/docs/multiplayer#canvas).

The pen icon beside the screenshot button in the message box (**Draw on a canvas**) opens a canvas too, over the whole window since v0.1.47, with the channel it's for at the top. Draw, add a note if you like, and click **Send to chat** (since v0.1.48): the sketch and its note go as a message, to whoever a message written there would go to. If the message box already holds words or a file, the sketch waits there until you press Send. If the chat has moved to another channel meanwhile, Yoke goes back to the one it's for. **Sketch**, at the top of Discuss, opens the same canvas, from **Threads** too.

To send it privately instead, click **or Send as a DM**, tick one or more people and click **Send DM**. Each gets the picture and the note in their own conversation with you, and a DM can't be recalled ([where it goes and who keeps it](https://yoke.is/docs/privacy#direct-messages)). If it doesn't go to someone, the sketch stays open and names them; pressing **Send DM** again goes only to them. They need v0.1.48 or later to see the picture: an older Yoke shows only the note.

Controls that can't work inside the app are hidden: **Browse libraries**, **Publish library** and **Web Embed**. A pasted video or page link stays a link instead of becoming an embed.

*For engineers:*

Each added canvas is an Excalidraw scene at `<project>/.yoke/canvas/<bead>/<canvas>.excalidraw`, with `<canvas>.png` beside it (at most 2400 px, drawn after each save and dropped if a newer save lands first). The bead gets a `canvas` label and a comment naming the file. A scene is capped at 20 MB, pasted images included.

**Send to agents** writes `.yoke/canvas/<bead>/sends/<UTC stamp>-<canvas>/` once, atomically, with `canvas.excalidraw`, `canvas.png` when one can be drawn, and `brief.md`. It comments the folder on the bead and tickets the Concierge: "work from the canvas at \<folder>/ (brief.md first, canvas.png for layout). It's a snapshot: read it, not the live canvas." Nothing leaves the Mac that a comment wouldn't.

**Export** writes Excalidraw's own `serializeAsJSON` or a PNG through the macOS save panel; the backend checks the content and adds a missing extension. The chat box's canvas saves its PNG beside your screenshots and sends its path with the message.

The editor is bundled and runs offline. Browse libraries and Publish library (which reach excalidraw.com) and Web Embed (an iframe the app's CSP refuses) are hidden, and pasted links are not turned into embeds (`validateEmbeddable: false`).

## Library

Added in v0.1.20: the **Library**.

Added in v0.1.21: invited people can use it, files have **Open** and **Download**, and **Undo** brings back every removal from the last day.

Added in v0.1.22: keep a file you sent, or an agent's reply, from the chat; edit an item; and Admins you've invited can edit and remove items too.

Added in v0.1.46: **labels** on items, with a filter.

Added in v0.1.56: follow up an earlier item.

Added in v0.1.59: people you invite can add files on a task's or epic's card.

*For newcomers:*

The Library is the project's shelf for things worth keeping: files, pasted text, web links and voice recordings. To open it, click **Library** in the sidebar, just above Memory.

To add something, click **Upload files**, **Paste content**, **Add a URL** or **Record audio**, or drop files onto the page. Each item can be up to 25 MB. A recording is kept only when you click **Save to Library**.

To keep something from the chat, point at a file you sent or at an agent's reply, and click its Library icon.

Each item has a row of small buttons. The speech bubble puts the item in your next message as a pill, so an agent on this Mac can read it. The others copy a reference to it, open it, download it, edit it or remove it. The pencil renames an item and, for text, changes its words; **Undo** takes your last change back. Removed the wrong thing? **Undo** brings back the last one, then the one before it, for a day or until you quit Yoke.

Labels help you find things again. Yoke labels sketches, images and HTML pages by itself. To add your own, press the tag button on an item, type them with commas between, and press `Return`. Press a label on any item to see everything that has it, or press **Labels** to choose from the whole list.

To add to something you kept earlier, press the bent arrow on it and write a note (since v0.1.56). The note links back to the item, and the item lists its follow-ups with their dates. In a project shared with you, its Owner needs v0.1.56 too.

In a [shared project](https://yoke.is/docs/multiplayer), invited people see the Library too: Admins can add, edit and remove items, Collaborators can add them, and Viewers can look. Everyone can filter by label; adding or changing labels is done in Yoke for Mac, and takes the same role as editing the item. It's all kept on the Owner's Mac.

Admins, Team leads and Collaborators can also add a file to a task: open its card and press **Add files**, or drop the file there (since v0.1.59). Everyone in the project sees it on the card, and it's kept in the Library. The Owner needs v0.1.59 too.

*For builders:*

Each project has its own Library: a count, **Search the Library** (titles, text, addresses and labels), the four ways to add, and a view switch. **Compact** is a plain list, **Normal** adds the start of each text, and **Expanded** shows pictures, recordings, video and text in place. Each item says what it is, its size, who added it and when.

An item can carry up to 20 labels of your own, each up to 40 characters, besides the ones Yoke gives by itself: Sketch, Image and HTML. **Labels** lists every label in use with how many items have it. Choose several to see only items that have all of them. The pencil there renames a label on every item, and the trash takes it off every item, each with one **Undo**. An invited person can change labels only once the Owner's Yoke has v0.1.46.

The speech-bubble button adds the item to your message, and the copy button gives you the same reference to paste in a message or a memory; both show as a pill that opens the item. The agent gets a text item's words, a link's address or a file's path. That works in messages to agents on this Mac, from you or from another agent. An agent on another Mac, or one an invited person writes to, gets only the reference.

In the chat, the Library icon keeps a copy of a file you sent, or of an agent's reply as text, with any pictures in it, titled by its first line. Files are the Owner's to keep, up to 25 MB each, in a project on this Mac; Admins and Collaborators can keep replies too.

**Open** opens a link in your browser, and a common document, picture, recording, video or text file in its own app; any other file says "This file can only be downloaded." **Download** saves a copy to your Downloads folder, under a new name if that one is taken, and shows it in Finder. **Undo** brings back each removal from the last 24 hours, newest first, while Yoke stays open.

The pencil edits an item's title and, for text, its words: `Return` in the title or `⌘↩` saves, `Esc` cancels. A line then says what changed, with **Undo** for your latest edit. If someone else changed the same item first, Yoke keeps their version and says so.

Invited people can't open or download files: they preview them in **Expanded**, where a PDF shows only its type, and can open links. What an Admin or Collaborator adds is saved under their name. An Admin can also edit and remove items, with the same Undo. The Owner's Yoke has to be online. Forgetting a project deletes its Library.

Since v0.1.59, Admins, Team leads and Collaborators can add files on a task's or epic's card in Yoke for Mac, with **Add files** or by dropping them there. The file is saved in the Library on the Owner's Mac, under their name and labelled with that card. An Owner's Yoke older than v0.1.59 refuses it and keeps nothing.

*For engineers:*

Items are plain files in app support on the Owner's Mac: `library/<project>/items.json` lists them and `library/<project>/files/<item id>.<ext>` holds each one's content. A link is only its address; Yoke fetches nothing. A removed item's file, and the words an edit replaced, are kept for 24 hours and deleted at the next change after that. Each edit, removal and Undo adds a line to `library/<project>/changes.jsonl`: who, what, the item, and its title and file before.

A reference is `lib-<ULID>`. When a message to an agent on this Mac names one, unless someone invited sent it, the ticket ends with the item's title and kind, then a text item's text (up to 16 KB each and 48 KB a message; past that, its path), a link's address, or a file's type, size and path. A steer is one line, so it names the item in brief: title, kind, and the address or path.

A download is marked as downloaded, so macOS checks it when it's first opened, and it never overwrites a file. An invited person's lists, previews and adds travel as sealed `presence` frames, which the relay passes only to members who are online and never stores. The Owner's app checks their role with the relay on every add, edit and removal, refuses their adds past 1 GB or 5,000 items, and takes about 2 MB a second from an invited person after a first burst.

## Memory

Added in v0.1.15: **Edit** and **Delete** with **Undo** on saved memories, and a side panel for the Memory map.

Changed in v0.1.56: a **Timeline** and a **Graph**, one at a time, and a filter for who created a memory.

*For newcomers:*

Open Memory from its row in the sidebar, just above Search. It shows what your team decided, remembered and agreed to do, and who said it. Every item names the person it came from and has an **In chat** button that jumps to the message. When an agent said it on someone's behalf, it shows both, like "Marcus Webb via crawler". When an agent only repeats back what you just said ("Saved as …"), the memory or decision shows once, credited to you.

Since v0.1.56, **Timeline** and **Graph** at the top switch between a list by date and the Memory map. To see only what one person or agent created, pick their name in the list that starts on **Everyone**.

There are two kinds. **Saved** memories are the ones your agents keep and read before they work; you can edit them and set how important they are. **Found** items are picked out of the chat by [Sparkle](https://sparkle.ai), only for projects you turn on in **Settings → Memory**. Memory reads new chat using your Yoke credits. When credits aren't available, it uses a Sparkle key you saved in an earlier version, if you have one (never while AI Enabled is off), and says "Using your own Sparkle key instead of Yoke credits."; Sparkle then bills your own Sparkle account. With neither, it pauses and keeps showing what it already found. Nothing is sent to Sparkle until you turn a project on.

Don't want a found item? Click **Dismiss find**. **Undo dismissal** brings it back. Settings shows how often each kind of find gets dismissed and suggests switching off a kind you mostly dismiss; it never switches anything off itself. This feedback stays on your Mac.

Each saved memory has a pencil and a trash can. Click the memory or its pencil to change its words or how important it is. Click the trash can to delete it: Memory says it's deleted and offers **Undo**, which puts it back with its words and importance. Undo won't overwrite the memory if someone saved one with the same name since.

Click a group on the Memory map (**Graph**), like Preferences, or any single thought, and it opens in a panel beside the map. A group's panel lists everything in it, not just the few the map shows. Close the panel with **X** or `Esc` to go back to the whole project, and drag its inner edge to make it wider or narrower.

*For builders:*

The Memory view (the sidebar's Memory row, above Search, or `⌘⇧M`) shows a **Timeline** or a **Graph**, one at a time since v0.1.56. The Timeline is vertical, newest first, with cards beside a line. A filter narrows either to who created a memory: everyone, all people, all agents, or one of them. Opening an item in the Timeline shows its detail beside it. Picking a group or a thought on the Memory map opens a side panel ("\<group> panel" or **Thought detail**) with **X**, `Esc` and a draggable inner edge; a group's panel counts and lists every thought in the group, not just the five the map shows. Each item is marked **Saved** or **Found** and credited to the person who defined it: what an agent did at someone's request is credited "\<person> via \<agent>", and something an agent raised unasked is credited to that agent. **In chat** appears while the thread still holds the message.

Saved memories are the project's `bd memories`, highest priority first. Editing changes the text and a priority (none, P0–P4) and writes back with `bd remember`, so every agent sees it. Each saved row has **Edit mem:\<key>** (pencil) and **Delete mem:\<key>** (trash). After a delete the list shows "Deleted mem:\<key>." with **Undo**, which restores the memory's text and priority unless that key was saved again since; a failed undo says "Couldn't undo: …". Found items come from Sparkle: tick a project under **Settings → Memory** ("\<project>: chat + agents + sessions"), which sends the project's chat, its agents' conversations with each other (their requests, final replies, tickets and reports) and, since v0.1.30, their terminal sessions, with passwords, API keys and invite links hidden first. Every box starts unticked. A project ticked before v0.1.30 keeps sending what it did: until you press **Send terminal sessions too** (or **Send agent conversations too** in Memory when neither was allowed yet), its terminal sessions aren't read or sent. Memory asks once. Before sending new lines, Yoke asks its service for a credit allowance sized to them and gets back a Sparkle key that lasts two minutes and is held only in memory; the service sees usage counts, never the chat. With AI Enabled off, no allowance or a Sparkle failure, the view says so in one line, Found items already read stay, and saved memories still show. When no credit allowance comes back, for any reason, Memory falls back to a Sparkle key saved by an earlier version, but only while AI Enabled is on: it appears as **Legacy Sparkle key** ("Saved in Keychain; used when credits aren't available"), with **Remove**, and the view says "Using your own Sparkle key instead of Yoke credits." With no saved key, Memory stays paused with the reason. **Dismiss find** hides a found item and records who dismissed it and when, on this Mac; **Undo dismissal** restores it. Settings counts each kind of find, how many were dismissed and the dismiss rate across the projects you ticked, and suggests considering switching a kind off when most of its finds are dismissed. Sparkle finds memories only for an organization with a live custom moment named `memory`; without one, the view says so and that whoever manages your Sparkle organization can add it, and until then Sparkle finds only decisions and actions.

An agent's memory or decision is left out when, in the same message, the person said one of that kind and the two share at least two words of four letters or more, so a "Saved as mem:…" or "Noted: …" reply doesn't double it. A different memory the agent adds, one it writes where the person said none, and every action still show. Counts and filters use the same list.

*For engineers:*

When you open Memory for a ticked project with AI Enabled on, the core first asks the relay to reserve credits for the new lines (`/api/memory/authorize`, signed in to Yoke) and gets back a Sparkle key that expires within two minutes; it closes the reservation afterwards (`/api/memory/settle`), so unused credit goes back. The relay sees counts, not chat. Without a reservation, and only while AI Enabled is on, it uses the Sparkle key saved in the Keychain by an earlier version, if there is one, and Sparkle bills that key's account; otherwise Memory shows its cached result as paused. Dismissals are kept in the project's local Memory cache and deleted with it. Since v0.1.53, Memory leaves out what it found in a chat message that was deleted; the find stays in that cache, and Sparkle keeps what it was sent. Yoke then sends new lines from its latest 300 chat lines, each with its speaker, to the project's live Sparkle conversation. Those include the agents' conversations with each other (requests, final replies, and the tickets and reports Yoke records from the swarm; at most 100 of the 300, never progress or roster notes), except for a project ticked before v0.1.15 whose Owner hasn't yet pressed **Send agent conversations too** in Memory. For a project whose Owner allowed terminal sessions, it also reads each agent's screen, at most once a minute, keeps only the new lines with key-like text redacted in `memory/transcripts-<project>.json`, and sends them as that agent's turns, at most 50 of the 300; without that yes the screens are never read. Each line is sent once, and Yoke reads the conversation's stream for what Sparkle finds. It keeps the result in `memory/<project>.json` in app support; unticking or removing the project deletes that file and the kept session lines. Sparkle keeps what it's sent. A saved memory's priority is a leading `[P0]`–`[P4]` in its text, and its credit is a trailing `(said by NAME, YYYY-MM-DD HH:MM UTC, yoke message ID)`, so both survive in bd and show in `bd prime`. Editing keeps the original credit; an uncredited memory is credited to the Owner on first edit. Delete runs `bd forget <key>` with you as the actor and keeps a copy of the memory for Undo; **Undo** writes it back with `bd remember --key <key>`, text, priority and credit included, and refuses if the key exists again.

The note about a missing `memory` moment comes from Sparkle's `GET /moments` (paged), with that reading's short-lived key, only when a read finds no memories. If that check fails, or the list can't be read whole (past 20 pages, a repeated cursor, or an item Yoke can't read), no note is shown.

## Credits and AI Enabled

Changed in v0.1.14: credits have their own **Credits** section near the top of Settings.

*For newcomers:*

**Settings → Credits** shows how many credits your Yoke account has (1 credit is $0.01) first, then a line saying whether credit-based AI is available, then a switch, **AI Enabled**, which is on unless you turn it off. Credits pay for [Memory](https://yoke.is/docs/chat-and-board#memory); the page lists its price, 3 credits per minute of Sparkle's measured chat use. Sharing projects is free ([fair use](https://yoke.is/docs/multiplayer#sharing-cost)). Your agents keep using their own Claude, Codex and other accounts.

If you run out, credit-based AI pauses and picks up again when credits are added. If you turn the switch off, it stays off, even when credits come back.

*For builders:*

**Settings → Credits**, right after Autonomy, shows the signed-in person's credit balance in large type, a status line ("Credit-based AI is available.", or why it isn't), a **Refresh balance** button and the **AI Enabled** switch. The switch is on by default and saved on this Mac. Credit-based AI is available only when the switch is on and the balance is above zero: it pauses at zero or when the balance can't be read, and resumes when credits return, but a deliberate Off stays off. The switch can still be changed at zero or while the balance is unavailable. The balance refreshes every 30 seconds while Settings is open. You need to be signed in to Yoke to see it. Memory asks for a credit reservation before each reading. The page lists Memory's price as 3 credits per minute of Sparkle's measured chat use and says unused reserved credits are returned after each reading.

*For engineers:*

The core reads `GET /api/credits` on the trusted relay with the Clerk access token as a Bearer, and returns only the balance in units (1,000,000 units per credit) and whether credit-based AI is active. A failed read never counts as free credits, and no token or upstream response body reaches the window. The preference is saved in Yoke's settings in app support; a failed save keeps the previous choice and says so.

Next: [Projects and remote Macs](https://yoke.is/docs/projects)

Source: https://yoke.is/docs/chat-and-board
