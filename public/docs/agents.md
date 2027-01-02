# The Concierge and agents

Every project has one Concierge and any number of agents working for it.

## The Concierge

*For newcomers:*

The Concierge is the AI you talk to. Think of it as a chief of staff: you tell it what you want, and it decides which agents should do the work, hands it out, checks the results and reports back. You never have to manage the other agents yourself.

It can also pass work to agents you've added from your Plow chats, such as Grok, and read their answers.

The Concierge always stays on the job. It is never retired.

*For builders:*

The Concierge is the project's lead agent. Your chat messages go to it, except those Yoke [answers at once](https://yoke.is/docs/chat-and-board#chat) or hands to another agent (since v0.1.59); it breaks the work into tasks on the [Board](https://yoke.is/docs/chat-and-board#board), brings in other agents for them, and replies in the chat. It's shown as "Concierge" unless the project gives it another name. It's never retired, by hand or automatically.

Besides swarm agents, the Concierge can hand a task to any agent you added from a Plow chat (the `@` names, such as `@grok`) and read its answer, when the project's swarm is on this Mac. Its reply names the agent it asked.

The Concierge can also hand project work to a Plow agent on its own. Yoke records the message, its destination and the attempt in the project chat before sending, then records whether it arrived. It honors Stop right up to the send, and never sends an attempted handoff again by itself, even after a restart or a lost reply.

*For engineers:*

The Concierge is the swarm's **sous**. It's labelled "Concierge" unless the project has a `chief` name set in `projects.json`. Chat messages that instant replies don't answer or hand to another agent (since v0.1.59) are delivered to it as swarm tickets (see [Chat](https://yoke.is/docs/chat-and-board#chat)). It's excluded from manual and automatic retirement.

For a Concierge whose swarm is on this Mac, each message's preamble lists the Plow-chat agents (`@alias: chat cht_…`) and the `plow` command that reaches them, quoted for the shell and with `PLOW_HOME` when Yoke has one set. A task is written to a file and sent on stdin with `plow chat send`; the answer is read with `plow chat read` (JSON, newest first, its own messages marked outbound). A send is tried once, so on exit 5 the Concierge reads the chat before sending again. The block is left out for a swarm on another Mac, for a message from someone invited to the project, and when no agents are set up or `plow` isn't found.

## Agents

*For newcomers:*

The other AI helpers in a project are listed under **Agents in** your project's name. Each agent's icon is coloured to show what it's doing, the same four colours as the project's square in the sidebar:

- **Red**: stuck, or waiting on you, for example for an answer to a question it asked.
- **Amber**: paused, or its task is blocked.
- **Green**: working.
- **Gray**: idle, waiting for work.

Point at the icon to see why it has that colour. Click an agent to open its row: you see its task, what it's doing and, if it isn't yours, whose agent it is. Click the icon or the arrow to close the row again. While it's open, click the name to give the agent a friendlier one.

If a project's agents aren't running and Yoke can't restart them safely, the panel and the chat say so. Since v0.1.45, **File a ticket** there reports it to Yoke's support, and **Troubleshoot in Claude Code** gives you one text to copy and paste into Claude Code in Terminal, opened in your project's folder. Since v0.1.58, when Yoke tried to start them and couldn't, the ticket opens with a short list of facts, such as versions and the step that failed, in a box you can edit. What the box shows is what goes with your message, and nothing is sent until you press **Send report**. It holds no chat, names or log unless you type them in.

If you have more than one Mac, the panel lists you, then **This Mac**, then your other Macs. Since v0.1.46 it keeps that order when a project's agents aren't running, with the message about it under **This Mac**. In a project with jobs turned on, press **All agents** to see that list.

*For builders:*

The **Agents in \<project>** panel lists the agents in the project's swarm, with an icon for its kind (Claude Code, Codex, Gemini, Antigravity or Grok). The icon's colour follows the project square's rules, in this order: **red** when the swarm holds the agent, a question it asked awaits your answer, or its task is labelled `needs-you`; **amber** when its task is in the Board's Blocked column, or the swarm can't run it (it's paused, for example); **green** working; **gray** idle. The tooltip names the reason, for example "working, waiting on your answer".

The icon, arrow and name are one button that opens the row. In an open row, the icon or arrow closes it and the name renames the agent (up to 40 characters). Yoke remembers which rows you opened. A closed row shows the agent's role and, if the swarm holds it, why. An open one adds its model, its task's pill, its owner and the [line it's working on](https://yoke.is/docs/agents#live-view).

The owner reads "\<name>'s agent", then the Mac it runs on, and is left out for your own agents on this Mac. An agent added with **Add agents** belongs to whoever is signed in to Yoke; one the Concierge hired belongs to the person signed in when Yoke first sees it. With nobody signed in, the owner is this Mac's account name. Since v0.1.46, once you sign in Yoke asks whether those agents are yours. Until you say yes, it won't move them off a Claude account that has reached its limit. Your answer covers only the agents it asked about, and has an **Undo**. People invited to a room see the owners too.

A project on another Mac can be listed with your agents instead of your projects: click **Show it under Remote** at the top of its agents panel. Its agents then show under **Remote** in every project's panel, and open, close and rename like this Mac's, without a live screen or a ⋯ menu. The project's own ⋯ menu there has **Rename** and **Forget**, and its name opens its chat.

Since v0.1.44, a working agent on another Mac shows the task it claimed on the open project's board, with its priority and size, when its ticket doesn't name one. When Yoke can't show the task, the row says why: **No task found in this project**, **Can't tell which task** (another agent could have made that claim) or **Task not read**.

*For engineers:*

The panel is `kitchen status`, refreshed periodically. Agent kind comes from the swarm runtime's `backend` field. The colour uses the same helper and precedence as the sidebar square: held, a marked question after your last message or a `needs-you` task, then a Blocked-column task or a swarm problem, then working, then idle. An agent's task is the bead its ticket starts with, else the one it has claimed. Owners are kept in `owners.json` in app support, one per cook, written once and never recomputed; retiring a cook or hiring its name again moves the old owner to a `past` list, kept as the audit trail. If sign-in can't be read, nothing is recorded. The Owner's snapshot carries owners to the people invited; they never supply one. Display names are local only, in `agents.json`; which rows are open is in WebView localStorage (`yoke.agents-open`).

*For newcomers and builders:*

To see what your agents are building before it's finished, click the pictures button at the top of the panel. **Latest pictures** (since v0.1.45) shows the newest picture each agent saved of its work, with its task, and looks for newer ones every 15 seconds. Click a picture to see it large. If one is going the wrong way, press **Write to** under it to tell that agent. An agent whose work can't be seen, or that hasn't saved a picture yet, has none.

*For builders and engineers:*

Latest pictures reads what agents save with `~/.yoke/keep-busy/progress-picture.sh`, which their tickets name: one JPEG per agent, at most 960 px wide or high, in `~/.yoke/progress/` on the Mac it runs on, deleted the next time the project's pictures are read once nothing has replaced it for a week. Your own panel shows your other Macs' agents too, read over ssh. An invited Admin has the button as well: their Yoke asks yours, end-to-end encrypted, and gets only the pictures of the agents you share with them, none from your other Macs, and no **Write to**. Both need v0.1.45. Yoke doesn't check what a picture shows; agents are told to save none with secrets, private data or work asked for in a private channel.

## Adding an agent

Added in v0.1.23: a connected **Session** can receive project messages, and Yoke gives you a setup command for Claude Code or Codex.

*For newcomers:*

The Concierge brings in the helpers it needs, but you can add one yourself: click **Add agents**, the plus by the Agents heading, and pick the kind you want. If you have more than one Claude or ChatGPT subscription, choose **Sign in to another Claude account…** or **Sign in to another ChatGPT account…**, sign in on the page that opens, and Yoke remembers it. When you add a Claude agent, pick which account it runs on. If Claude Code isn't signed in, the Add agents window offers **Sign in to Claude…**: sign in in the Terminal window that opens, then click **Add** again.

A Claude agent, or a Codex one (ChatGPT's coding agent), also has **Model** and **Effort**: which of that service's models it uses, and how much effort it puts into each answer. Leave them on **Default** and Claude or Codex picks. Yoke remembers what you chose for the project's next agent of that kind, and the agent's row shows it when you open it, for example "eng · Opus, high effort".

Have projects on another of your Macs? Each Mac has its own logins. Since v0.1.54 you can sign in to one there from here: in **Settings → Accounts**, under **Accounts on your other Macs**, press **Sign in to another Claude login** beside that Mac, sign in in your browser and paste the code. **Remove** takes away a login you added this way.

Grok can't work inside a project yet. To ask it things from the chat, put Grok in a Plow chat with your Plow agent, then click **Plow agent** in Add agents and pick that chat. You can then type **@grok** in the message box.

Choose **Session** to connect a Claude Code or Codex session you run yourself. Copy the setup command and run it where the session runs, then restart the session. It can send requests to the project's agents and read messages addressed to it.

*For builders:*

Use **Add agents**, by the Agents heading, to hire an agent into the project's swarm. The Claude and Codex tiles have an Account row: **Sign in to another … account…** shows a sign-in link you can **Open in browser** or **Copy link** to use any browser or profile (Codex shows a one-time code too). A Claude agent can run on this Mac's login or on any saved account; the picker shows each account's usage and starts on this Mac's login unless a saved account has more headroom; since v0.1.52, one Yoke hasn't read yet counts as empty. Saved Codex accounts are listed but can't run agents yet, because the swarm runtime runs every Codex agent on one login. Swarms on another Mac get no picker, but since v0.1.54 you can add a Claude login to that Mac from here (below). Under the Account row, **Model** and **Effort** choose the new agent's model and how much effort it puts into each answer, or leave them on Default. When a hire comes back signed out, **Sign in to Claude…** opens Claude's sign-in in Terminal, using Claude Code wherever the check found it, so an install under npm's global folder, mise, asdf, volta or bun works too. **Plow agent** lists the Plow chats this Mac's Plow agent is in and adds the one you pick as an `@` name in the composer; that is how Grok is reached. The Grok tile itself says Grok can't join the chat yet and offers **Open Grok Bot**, its desktop app, and the Codex tile can also open the Codex app.

Since v0.1.54, **Settings → Accounts** has **Accounts on your other Macs**: **Sign in to another Claude login** beside a Mac shows a sign-in link to open or copy, and a box for the code the page gives you. Claude keeps the login on that Mac. **Remove** takes away a login you added this way.

Claude Code reads `CLAUDE.md`, not `AGENTS.md`. Pick a Claude agent for a project on this Mac whose folder has only `AGENTS.md`, and the Add agents window offers **Point CLAUDE.md at AGENTS.md**: one click writes a `CLAUDE.md` with the single line `@AGENTS.md`. **Undo**, at the top of the project's chat, deletes it while it still holds just that line.

Under **Session**, enter a name and click **Connect**. Pick Claude Code or Codex and copy the setup command. Run it from the session's working folder on the project's Mac, under the macOS account that owns the project, then restart the client. The session can send requests, see which agents it can address and read its inbox. Project agents can reach it at `@name`. In the Agents panel, **Sessions** lists connected sessions. Use a session's ⋯ menu to show its **Setup command** again or **Disconnect** it. Only the project owner can connect or disconnect a session.

*For engineers:*

Claude sign-in runs `claude setup-token` in a pseudo-terminal with a fresh `CLAUDE_CONFIG_DIR` and a `BROWSER` stub, so Yoke captures the link instead of opening it; the token goes straight into the login Keychain, and Yoke's files keep only the account's id, label and folder. Codex uses `codex login --device-auth` in a fresh `CODEX_HOME`. One sign-in at a time, 15-minute limit, and the CLI's whole process group is stopped on cancel or timeout. A Claude agent on a saved account starts through a small launcher that reads its token from the Keychain; on swarms with `hire --account` it's named in `kitchen.json`, otherwise a `claude` shim in the swarm's `bin/` routes only the cooks Yoke hired on that account. Removing an account deletes its token and routes.

On another Mac, the sign-in runs `claude auth login` there over SSH, in a new folder only its owner can read. Claude keeps the login on that Mac: Yoke never reads or copies it, and logs neither the link, the code nor the email. The login is then named in that Mac's `kitchen.json`, which lets agents start on it. One sign-in at a time. If the swarm runtime there is too old to start agents on a second login, its row says to update it first. **Remove** deletes the entry, its folder and what Claude saved for it.

The check in Add agents finds `claude` on the swarm runtime's PATH, then the login shell's, and prints the path it found as `runtime=<path>`. When a hire on this Mac comes back signed out, Yoke keeps that path in memory (only an absolute path to an existing file named `claude`), and the sign-in tries it after its usual folders.

Model passes the swarm runtime's own `--model` shorthand to `kitchen hire` (`fable`, `opus` or `sonnet` for Claude; `sol`, `luna` or `astra` for Codex), which the runtime resolves to its newest model of that kind when the agent starts, so the list doesn't go stale. Effort passes `--effort` (`low`, `medium`, `high`, `xhigh` or `max`). Default passes neither. Each project's last choice for each runtime is kept in `agent-models.json` in app support; a saved model the list no longer offers goes back to Default.

A connected session sends a request the way agents do: it writes a file ending in `.md` to `~/.yoke/outbox/<project id>/` on the project's Mac, under another name first and then renamed, so Yoke never reads half of one. The project's id is in `projects.json` in app support. The first line is `<!-- yoke:agent-chat -->`, and the second is one line of JSON: `{"from":"Dragon","text":"@app which port does the relay use?"}`. `from` is the connected name, spelled the same. A name is up to 40 letters, digits, `-` or `_`, and can't be one an agent, a Concierge, another session or an `@project` name already has. It isn't a password: anything that can write to that folder can use it. Names are kept in `session-members.json`, and each change is a line in `session-members.jsonl`.

The setup command registers the bundled `yoke-session` helper as a local MCP server. Its `post` tool queues an addressed request, `inbox` reads and takes waiting requests, answers and cancellations, and `agents` lists the project's addressable names. The inbox lives at `~/.yoke/sessions/<project id>/<session name>/inbox/` on the project's Mac. Claude Code can receive a waiting-message alert when its channel is enabled.

The `CLAUDE.md` pointer never replaces a file or link that's already there. It's logged in `project-actions.json`, and taken back out if it can't be.

## Agent instructions

*For newcomers:*

Every agent you add starts with a set of instructions: how it should work. Change the starting instructions in **Settings → Agents**. To change one agent's own, click the **⋯** next to it and choose **Instructions**, or **Reset instructions** to go back to the Settings text. The change takes effect the next time that agent starts.

Sometimes Yoke has suggestions for these instructions, from a weekly look at what works well for agents. They show in **Settings → Agents** under **Recommended updates**, each with what it would add or change and why. Click **Accept** to use one or **Skip** to leave it. Nothing changes until you accept, and **Undo** takes it back.

*For builders:*

**Settings → Agents** holds the instructions every agent added from Yoke starts with; it starts out as the swarm runtime's `eng` role, and agents you already have keep their own. Each agent's **⋯** menu has **Instructions** (its own text, or a copy of the default) and **Reset instructions** (shows the default before you confirm). Changes apply when the agent next starts; a Codex agent keeps what it started with, so its change applies when it's added again. The Concierge has no menu, because its instructions are the swarm's own, and invited people see no menus.

When the weekly instruction scan has left suggestions, **Settings → Agents** lists them under **Recommended updates**: each names its target (the instructions for new agents, or an `AGENTS.md` or `CLAUDE.md`), the text it adds or replaces, why, and its source. **Accept** applies it, **Skip** sets it aside, and **Undo** reverses either. Yoke applies nothing on its own.

*For engineers:*

On a swarm that supports it, Yoke hires with `kitchen hire --instructions FILE` and edits with `kitchen instructions NAME --set FILE`. On an older swarm it writes a role file for that one agent in the swarm runtime's roles folder (its name carries a hash of the swarm and agent names) and hires with that role; an agent an older swarm hired with another role shows its text read-only. The default is a plain file in Yoke's data folder; an empty or non-text file falls back to the seed text, and any other read error is reported rather than replaced.

The scan writes one JSON file per run to `instruction-updates/` in Yoke's data folder (format in the header of `src-tauri/src/instruction_updates.rs`); decisions are kept beside it in `instruction-updates.json`, so a scan can't overwrite them. A target is the default instructions or an existing `AGENTS.md` or `CLAUDE.md`, written through a link and keeping its permissions; no other file can be one. A replace needs its text to appear exactly once. Every accept and undo is logged, and Undo restores the earlier text while the file still holds what Yoke wrote, even after the scan file is gone. A source opens in the browser, and only if it's a web address. If an accept changes the default while the editor above has unsaved edits, Settings says so rather than replacing them.

## Risk levels and merge approval

*For newcomers:*

Your Concierge rates every task it files as **Low**, **Medium**, **High** or **Very high** risk. You decide what each level means in **Settings → Risk levels**. Which ones need your OK before an agent merges the work is part of [Autonomy](https://yoke.is/docs/agents#autonomy).

**Ask before merging at**, under **Fine-tune this level** in **Settings → Autonomy**, starts at **Medium**: agents merge low-risk work by themselves once its checks and reviews pass, and ask you first for anything Medium or above. When they ask, the task shows on the [Board](https://yoke.is/docs/chat-and-board#board) as needing you, with an **Approve** button. Pick **Very high** to be asked only about the riskiest work.

At YOLO, a pull request that someone you invited as an Admin asked for can merge below that level too, without waiting for you (since v0.1.34). To turn that off, open **Settings → Autonomy → Fine-tune this level**.

*For builders:*

**Settings → Risk levels** has four editable definitions (Low, Medium, High, Very high), saved on this Mac with **Save risk levels**. The **Ask before merging at** threshold is in [Settings → Autonomy](https://yoke.is/docs/agents#autonomy). Both are included in every message to your Concierges, so a change applies to their next message. Each task is rated with one `risk:low`, `risk:medium`, `risk:high` or `risk:very-high` label.

Below the threshold (Medium unless you change it), agents merge after checks and reviews pass. At or above it, they label the task `needs-you`, post `Unblock: approve merging …` with the change and its consequences, and wait for your approval before merging; the Board's **Approve** answers it. A message from someone invited doesn't authorize a merge, with one exception since v0.1.34: at YOLO, a pull request that an invited Admin asked for can merge below your threshold without waiting for you. To turn that off, open **Settings → Autonomy → Fine-tune this level**. Other irreversible steps still ask whatever the threshold.

*For engineers:*

Definitions and threshold live in `risk-levels.json` in app support (each definition 1 to 8,000 characters). The Concierge preamble reads the file for every message and carries the definitions, marked as data rather than instructions, and the merge rule for the current threshold. A file saved before the threshold existed loads as Medium. If the file can't be read, Settings shows the defaults with a repair notice and sending waits until you save, rather than quietly changing the policy.

Since v0.1.34, at a YOLO the Owner picked, a pull request that an admitted Admin asked for follows the merge threshold like the Owner's own, unless the Owner turned that off (`owners_merge` in `src-tauri/src/risk.rs`).

## Autonomy: how much agents do without asking

Added in v0.1.21: see what agents are told at each level, and put it in your own words.

*For newcomers:*

**Settings → Autonomy** sets how much your agents do before they ask you. Drag the slider to one of its five levels, then click **Save autonomy**. A level you didn't save isn't kept. Text you typed in Settings is, since v0.1.44: it's still there after you leave Settings or restart Yoke. Where text needs saving, a note says it isn't saved yet, with **Discard** to go back to what's saved. Yoke never keeps an unsaved password or key.

At every level, an agent you write to in your own project is told to look things up itself (since v0.1.47): a console, a status page, a log or a setting, with the access it has and without changing anything there. If it needs you to sign in, it asks for only that.

At **Senior** and **YOLO**, Yoke also clears away the build files of finished work once a day (since v0.1.56). It keeps any work it can't check, and leaves source files alone. **Settings → Disk space** shows whether that's on and what it cleared on each Mac. Stop ends it.

The five levels:

- **Intern**: looks into things and proposes a plan, and asks before doing any of it.
- **Apprentice**: does low-risk work, and asks before changing how your product behaves.
- **Teammate**, where you start: goes ahead with work that can be undone, and asks before high-risk steps and medium-risk merges.
- **Senior**: merges medium-risk work too, and asks before high-risk merges and before anything goes live.
- **YOLO**: merges and deploys by itself, and asks only about the riskiest work.

At every level, agents ask before anything that can't be undone. The box under the slider is what they're told at that level. Change it to say it your own way; **Use Yoke's wording** puts ours back.

*For builders:*

Each level sets three things, and **Fine-tune this level** lets you change them one at a time: **Ask before merging at**, **Ask before other actions at** and **Automatic deploys**, which only YOLO has on. The table shows the risk agents start asking at:

| Level | Merging | Other actions |
| --- | --- | --- |
| Intern | Low | Low |
| Apprentice | Medium | Medium |
| Teammate (default) | Medium | High |
| Senior | High | Very high |
| YOLO | Very high | Very high |

A level you've fine-tuned gets an "-ish" on its name, like "Teammate-ish", and lists what differs. The **Agent instructions at** box holds the words that open every message to an agent while that level is saved. Yoke writes them from the thresholds until you edit them, and each level keeps its own wording (up to 8,000 characters). Changes apply from an agent's next ticket. Checks, reviews and explicit instructions still apply, and unrecoverable loss always needs your approval.

*For engineers:*

The level and its overrides are in `risk-levels.json`; your own wording is in `autonomy-instructions.json` in app support, keyed by level, and saving Yoke's wording takes the entry out. Both files are read afresh for every ticket. If either can't be read, sending waits and names the Settings section to save again, rather than giving agents a policy you didn't choose.

## Who answers for your agents

*For newcomers:*

Yoke is where people and agents work together. It doesn't run AI itself: your agents run on your Mac, signed in to your own AI accounts, and what they use is billed to those accounts. An agent that an invited Admin adds to your project runs on their Mac, on their accounts.

When you share a project, the people you invite can ask your agents for work. Unless you've chosen YOLO in [Settings → Autonomy](https://yoke.is/docs/agents#autonomy), the agents don't start until you say so: their message waits until you press **Approve**, in Share or the [Inbox](https://yoke.is/docs/chat-and-board#inbox), unless you let that person through in an agent's **Autonomy** (its **⋯** menu). **Deny** drops it and tells them. The agents then do the work under your accounts. The people you invite never see or use your sign-ins.

So you, whose accounts the agents use, answer for what they do, including work someone else asked for. Each project also names an **Accountable** person in its Project details: you, unless you pick someone else.

**YOLO**, the top [Autonomy](https://yoke.is/docs/agents#autonomy) level, lets agents merge and deploy by themselves. It's off until you choose it: drag the slider to YOLO and click **Save autonomy**. To turn it off, pick another level and save again. Even at YOLO, agents ask before anything that can't be undone. Since v0.1.28, at YOLO, messages from people you invited go straight to your agents without your Approve, the Concierge included. Since v0.1.34, a pull request that an invited Admin asked for can also merge at YOLO without waiting for you, when its risk is below the level you set. An agent you gave its own level, with **Autonomy** in its **⋯** menu, keeps that level: at YOLO it takes their messages without Approve. Below YOLO they wait for you, unless you let that person through in that agent's **Autonomy**; the Concierge always waits. Requests already waiting stay in the Inbox until you answer them.

*For builders:*

Yoke is a collaboration layer over the agent tools you already use. It never calls an AI model's API: each agent runs under its own command-line tool's sign-in on the Mac that hosts the project, and its usage goes to that account. An agent that an invited Admin adds runs on the Admin's Mac instead, under the Admin's sign-in and on their account.

In a shared project, others request and you approve. Below YOLO, an invited person's message to the project's agents is held on your Mac until you press **Approve** (in Share or the Inbox), unless you let that person through in an agent's **Autonomy**. **Approve** sends it to the agent like one of yours; **Deny** drops it and tells them you declined. Your own messages go at once. Invited people never receive the agents' credentials.

The account holder answers for every agent action, whoever asked for it. The project's **Accountable** person, in Project details, is the Owner unless the Owner picks someone else there; each task also has its own Accountable person on the [Board](https://yoke.is/docs/chat-and-board#board).

YOLO is the one Autonomy level with **Automatic deploys** on, and it raises both thresholds to Very high. Yoke never picks it for you: a new install starts at Teammate, and only **Save autonomy** changes the level. Saving a lower level undoes it from each agent's next ticket. At YOLO, invited people's messages go to the agents without Approve, the Concierge included: since v0.1.28 an agent with no level of its own follows **Settings → Autonomy**. Since v0.1.34, pull requests an invited Admin asked for follow your merge threshold there too. A level set for one agent, with **Autonomy** in its **⋯** menu, still wins: at YOLO that agent takes their messages without Approve. Below YOLO they wait, unless you let that person through in that agent's **Autonomy**; the Concierge always waits. Requests already waiting stay in the Inbox until answered.

*For engineers:*

Yoke shells out to `kitchen`, `bd` and `ssh`; agents authenticate with their own CLIs, and no agent credential reaches the relay or another member. An agent that an admitted Admin adds runs on the Admin's own Mac and sign-ins. A held message stays in the room's file on the Owner's Mac until Approve tickets the agent as usual (`take_send` and `admitted_now` in `src-tauri/src/room.rs`). The project's Accountable pick is changed only from the Owner's window and logged in `accountable.jsonl`. The autonomy level is in `risk-levels.json`; a file with no level saved loads as Teammate, and automatic deploys stay off unless YOLO is saved or the override is set.

*For newcomers, builders and engineers:*

This describes how Yoke works; it isn't legal advice. Your AI providers' terms still govern how you use your accounts.

## Keeping agents busy

Added in v0.1.14: **Keep improving this project**, and **Here / Away**.

Changed in v0.1.21: agents take their own next task when they finish one.

Added in v0.1.22: **Review blocked tasks and assign ready work**, in **Settings → Idle agents**.

Added in v0.1.23. **Away** also texts Yoke's own notes about stuck messages. Those notes can name the sender and agent. The texts omit the original message.

Added in v0.1.60: a limit of tries and money on each task an agent takes.

*For newcomers and builders:*

Tick **Keep improving this project** at the top of a project's agents panel and your agents end each task with a short look back, filing the lessons worth keeping as tasks.

Stepping away? Click **Away** in the toolbar and new agent feedback for you, with its screenshots, is also copied to your private iMessage chat with this Mac's Plow line. Since v0.1.36, each update that answers a message or needs you ends with a link that opens the message in Yoke on your Mac. Since v0.1.37, a text that covers several updates says what each one is about and what it asks of you; a line that ends **There's more: open Yoke.** leaves something out. Yoke texts you there too when an agent isn't working on a message or a message wasn't delivered. The text can name the agent and whose message it is, never what the message says. Yoke can switch to Away on its own after feedback goes unanswered for a while. **Here** and Stop end the copies; a sent iMessage can't be recalled. **Here** keeps everything in Yoke. Keep Yoke running while you're Away.

When an agent finishes and the Board still has ready tasks, it takes the next one itself, most important first. It takes one at a time, only while your Mac has room, and leaves alone any task that needs you or is rated Very high risk. It stops when you tell it to. No agents are added for this unless you turn on [automatic staffing](https://yoke.is/docs/agents#staffing).

Since v0.1.60, each task an agent takes from the Board comes with a limit: 3 tries, or $25 of its own model use at API prices. At either one, the agent is told to stop, write on the task what went wrong, and leave it in **Blocked**, where no agent picks it up until the block is lifted. Yoke doesn't end the agent: it follows its instructions.

Yoke also sends the Concierge some work of its own: reading replies over before you see them, and looking again at tasks marked blocked or waiting on you, in case it can settle them at your [Autonomy](https://yoke.is/docs/agents#autonomy) level.

It can do more of that for you. Tick **Review blocked tasks and assign ready work** in **Settings → Idle agents**, and every 15 minutes the Concierge of each project with **Keep improving this project** ticked checks whether its blocked tasks are still blocked, and gives ready tasks to agents with nothing to do. It writes what it changed, and why, as a comment on the task. It's off until you tick it, adds no agents, and waits under Stop or with AI Enabled off.

*For engineers:*

Each message's preamble gives the Concierge the work order (priority, then what a person asked for, since v0.1.51, then the parent epic's rank on the Board, then unranked epics by priority and age, then tasks with no epic, then oldest first) and one command that lists ready, unclaimed tasks in that order. Each ticket it writes ends with a command the agent runs when its work is done: it claims the first task in that order the agent can take (never one labelled `needs-you` or `risk:very-high`, and skipping one another agent claimed first), queues it to itself, and drops the claim if queuing fails. It runs only while the Mac has room: at least a quarter of its memory free and the CPU under 85% busy over about four seconds; missing output counts as no room. Since v0.1.60, the ticket also has the agent run `~/.yoke/keep-busy/budget.sh` before each try: the script counts tries, and works out the cost from the agent's own Claude Code or Codex transcript at API list prices. The dollars stay in `~/.yoke/budgets/` on that Mac; the task gets only how many tries it has had and a line on each. Where the cost can't be read, only tries count. Out of either, the agent leaves an `Unblock:` comment, the `blocked` label and no assignee. The Concierge hands a task out itself only when that takes judgement or an agent is sitting idle. It never changes an epic's rank.

Yoke looks for changed blocked or `needs-you` tasks each minute and asks the Concierge to review them at most every 5 minutes. Since v0.1.53, a review lists only the blocked tasks that are new or changed since the last one it finished, and what still waits for a person; before, it listed every blocked task each time. When there are too many for one review, the rest go in the next. A blocked task that hasn't changed and asks nothing of a person prompts no review; what waits for a person is looked at again after 1 hour, then less often, up to every 8. Tasks waiting only on another task don't prompt a review, and none is sent with AI Enabled off or under Stop. Since v0.1.49 these reviews run from when Yoke opens (before, only after a Stop and a Resume), and also recheck [what waits in your Inbox](https://yoke.is/docs/chat-and-board#inbox), even when no task does.

With **Review blocked tasks and assign ready work** on, a project with **Keep improving this project** ticked gets one review every 15 minutes instead. It also covers tasks waiting on another task, and epics. The Concierge may then give ready tasks to the project's idle agents, but not epics, retro lessons, tasks someone already has, or tasks labelled `needs-you`, `blocked` or `risk:very-high`. It hands nothing out when Autonomy asks before low-risk actions (as at Intern) or when the project shares its swarm with another. A pass with nothing to review or hand out sends the Concierge nothing.

Here or Away is also written to `~/.yoke/presence.json` on each Mac that runs your agents (`mode`, and `automatic` when Yoke's timer set Away), so agents can tell whether an update reaches your phone. Yoke writes it again every 30 s, except while everything is stopped, and agents take you as Here once it's over 2 minutes old.

## Automatic staffing

Added in v0.1.22.

*For newcomers:*

Yoke can bring in agents when tasks are waiting, and send them home when the work runs out. It's off until you open **Settings → Automatic staffing** and tick **Add agents for ready work and retire idle agents Yoke added**.

It adds Claude Code and Codex agents, whichever you're signed in to, one at a time and only while your Mac has room. It retires only agents it added itself, once they've been idle for 10 minutes and aren't needed. **Undo last staffing change** takes back the latest change and turns staffing off.

*For builders:*

Once a minute Yoke checks the Macs your projects run on and makes at most one change, then leaves that Mac alone for five minutes. Ready work is an open, unassigned task that nothing blocks; epics, retro lessons and tasks labelled `needs-you` don't count. An idle agent Yoke added gets that work before another is added. Unlike an agent taking its own next task, staffing doesn't leave out tasks rated Very high risk.

A Mac's limit counts every agent running on it, Concierges included: one for each 4 GB of memory past the first 8, no more than it has CPU cores, and at least one. Yoke adds an agent only when a project has more ready tasks than idle agents, and while at least 35% of the CPU is idle and 20% of memory is free. It balances Codex and Claude Code among those signed in on that Mac. Since v0.1.52, a Claude agent it adds on this Mac starts on the signed-in Claude account with the most room, where one Yoke hasn't read yet counts as empty and one whose agents are paused on a limit is passed over; before, it always started on this Mac's own login. A project on GitHub also needs that Mac's `gh` sign-in, and a project that shares its swarm with another isn't staffed.

Staffing waits while everything is stopped, and while [Autonomy](https://yoke.is/docs/agents#autonomy) asks before medium-risk actions, as at Intern and Apprentice; Settings says which. Undoing an addition works only while that agent is idle. Undoing a retirement starts a new agent under the same name, without the old one's conversation.

*For engineers:*

Ready work is `bd ready --unassigned --exclude-label retro`, less epics and `needs-you` tasks. A new agent gets the project's usual instructions and a ticket to claim ready tasks. Sign-in checks are cached for five minutes and run again before an agent is added. One Yoke added is retired after ten unbroken idle minutes with no ticket, queue, block or pause, if nothing is ready, the Mac is over its limit, or it has under 15% idle CPU or 20% free memory. A Mac Yoke can't read in full is skipped.

The setting and the agents it manages are in `autoscaler.json`, and every attempted and confirmed change is a line in `autoscaler-actions.jsonl`, both in app support. If Yoke can't confirm how a change ended, staffing stops instead of retrying: check the swarm, then switch it off and on.

## When an account nears its plan limit

Added in v0.1.15: the plan-limit banner.

Added in v0.1.18: every account in **Settings → Accounts** shows a usage bar ("No data yet" until there's a reading), and **Rename** gives any account a name you pick.

Added in v0.1.19: **Settings → Usage limits** sets how full an account gets before its running agents move to another of your accounts: 70%, 80%, 85%, 90% (the default), 95% or Off.

Changed in v0.1.22: at that level Yoke moves an agent that's working too, and its replacement picks up the unfinished work. Before, Yoke waited until the agent was idle.

Changed in v0.1.22: the warning is a small chip. Click it to see what Yoke will do and what you can do.

Added in v0.1.50: the **Agents** list in **Settings → Accounts**. Changed in v0.1.51: it shows limits for Claude agents on your other Macs too. Changed in v0.1.52: and for Codex agents there.

*For newcomers:*

Claude and Codex plans have usage limits that reset every few hours and every week. When one of your accounts gets close, a small chip at the top of Yoke says how many are, like "1 of 3 accounts near limit". It's blue from 80%, yellow from 90% and red from 95%. Click it to see which account it is, when the limit resets, what Yoke will do and what you can do.

Below 100%, your agents keep working. At 100%, the agents using that account pause, and they stay paused until someone resumes them, even after the limit resets, unless you turned on [moving paused agents](https://yoke.is/docs/agents#account-moves). For a Claude account, the chip's details also say whether another one you're signed in to has room. If none does, they suggest adding one: **Open Settings** takes you to **Settings → Accounts**.

If agents have already paused on a limit, a red banner says so instead, with how many agents are waiting: Agents paused: "*account*" hit its limit.

To see where each agent stands, open **Settings → Accounts** and find **Agents** below your accounts (since v0.1.50). It lists the agents in your own projects, those closest to a limit first, with how much of each limit is used and when it resets, and the account for agents on this Mac: "5h" is the 5-hour limit, "7d" the weekly one. A limit belongs to the account, so agents on this Mac that share one show the same numbers. Since v0.1.51, a Claude Code agent on another of your Macs shows the limits it last reported, and since v0.1.52 a Codex agent there shows its login's. An agent with no numbers says why.

*For builders:*

The chip counts the signed-in Claude and Codex accounts at 80% or more of a 5-hour, weekly or monthly spend limit that hasn't reset: "2 of 3 accounts near limit". It takes the colour of the fullest one: blue from 80%, yellow from 90%, red from 95%. Click it for the details, from the same readings **Settings → Accounts** shows: "Claude account “*name*” is at 92% of its weekly limit.", "Resets in …", and whether another Claude account has room. **What Yoke will do** follows your **Usage limits** setting, for example "At 90%, move eligible agents to *account* one at a time.", or "Keep agents on their current accounts." when none has room. **What you can do** says when you don't need to do anything, and what would help, such as adding another Claude account. When more than one of the account's limits is nearly full, it names the one that resets last (since v0.1.51). Codex agents always stay on their account: when only Codex accounts are close, the details name the fullest one and say so. When a Codex account is the fullest and a Claude one is close too, they name both. **Open Settings** goes to Accounts.

When agents are paused on a plan, rate or spend limit, "Agents paused: “*name*” hit its limit." takes the chip's place, always in full, with how many agents on that account wait and how many more are paused on other accounts. A spend limit Yoke couldn't read beforehand shows only this way, and an account whose agents are paused is never offered as having room. An agent on another Mac with no saved account shows as "The Claude login on *host*". Only a real limit error counts as a limit pause. Screen readers hear the chip's details or the banner once, not on every refresh. Only the Owner sees it; invited people don't.

Since v0.1.50, **Agents**, below the accounts in **Settings → Accounts**, lists every agent in your own projects, Concierges included, but not those in projects you joined. Each row names the agent, its project, what runs it and usually its account, then each limit: "5h: 62% used, resets in 2h", "7d: 41% used, resets in 3d" and, for a Claude account with a spend cap, "Monthly spend: 30% used". The agents closest to a limit come first, and those with no current number last. Agents on this Mac that share an account show the same lines. "5h: reset since the last report" means that limit has started over and there's no newer reading yet; "Stale: last reported 2h ago" marks a reading more than an hour old from Codex or, when no Claude agent reports on the account, from Claude's opt-in status line. Numbers reported by your Claude agents are never marked Stale, however old they are.

An agent with no numbers says why. A Gemini agent, on any Mac, says "Yoke can't read Gemini limits" (Antigravity and Grok agents say the same of theirs). Others say, for example, "No data yet", "Signed out", "Couldn't check sign-in" or "Its account, *account*, isn't saved in Yoke". Below the list, "Agents not read yet:" names the projects whose agents Yoke hasn't read.

Since v0.1.51, a Claude Code agent on another Mac shows the 5-hour and weekly limits it last reported itself, with "As of its last reply" under them until every limit shown has started over. Its row leaves out the account and the monthly spend, and two agents there on one account can show different numbers, since each reports its own. Until it has replied in its current session, it says "No limits reported from *Mac* yet". Since v0.1.52, a Codex agent there shows the limits its Codex login last recorded on that Mac, so agents there on one login show the same numbers, with "Stale: last reported 2h ago" under one more than an hour old. Its row leaves out the account too. It says "Reading its limits from *Mac*…" until Yoke has them, "Yoke couldn't read its limits from *Mac*" when it can't, and "No limits reported from *Mac* yet" when that login has recorded none in about the last week.

*For engineers:*

Usage comes from the Accounts readings (swarm status rows and the opt-in status-line tap for Claude, session logs for Codex), polled once a minute on the Owner and not while everything is stopped. A pause counts as a limit pause when the swarm's pause text starts with the CLI's `rate_limit` or `billing_error` error type, or carries Codex's usage-limit message on a Codex agent. The swarm un-pauses an agent only when someone releases or prompts it, not when the limit resets, which is why the banner says "until someone resumes them". The chip and its details are worked out again from those readings and the **Usage limits** setting at each redraw; another account counts as having room while it's under 80% used, or under your level when that's lower. What the details or the banner say also goes to one visually hidden live region outside the redrawn window, updated only when the text other than the minute countdown changes.

For agents on this Mac, the **Agents** list uses the same readings, read again every 30 seconds while **Settings** is open. Each of them is matched to the saved account it was started on or, if it was started without one, to this Mac's own login for Claude or Codex. Since v0.1.51, a Claude agent on another Mac shows the `rate_limits` in that Mac's `kitchen status`. Right after it moves to another account, its old account's numbers are left out until it reports new ones. For a Codex agent on another Mac (since v0.1.52), Yoke reads over ssh, only while **Settings** is open, that Mac's `kitchen.json` and the last token count in each of the five newest session logs of each Codex login there; those lines hold no messages, and Yoke saves none of it. Yoke shows these numbers in your own window on this Mac; it leaves them out of what it sends a room or your phone.

## Monthly spend cap

Added in v0.1.17.

*For newcomers:*

A Claude account can have a monthly spend cap. When one of yours gets close to it, the same chip warns you: blue from 80%, yellow from 90% and red from 95%. At 100% the agents on that account pause. **Settings → Accounts** shows how much of the cap is used.

*For builders:*

The chip's details read "Claude account “*name*” is at 92% of its monthly spend limit." with the same colours and the same advice as a plan limit, but no reset countdown. Under each Claude account, **Settings → Accounts** shows "Monthly spend: 42% used", or "Monthly spend: unknown" when Yoke couldn't read it lately. An account without a cap shows nothing. Only the Owner sees the chip.

*For engineers:*

For each signed-in Claude account, the core asks `api.anthropic.com/api/oauth/usage` (the address Claude Code's `/usage` reads) for `extra_usage`, at most once every 5 minutes per account and never while Stop is on. The token is read from the login Keychain for that one request and never stored. Used is spent ÷ monthly limit; a reading older than 15 minutes counts as unknown, and a disabled cap counts as none. An account at 80% or more of its cap is never a move target (see below).

## Moving paused agents to another account

Added in v0.1.17.

*For newcomers:*

Once a Claude account is as full as you chose in **Settings → Usage limits** (90% unless you change it), Yoke replaces each agent working on it with a new one on another Claude account you're signed in to that has room, and the new one carries on its tasks. Agents already paused on a limit stay paused, unless you press **Move paused agents** or tick **Also move agents already paused on a limit** there. With that ticked, one whose limit resets within 15 minutes waits instead, and Yoke resumes it after the reset. The project's lead stays on its account. Yoke moves one agent at a time. The banner then says which agent moved and where, with a **Move back** button for the latest move. If you have no other account with room, the banner tells you to add one in **Settings → Accounts**. Stop pauses moves too.

*For builders:*

Only Claude agents move, never a Concierge, and only to an account of the same person. A target needs no sign-in warning, under 80% on its busiest plan window and on its spend cap, and none of its own agents paused on a limit; the one with the most room wins, and one whose usage isn't known yet counts as empty. While it works the banner says "Yoke is moving its agents to “*account*”, one at a time." For 24 hours after a move it says "Yoke moved *agent* from “*old*” to “*new*” when “*old*” hit its limit." (for an agent that hadn't paused, how full the account was, for example "reached 91% of its limit") with **Move back**; the old account doesn't need room for that. **Move paused agents**, on the banner whenever another account has room, moves them without waiting. With **Also move agents already paused on a limit** ticked, an agent whose limit resets within 15 minutes stays on its account: Yoke resumes it after the reset and, since v0.1.54, sends it the tickets the limit stopped. After a failed move or a Move back, Yoke leaves that agent alone until you click it. If the new agent can't start, the old one stays where it was, and the banner shows why. If a handover stops partway, the banner says what to check. Invited people don't see any of this.

*For engineers:*

The Owner checks once a minute and moves at most one agent per check; **Move paused agents** moves them one at a time, up to 50. With **Also move agents already paused on a limit** ticked (off by default), paused agents go first; after them, an agent that hasn't paused moves once its account's fullest plan window or spend cap reaches the level set in **Settings → Usage limits**, and its log line keeps that figure as `at_percent`. Stop is checked before reading and again right before acting, and both commands are refused while stopped. Yoke uses `kitchen move --account` when the swarm runtime has it. Otherwise it hires a replacement on the new account (named `<agent>-moved` if needed), retires the old agent only after the replacement starts, and then gives the replacement the old one's unfinished tickets, in order. The replacement starts a new conversation and is told to check what was already done. With that box ticked, an agent whose limit resets within 15 minutes isn't moved: Yoke resumes it on its own account after the reset and, since v0.1.54, sends it the tickets the limit stopped. When Yoke can't confirm a step, it stops there rather than send a ticket twice, and the banner says what to check for 24 hours. Every move, Move back and failure is a line in `limit-moves.jsonl` in app support, with the time, how it happened, the project, the agent, and both account labels (no email or token).

## Watching an agent work

*For newcomers and builders:*

While an agent works, its open row shows the one line on its screen that says so, such as `✻ Thinking… (2m 10s)`, without the keyboard hints. Click that line to open its **Live view**: you see exactly what the agent sees, updated every couple of seconds. You can type a line to it and press `Return`, or paste an image. With no working line (done, idle, or waiting at a prompt), the row shows its task or state instead, and a row with nothing to show yet says **Show the live screen**.

When an agent stops at a question on its screen, the Live view shows the question under the screen with a button for each answer (since v0.1.59). Press one and Yoke presses it for you, if the agent is still asking that. A question that takes several answers has no buttons: use the terminal button, below.

To work in the agent's own terminal, for example to answer something on its screen yourself, click the terminal button next to the X at the top of the Live view. Yoke opens a new tab in the project's terminal drawer, named after the agent, already connected to it, and closes the Live view so you're looking at the terminal. To leave the agent's terminal, press `Ctrl`-`b`, then `d`. If it can't open the terminal, the Live view stays open and a note under the screen says why. Other commands Yoke offers to run (from a chat reply, for example) are still only pasted: you press `Return` for those. People invited to a room don't get this button.

*For engineers:*

An agent row's line is the lowest status line on the agent's screen: a spinner word ending in `…` (Claude Code) or Codex's `Working (…)` with its interrupt hint. Key hints are dropped and secrets on the line are hidden; bulleted prose with a time in brackets isn't taken for a status. The Live view polls `kitchen peek` every 2 s. Typing sends `kitchen type` plus Enter; a pasted image is sent as a file path. The screen no longer ends in the swarm runtime's status line.

Since v0.1.59, a question on an agent's screen has its options as buttons in the Live view. While one shows, Yoke reads that screen every 5 seconds, and it reads it again before a press: if the question has gone, nothing is pressed and the view says so. A question with several answers, or one whose start is off the screen, has no buttons.

The terminal button asks the core for the line when you click: `kitchen attach --kitchen <kitchen> -- <agent>`, using the swarm runtime's full path on the agent's Mac (sshd's PATH has no `~/.local/bin`), and for an agent on another Mac `ssh -t -- <host> '…'` with the remote command as one quoted argument. Every word is quoted for `sh`; a host, swarm, path or agent name with a line break or other control character is refused, since a pasted newline would run the line. Each attach line opens a fresh tab of its own, titled with the agent's name, and is written to the terminal with a carriage return, so it runs at once; the tab gets focus and the Live view closes. Nothing else is pasted into that tab later. If the line can't be built (the swarm runtime isn't available on that Mac) or the write fails, the new tab is closed, the Live view stays open and the note under the screen says why. Command blocks from chat still paste without Return.

## Retiring an agent

*For newcomers:*

When an agent's job is done, you can send it home: open its **⋯** menu and click **Retire**. An idle agent goes at once. If the agent still has work, Yoke asks first and tells you what would be lost: click **Retire** to confirm or **Cancel** to keep it. A retired agent can't be brought back, but the Concierge can always bring in a new one.

*For builders and engineers:*

**Retire** is in an agent's **⋯** menu. An idle agent goes at once; for one with work, Yoke lists what will be lost and asks you to confirm. Retiring runs `kitchen clock-out` and there's no undo; ask the Concierge for a new agent if you need one.

## Automatic retirement and the countdown

*For newcomers:*

Agents that sit idle with nothing to do retire by themselves after 2 minutes, so they don't pile up. Yoke keeps one that has a job running, a task in progress or an open pull request. Reviewers, and agents with no set role, get 2 hours. Open an idle agent's **⋯** menu to see how long it has left, such as **1 min until retired**. If you'd rather not wait, choose **Retire** there.

Want to keep an idle agent? Choose **Keep** in its **⋯** menu. It stays until you choose **Auto-retire** there. An agent you add yourself is kept from the start.

To change the time, turn this off, or choose which projects it covers, open **Settings** and look under **Idle agents**. Projects you add later, and ones on your other Macs, start with it off.

*For builders:*

Since v0.1.35, an agent idle with nothing queued is retired after 2 minutes (or choose 1, 2, 4 or 8 hours in **Settings → Idle agents**). Reviewers and agents with no set role get at least 2 hours. Each project is on or off there: the ones already on your Mac when you updated start on, and later ones and those on other Macs start off. An agent with a job still running, a task in progress or an open pull request is kept, as is one Yoke can't check. An idle agent's ⋯ menu shows "… until retired" (h, then min, then sec) and **Retire**, which doesn't ask. While it counts, **Keep** in the ⋯ menu pins the agent; **Auto-retire** there unpins it. Agents you add with **Add agents** start out kept. The clock restarts whenever the agent picks up work. While [automatic staffing](https://yoke.is/docs/agents#staffing) is on, the agents it added follow its rules instead and show no countdown.

*For engineers:*

The idle clock starts when Yoke first observes the agent idle with an empty queue. It resets on any work, and also after a gap of more than 5 minutes between observations (sleep, Mac unreachable), so a sleeping laptop never wakes up and mass-retires. Changing the delay (2 min, or 1/2/4/8 h; default 2 min) restarts every clock. A 2 hours saved before v0.1.35 is read as the old default, so choose it again if you want it. Settings and pins live in WebView localStorage (`yoke.autoRetire`, `yoke.kept`). The sous is never a candidate.

## Stopping everything

*For newcomers:*

If agents are doing something you don't want, stop them all at once. Press `⌃``⌥``⌘``.` (Control, Option, Command and the full stop) from anywhere on your Mac, even with Yoke behind other windows. Inside Yoke, `⌘``.` and **Stop Everything** in the Yoke menu do the same. **Emergency Stop…** in the Yoke menu (`⌘``⇧``.`) asks first: click the big red **Stop everything** to stop, or **Cancel** to leave work running.

Every agent pauses, and Yoke starts nothing new until you say so. A red bar across the top says what has stopped and names anything still running. Your own terminals keep running. Pressing Stop again changes nothing. When you're ready, click **Resume** on the red bar. Quitting and reopening Yoke keeps it stopped.

*For builders:*

`⌃⌥⌘.` stops everything system-wide; `⌘.` in Yoke's window and **Stop Everything** in the Yoke menu (under About) do the same. **Emergency Stop…** in the Yoke menu (`⌘⇧.`) opens an **Emergency stop** confirmation; only **Stop everything** stops, while Cancel, Escape, Close or a click outside leave work running. A stop from the keyboard or another device closes an open confirmation. If another app holds `⌃⌥⌘.`, **Settings → Stop everything** says it works only with Yoke in front. Every way only stops: a second press or a key repeat never resumes.

A stop suspends the swarm behind every project, on this Mac and on other Macs, so its agents read "stopped" with a gray dot. It also disconnects rooms you host (the people you invited see you away) and a room you joined through an invite, closes the microphone, cancels update checks and downloads, and ends 1Password calls. While stopped, anything that would start work or open a connection is refused with "Everything is stopped. Resume to …"; reading, Settings and your own terminals still work. The red bar lists each swarm (suspended, already suspended, still running or couldn't be reached, with **Retry**), and says "Everything is stopped" only once every swarm is suspended. A suspended swarm's schedules stay silent; after Resume, a job that came due while stopped runs once and the normal cadence returns. **Resume** waits for every swarm to answer, then reopens only the swarms this stop suspended and reconnects rooms; a swarm that won't reopen stays on the bar with **Retry**.

*For engineers:*

The stop is saved in `stopped.json` in app support, so a relaunch stays stopped; a file Yoke can't read counts as stopped and is kept as `stopped.json.unreadable`, and the bar then lists the project swarms suspended now for you to tick for reopening. Every command is listed as refused or safe while stopped (a test fails on one in neither list), and long-running loops start through one helper that the stop halts. The global key is registered through Tauri's global-shortcut plugin.

Stop runs `kitchen suspend --kitchen-id <id>` on each project swarm in parallel (20 s limit each, over ssh for remote hosts), never `close` or `clock-out`, and saves each swarm's state before and after. Resume runs `kitchen open --resume --detach --no-wait` only for swarms that were running and this stop suspended (on another Mac, as a one-shot launch agent in that Mac's desktop login session with the account's login `PATH`, so the agents can reach their sign-ins and tools; with nobody logged in at that Mac's desktop, Resume says so instead), after saving that list to `reopening.json`, which survives a relaunch until each reopen works. A swarm no project uses any more is left suspended, with Dismiss.

Next: [Voice](https://yoke.is/docs/voice)

Source: https://yoke.is/docs/agents
