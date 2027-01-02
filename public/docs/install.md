# Install and update

Yoke runs on macOS 13 or later on a Mac with Apple silicon (M1 or newer).

## Download and install

*For newcomers:*

1. Check your Mac: click the Apple menu in the top-left corner of the screen and choose **About This Mac**. Next to **Chip** it should say Apple M1, M2, M3 or newer. If it says Intel, Yoke won't run on this Mac yet.
2. Click [Get Yoke for Mac](https://github.com/yoke-is/yoke/releases/latest/download/Yoke.dmg). A file called **Yoke.dmg** downloads.
3. Open **Yoke.dmg** from your Downloads folder. A window opens that shows Yoke going into Applications.
4. Drag the Yoke icon onto the Applications folder.
5. Open your Applications folder and double-click **Yoke**. It opens without a warning because Apple has checked it.

*For builders:*

Download [Yoke.dmg](https://github.com/yoke-is/yoke/releases/latest/download/Yoke.dmg), open it and drag Yoke to Applications. The app is signed with a Developer ID and notarized by Apple, so Gatekeeper opens it without a prompt.

*For engineers:*

`https://github.com/yoke-is/yoke/releases/latest/download/Yoke.dmg` always points at the latest release. Each release also carries the versioned `Yoke_<version>_aarch64.dmg` and the updater's `.app.tar.gz`, `.sig` and `latest.json`. Builds are aarch64 only, `minimumSystemVersion` 13.0, Developer ID signed, notarized and stapled (the app inside the DMG is stapled from v0.1.1, so an offline first launch passes Gatekeeper). To build it yourself, see the [README](https://github.com/yoke-is/yoke#build-and-run-macos).

## First launch

*For newcomers:*

The first time Yoke opens, it says **Good to have you here.** and shows a button called **Start a project**, with the handbook and these docs beside it (since v0.1.57). Click it to make a project of your own. You don't need agents for that: you can write to people and invite others first, and [set up agents](https://yoke.is/docs/install#agents-setup) later.

Already have a Yoke account? Press **Log in** beside **Start a project** (since v0.1.60). Yoke opens your browser, and then says who is signed in.

There is also a box to paste an invite link in. That one is only for when someone else has invited you into their project; you can ignore it otherwise. See [rooms](https://yoke.is/docs/multiplayer) for joining someone else's project.

*For builders:*

Since v0.1.57 the first launch shows **Start a project**, which opens [setup](https://yoke.is/docs/install#agents-setup): make a project without agents, or bring your own agents, which run on this Mac. When Yoke's room service answers, the same screen also has a form to paste an invite link, for joining someone else's project: you sign in to Yoke and paste their invite link, and your Mac needs nothing else. Since v0.1.60, **Log in** beside **Start a project** signs you in first, and **Join** with an empty box asks for the link. See [Multiplayer](https://yoke.is/docs/multiplayer) for how rooms work.

*For engineers:*

A fresh install shows **Start a project**, plus a form for an invite link (with a Yoke sign-in) once the room relay answers. Starting a project writes `mode` in `~/Library/Application Support/is.yoke.app/` and opens setup; if `mode` or `projects.json` already exists there, Yoke starts as an Owner without asking. On first run as an Owner it creates projects from an optional `seed.json` in that folder, or else from the swarms running on this Mac.

## Set up agents on this Mac

*For newcomers:*

You can skip this and press **Make a project without agents** (since v0.1.56): write to people, invite others, and add agents whenever you like. Someone you invite as an **Admin** can bring theirs.

To run agents, your Mac needs the AI agent and a few free tools Yoke uses to run it. You don't need to type any commands: under **Bring your own agents (optional)**, Yoke shows a checklist and installs what's missing for you.

1. Wait a moment while Yoke checks your Mac. The checklist has five parts, each with a line on what it does for you: **Your agents** (Claude Code), **The engine**, **The task list**, **A place to work** (tmux) and **Your Claude account**. Each gets a ✓ when ready.
2. Click **Install what's missing**. Yoke installs the tools one after another into your own user folder, so it doesn't need your Mac's admin password.
3. Click **Sign in…** next to **Your Claude account**. A Terminal window opens with Claude's sign-in; follow the steps there (you need a Claude account). When it says you're signed in, come back to Yoke and click **Check again**. If Yoke can't check your sign-in and you are signed in, you can go on (since v0.1.60).
4. When every item has a ✓ (a sign-in Yoke couldn't check can go without one), click **Choose a folder and open its lead agent…** and pick the folder of a project you want your agents to work on. Pick only a folder you trust: the agents can read, change and run what's in it. If you already have a project of your own, the button opens that one instead (since v0.1.55).

Your project appears in the sidebar on the left. If you clicked **Skip** or quit halfway, setup comes back the next time you open Yoke, and while you have no projects you can open it again with the **Bring your own agents** link.

If something goes wrong, Yoke says what in plain words, with the technical text under **Details** (since v0.1.60). Copy it into a [GitHub issue](https://github.com/yoke-is/yoke/issues) or use **Help** in the app, and we'll help.

*For builders:*

Yoke drives agents through [the swarm runtime](https://github.com/plow-pbc/kitchen) and [beads](https://github.com/gastownhall/beads). **Start a project** opens setup. **Make a project without agents** (since v0.1.56) needs none of this; **Bring your own agents (optional)** is a checklist of what this Mac needs:

- The swarm runtime and **bd** (beads): downloaded from their GitHub releases, in the versions Yoke names (for the swarm runtime, since v0.1.51).
- **Claude Code**: Claude's own installer (`curl -fsSL https://claude.ai/install.sh | bash`).
- **tmux**: Yoke ships one inside the app; **Use Yoke's** copies it into place.
- **Your Claude account**: **Sign in…** opens Terminal on `claude auth login`; click **Check again** when you're done. Since v0.1.60, a sign-in Yoke couldn't check doesn't hold you up.

**Install what's missing** runs the tool steps in order and stops at the first failure. Everything goes into `~/.local/bin`, except the swarm runtime, which since v0.1.51 goes into `~/.yoke/kitchen`: no Homebrew or admin rights needed, and tools you already have (in `~/.local/bin`, `/opt/homebrew/bin` or `/usr/local/bin`) are left alone. When every step is ticked, or only the sign-in couldn't be checked, **Choose a folder and open its lead agent…** starts a swarm in that folder and adds it as a project. Where that project's records are kept is above that button, under **I'm technical, let me decide** (since v0.1.60). Since v0.1.55, when this Mac already has a project of your own, the button is **Open** and its name, and setup makes no second one. Setup stays pending until you open a folder or click **Skip**, so quitting partway brings it back at the next launch; with no projects, the empty window has a **Bring your own agents** link. Since v0.1.56, installing the tools starts no agents until you ask. After that, add more projects with **+** beside Projects (see [Projects](https://yoke.is/docs/projects)).

*For engineers:*

Setup (since v0.1.4) checks `kitchen`, `bd`, `claude`, `tmux` and `claude auth status --json` (`loggedIn`). Since v0.1.51, the swarm runtime is the one `plow-pbc/kitchen` release that Yoke was tested with, installed in `~/.yoke/kitchen` and checked against a SHA-256 built into Yoke; before, it was the latest release, in `~/.local/bin`. The other installs land in `~/.local/bin`: bd from the `gastownhall/beads` release Yoke names, checked against its `checksums.txt`; Claude Code via `curl -fsSL https://claude.ai/install.sh | bash`; tmux is copied from the one bundled beside Yoke's binary, which release builds include; a build without one says to `brew install tmux`. Sign-in writes `~/.yoke/claude-sign-in.command` (`claude auth login`) and opens it in Terminal. `claude` and `tmux` are also found in `/opt/homebrew/bin`, `/usr/local/bin` and `/usr/bin`.

Opening a folder sets `hasCompletedOnboarding` and marks the folder (and, for a linked worktree, its main checkout's root; never `~` or above) `hasTrustDialogAccepted` in `~/.claude.json`, rewritten atomically with mode 0600, then runs `kitchen open --detach --no-wait` there with a PATH holding every tool's folder, waits for the swarm to be listed and adds it as a project. Pending state is `localStorage["yoke.setupPending"]`.

Required on the Owner: `kitchen`, `bd` and `ssh`; `plow` is optional. Codex or `agy` are needed only for those backends. Yoke looks for `kitchen` in `~/.yoke/kitchen/current` first (since v0.1.51). It resolves the other tools, and `kitchen` when it isn't there, through a zsh login shell, then `~/.local/bin`, `/opt/homebrew/bin`, `/usr/local/bin`, `~/.cargo/bin`, `~/bin` and `/usr/bin`; override them in **Settings → Tool paths on this Mac**. To skip the checklist, install the same tools yourself and run `kitchen open --detach` in the project folder.

## Updates

Changed in v0.1.21: Yoke's version and **Check for updates** are in the account menu at the bottom of the sidebar.

Added in v0.1.36: a dark theme. Yoke follows your Mac's light or dark setting; to pick one yourself, choose **Light** or **Dark** under **Appearance** in Settings. In a project someone shared with you, the choice is **Theme**, in the account menu.

*For newcomers:*

Yoke checks for new versions by itself. When one is ready a small box says **Yoke vX is ready. It installs when Yoke restarts.** Click **Update now** when it suits you, or the X in its corner to put it away until later.

Would you rather not think about it? Tick **Automatically restart when agents are at a good stopping point**. Yoke then waits until your agents have finished replying, you haven't touched anything for half a minute, and nothing you're writing or saying would be lost, and only then restarts to update. It's off until you tick it, and Yoke remembers your choice.

To check for an update now, or to bring the update box back, click your name at the bottom of the sidebar and choose **Check for updates**. Signed out, click the arrow beside **Sign up / Sign in** instead. The same menu shows which version you have and what's new in it. A small dot on that row means an update is ready.

*For builders:*

Yoke checks shortly after it opens, about every hour, and right after your Mac wakes. A new version downloads in the background and waits. The update box offers an amber **Update now**, an X that hides it for that version, and the checkbox **Automatically restart when agents are at a good stopping point**. Closing the box with the X doesn't turn automatic restart off.

The account menu at the bottom of the sidebar shows your version and how it stands ("Up to date", "Update ready", "Couldn't check"). Under it are **What's new in** that version, **Check for updates**, which also brings a closed box back and turns into **Update now** once an update is ready, and **Install updates automatically**, the same setting as the box's checkbox. A dot on the row marks a ready update.

Automatic restart is opt-in and remembered on this Mac. Once ticked, Yoke restarts only after 30 seconds with no input from you, when every open conversation has finished replying, no chat or Memory draft or attachment is waiting, voice isn't listening, transcribing or sending, no dialog or canvas editor is open, and the window is visible and focused. Coming back to the window starts the quiet period again. If Yoke can't tell whether a conversation is still replying, it waits. Without the tick it never installs or restarts without you. To turn automatic checks off, use **Settings → Updates → Check for updates automatically**.

*For engineers:*

The Tauri updater polls `releases/latest/download/latest.json` after launch, hourly, on wake, and 5 minutes after a failure (backing off to hourly from the fourth failure in a row). It installs only a strictly newer version with a valid minisign signature, then checks the unpacked bundle with `codesign --verify --strict --deep`, requires the same Developer ID team as the running app, and requires `spctl` to accept it as notarized. The update is held until you restart, because swapping the bundle under a running app would lose the microphone grant. Automatic restart is a window preference (`localStorage["yoke.update.auto-restart"]`) checked once a second; it restarts into the same staged, already-verified update as **Update now**. The toggle is **Settings → Updates**, on by default.

Next: [The Concierge and agents](https://yoke.is/docs/agents)

Source: https://yoke.is/docs/install
