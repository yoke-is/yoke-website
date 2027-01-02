# Projects and remote Macs

Each project in the project menu is one folder with its own Concierge and agents.

## Adding a project

*For newcomers:*

Click the project's name in the sidebar, then the **+** beside **Projects**. Give it a name and click **Add project**. Yoke makes a new folder for it in **Projects**, in your home folder, and gets its swarm ready. To start with people only, tick **Make it without agents** (since v0.1.56): none start until you ask, and someone you invite as an Admin can bring theirs.

Already have a folder, or do the agents run on another computer? Click **Use an existing folder or another Mac…** first, then pick the folder with **Choose…** or set **Host**.

*For builders and engineers:*

Open the project menu from the project's name in the sidebar and click the **+** beside **Projects**. **Add project** needs only a Name: the project gets a new folder under `~/Projects`, named after it with spaces as `-`. A taken name gets `-2`, `-3` and so on, so an existing folder is never reused. **Use an existing folder or another Mac…** shows Host (`local` or an ssh host) and Folder (**Choose…**, local only); another Mac needs a folder. Yoke prepares the project's own swarm, unless you tick **Make it without agents** (since v0.1.56, for a project on this Mac). Leave the form while Yoke is still adding the project and you stay where you went; a notice says when it's added, or why it couldn't be. One project is added at a time. Yoke stores projects in `projects.json` in app support.

## Renaming and forgetting

*For newcomers, builders and engineers:*

Double-click a project (or select it and press `F2`) to rename it and edit its subtitle. Since v0.1.55 you can also open the menu beside the project's name and press **Rename** at the foot, in a project of your own. To remove it, point at it and click the trash can: **Forget \<name>? Its folder stays; its Library is deleted.** Forgetting takes the project out of Yoke and deletes what's in its [Library](https://yoke.is/docs/chat-and-board#library); the files in its folder aren't touched.

## Status squares

*For newcomers:*

Each project's square in the project menu has one of four colours: **red** when something needs you (an agent asked you a question or is waiting at a prompt for your answer, a task waits on you, or someone is waiting for you to let them in), an agent is stuck, or Yoke can't reach the project's computer, **amber** when a task is blocked by something else, such as another task, **green** when work is moving, and **gray** when nothing is happening. Point at it to see why. A number beside the name counts [what's new in its chat](https://yoke.is/docs/chat-and-board#inbox).

*For builders:*

In order of precedence: **red** when an agent is stopped at a prompt only you can answer ("Concierge is waiting on you"), someone is waiting to join the project, an open bead is labelled `needs-you`, an agent's question waits on your answer, an agent is blocked, or the swarm can't be reached; **amber** when the Board has tasks blocked on something else, such as another task; **green** when the project has its own tasks in progress; **gray** when it has none. The tooltip leads with the reason, for example "1 question waits on your answer; 2 agents are working". Writing in the thread again clears a waiting question. The number beside a project's name counts [what's new in its chat](https://yoke.is/docs/chat-and-board#inbox).

*For engineers:*

Green and gray come from the project's own in-progress beads, not the agents of a swarm it may share, and wait for the swarm's status, so an unknown state never looks calm; a project with no beads falls back to its agents. A waiting question is a final answer, unasked post or bot reply that starts with `<!-- yoke:needs-answer -->` and comes after your own last message in the thread, decided by thread order, not timestamps. The marker is never shown. Agent marks use the same colours from the same helper.

## Your other Macs

Changed in v0.1.21: **Settings → Macs** replaces the Swarms page.

Changed in v0.1.56: **Settings → Macs** holds the Macs paired with your account too, which had a section of their own.

Added in v0.1.58: **Remove** another Mac you paired.

Changed in v0.1.59: **Add a Mac** puts the Yoke app there too.

*For newcomers and builders:*

A swarm is a project's Concierge and agents, working together on one Mac. **Settings → Macs** lists the other Macs your projects run on, and says **Can't reach** under one that doesn't answer. Open its project to see why and to try again.

**Macs paired with your account**, in the same place, lists each Mac paired with your Yoke account, and whether it's online or when it was last seen. You can pair or unpair the Mac you're using there; pairing asks for Touch ID or your password. Since v0.1.58 each of your other paired Macs has **Remove**, for one you lost, say. Yoke asks first. That Mac stops receiving your projects, but what it already saved stays on it. To use it again, unpair it and pair it again from that Mac. See [what a paired Mac sends](https://yoke.is/docs/privacy#network).

To have agents work on another Mac, click **Add a Mac**. Pick it from the Macs Yoke finds on your network, or click **Type its address instead**. Choose the project's folder on that Mac, name its swarm and click **Check this Mac**. Yoke installs the tools it needs, walks you through the sign-ins and starts the agents there.

Setup also puts the latest Yoke app in that Mac's Applications folder if it has none (since v0.1.59). Yoke doesn't open it, and leaves a Yoke already there as it is. It needs an Apple silicon Mac with macOS 13 or later. If the app can't be added, the agents still start; get it from yoke.is on that Mac.

Yoke doesn't find it? On that Mac, open **System Settings → General → Sharing** and turn on **Remote Login**, then click **Look again**. There's more under [Projects on another Mac](https://yoke.is/docs/projects#remote).

*For engineers:*

While Settings is open, `kitchens_overview` reads `kitchen ls` on this Mac and every host a project names, and `kitchen status --kitchen-id` for each running swarm, in parallel, every 10 s and never two reads at once. Macs lists only the other hosts. A failed read says "Couldn't check the other Macs" instead of leaving the last list up, since it may no longer be true.

## Which project gets the next agent

Added in v0.1.17, as a split you set by percentage.

Changed in v0.1.38: agents go to the projects you're active in. The percentages, and the box that set them, are gone.

*For newcomers:*

Every project has its own swarm. When several projects on a Mac have work waiting, the next agent goes to the one you've been most active in. The quieter ones still get a turn, so none waits forever. There's nothing to set.

*For builders:*

Your activity is your messages in any channel, steering or interrupting an agent, approving or denying, and the changes you make to tasks on the Board. What agents and other people do doesn't count, though Yoke still answers their requests. After 7 days with nothing from you, Yoke starts no new build agents in a project unless **Keep improving** is on; a message from you ends that at once. Nothing that is running is stopped. A project that was paused at 0% is no longer paused.

*For engineers:*

Each action counts half as much for every 24 hours since. A quieter project goes next once it has been passed over three times for each other project waiting on that Mac, so the quieter ones together get about every fourth place. How many agents a Mac has room for, the CPU check and the wait between changes are as before. The idle check on each Mac still hands ready tasks to agents already running in a quiet project. Each Concierge that was told a share is told once that it no longer applies. `allocation.json` stays on disk for an older Yoke.

## Giving a project its own swarm

*For newcomers and builders:*

A project added before each project had its own swarm may have shared another project's. Yoke now separates it by itself when it loads the project: it starts a Concierge in the project's own folder and sets up task tracking there if needed. The project's chat stays; tasks already filed in the other project stay there. The chat says what Yoke did, with **Undo**, which moves the project back to the swarm it shared (the new one keeps running). **Undo** survives a restart until you click **Done**. A project you moved back keeps sharing and isn't separated again: its chat says whose swarm it shares, with **Give it its own swarm** to separate it again, which has its own **Undo**.

*For engineers:*

Separation runs when the project loads, one project at a time, never while Stop is on and never for someone invited to the project; a project's own swarm is never another project's. The project's ID, its lead's name and its thread stay. Beads already in its folder stay there; work filed in another project's bead database isn't moved, since it can't safely be attributed. If separation fails, the project doesn't fall back to the swarm it shared: no work is routed until setup succeeds. The failure shows, and setup retries at most once every 30 seconds. Each separation, move back and add is written to `project-actions.json` before it counts. Adding a project still has **Undo**, which removes the entry without stopping its swarm or deleting its folder.

## Projects on another Mac

*For newcomers:*

Your agents can run on a different Mac, for example a desktop that's always on, while you use Yoke on your laptop. This takes some setup on both computers, so it's worth asking a technical friend the first time. Once it's set up, it looks and works the same as a local project. If the other Mac is off or offline, Yoke shows **Can't reach** and the project's light turns red until it's back. The agents panel says the same, shows when that Mac was last seen, and offers one way to try again.

To set up a brand-new Mac as a worker, use [Add a Mac](https://yoke.is/docs/projects#kitchens) in Settings: Yoke installs the tools it needs and walks you through signing in to Claude and Codex there, all inside Yoke. If setup can't go on, for example because that folder's swarm is stopped, it tells you what to do.

*For builders:*

Set **Host** to the other Mac's ssh name (a Tailscale machine name works well). Yoke needs to log in without a password prompt, so set up an ssh key first: `ssh-keygen`, then `ssh-copy-id you@that-mac`, and check that `ssh that-mac` connects without asking. The other Mac needs the swarm runtime and task tracker installed and a swarm running for the project. An unreachable host shows "Can't reach \<host>." and a red light.

*For engineers:*

Remote hosts are plain ssh: each call is `ssh <host> /bin/sh -s` with `BatchMode=yes` (key auth required), `ConnectTimeout=8`, and one shared `ControlMaster` connection kept for 600 s. The remote needs `kitchen` and `bd` on its PATH; replies are read from `~/.yoke/replies` on that host. Any name your `~/.ssh/config` resolves works, Tailscale MagicDNS names included. When a short single-label name fails to resolve, Yoke retries it once as `NAME.local` with `HostKeyAlias` set to the original name, and remembers the address that worked.

## Backing up .env files to 1Password

*For newcomers:*

A project's `.env` files hold its passwords and keys, and they aren't in git, so a new Mac starts without them. Yoke can keep a copy of each in a 1Password vault you choose and put it back when you need it. In **Settings → 1Password**, follow the steps (install the 1Password command-line tool, turn on its setting in the 1Password app, then pick a vault). Your projects then appear below: press **Check .env files** under one, and **Back up** or **Restore** on a file. Nothing goes to 1Password until you press Back up, and agents never read your vault through Yoke.

*For builders:*

Setup needs the 1Password CLI (`op`) and **Integrate with 1Password CLI** turned on in the 1Password app (Settings → Developer); 1Password may ask for Touch ID. With more than one account signed in, you pick one. The account and vault are set once for this Mac, never per project.

A check lists `.env` and `.env.*` files in the project folder and one folder down, skipping examples (`.env.example`, `.sample`, `.template`) and `node_modules`, `.git`, `target` and `dist`. Each row says whether it's backed up, changed since, never backed up, only in 1Password, or tracked by git (those are never backed up or restored over). Two more are rare: a backup whose fingerprint Yoke can't read, and two backups of one file in the vault (keep one there). Restoring over a file here asks first, and keeps the file here beside it as `<name>.yoke-replaced`. Restoring needs the project to be a git repository; if git wouldn't ignore the file, Yoke adds a rule for it to the repository's `info/exclude` first. Undo is offered for a first backup (it archives the item, only if no one has changed it since) and for a restore (while the file still holds what was restored, it puts the earlier file back and takes out any ignore rule it added). A backup over an earlier one can't be undone in Yoke, but 1Password keeps the earlier version. Projects on another Mac are backed up from that Mac.

*For engineers:*

Every call is the `op` CLI on this Mac (`/opt/homebrew/bin/op` or `/usr/local/bin/op`), with a fixed PATH, a 60 s limit and `--account` set; its stdout never reaches an error or the log. Each file is a Document item titled `<project id>/<path>`, tagged `yoke-env` and `yoke-project:<project id>`, with text fields `yoke_path` and `yoke_sha256` and the project's name in its notes. A row's state compares the file's SHA-256 with `yoke_sha256`. Undo of a first backup archives the item only while its version is still the one Yoke wrote. A restore downloads into a fresh 0700 folder under the git dir (`git rev-parse --git-path yoke-restore`), checks the path against the scan's rules with no symlink on the way, refuses a tracked target or a git dir on another disk, adds the `info/exclude` rule and checks `git check-ignore` before the file appears, then renames it into place at 0600. Each backup, restore, undo and delete is a line in the app log, without contents or absolute paths.

## Tool paths

*For newcomers, builders and engineers:*

If Yoke can't find a required tool on this Mac, set its path in **Settings → Tool paths on this Mac**.

Next: [Multiplayer](https://yoke.is/docs/multiplayer)

Source: https://yoke.is/docs/projects
