# Yoke docs

Yoke is a Mac app where people and a team of coding agents work together on the same projects. These docs cover the current release, v0.1.58. Rooms v2 rejects older versions.

*For newcomers:*

Think of Yoke as an office for AI helpers. Each project has a **Concierge**, an AI chief of staff you talk to in plain English. The Concierge hands the work to other AI agents, keeps track of it, and writes back when it's done. You can type or just talk.

You don't need to know how to code. The slider above sets how much detail you see: this level skips the jargon and explains every step.

*For builders:*

Yoke puts a window around the agents you already run. Each project has a **Concierge** (the project's lead agent) that takes your requests, hands tasks to other agents, and tracks them on a Board. You see the chat, the task board and every agent's live screen in one place, and you can talk instead of type.

It builds on two open tools: [the swarm runtime](https://github.com/plow-pbc/kitchen), which runs teams of coding agents, and [beads](https://github.com/gastownhall/beads), which tracks the work.

*For engineers:*

Yoke is a Tauri app (Rust and TypeScript, MIT) over [the swarm runtime](https://github.com/plow-pbc/kitchen) and [beads](https://github.com/gastownhall/beads). It runs no agents itself and never calls an AI model's API: Memory reaches Sparkle with a short-lived key Yoke's service issues against your credits, held only in memory (or, when credits aren't available, with a Sparkle key you saved in an earlier version), the optional Google voice for reading aloud goes through Yoke's relay, and an `@` bot such as Grok is a Plow chat, reached through this Mac's Plow agent line. It shells out to `kitchen`, `bd` and `ssh` on your Mac. A project is a swarm on a host (`local` or an ssh host) plus a folder. The Concierge is that swarm's sous; chat messages become swarm tickets to it, the Board reads `bd`, and the live view is `kitchen peek`. Voice is transcribed on the Mac.

## Where to start

- [App screenshots](https://yoke.is/app-tour)
- [Install and update](https://yoke.is/docs/install): get Yoke running.
- [The Concierge and agents](https://yoke.is/docs/agents): who does the work, and how idle agents retire.
- [Voice](https://yoke.is/docs/voice): Send, Push to talk and Speak.
- [Chat and Board](https://yoke.is/docs/chat-and-board): asking for work and watching it move, plus the Inbox, Library and Memory.
- [Projects and remote Macs](https://yoke.is/docs/projects): adding projects, including ones on another Mac.
- [Multiplayer](https://yoke.is/docs/multiplayer): inviting people into a project, or joining one with a link.
- [Privacy](https://yoke.is/docs/privacy): what stays on your Mac and what leaves it.

## Memory powered by [Sparkle](https://sparkle.ai)

*For newcomers, builders and engineers:*

Sparkle is a real-time moments API classifier that pulls meaning out of everything your agents and your team do. Memory keeps those findings alongside your team’s saved lessons.

Since v0.1.56 Memory has a **Timeline** and a **Graph**, one at a time. The Graph is a project map, with short, connected titles grouped into Rules, Decisions, Preferences, People, Work in flight and Memories. Click a title to explore its connections and read its details beside the map; Back retraces your path. The Timeline lists the recorded history by date, newest first.

## Getting help

*For newcomers and builders:*

Yoke is an early release. If something goes wrong or you have an idea, tell us on [GitHub issues](https://github.com/yoke-is/yoke/issues) (a free GitHub account lets you post).

*For engineers:*

File bugs and ideas on [GitHub issues](https://github.com/yoke-is/yoke/issues). The source is at [yoke-is/yoke](https://github.com/yoke-is/yoke); every release and its notes are on the [releases page](https://github.com/yoke-is/yoke/releases).

Next: [Install and update](https://yoke.is/docs/install)

Source: https://yoke.is/docs
