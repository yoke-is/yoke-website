# Voice

You can type to the Concierge, or talk. Speech is turned into text on your Mac.

## Three ways to send

*For newcomers:*

Below the message box are three choices:

- **Send**: the microphone is off. Type, then press `Return` or click **Send**. Hold `Shift` and press `Return` for a new line. You can [make ⌘Return the key that sends](https://yoke.is/docs/chat-and-board#send-key) instead.
- **Push to talk**: like a walkie-talkie. Hold down the `Fn` (Globe) key at the bottom left of your keyboard, speak, and let go. Your words are sent when you let go. To hold a different key, choose it in **Settings → Push to talk**.
- **Speak**: just talk. Yoke listens the whole time and sends your message when you pause.

Yoke remembers the one you picked.

*For builders:*

| Mode | Mic | How a message goes out |
| --- | --- | --- |
| **Send** (default) | Off | The [key that sends](https://yoke.is/docs/chat-and-board#send-key) (`Return` unless you change it) or the Send button; `Shift`+`Return` for a newline. |
| **Push to talk** | While held | Hold the talk key anywhere in the window (or hold the button) and release to send. The key is `Fn` unless you choose left `⌘`, right `⌘` or right `⌥` in **Settings → Push to talk**. |
| **Speak** | Always on | Sends itself after you pause, with a countdown you can stop. |

*For engineers:*

Modes are **Send**, **Push to talk** and **Speak**; default Send, persisted in localStorage as `yoke.voice.mode`. Push to talk: the talk key is stored in localStorage as `yoke.voice.talkKey` (`Fn`, `MetaLeft`, `MetaRight` or `AltRight`; default `Fn`, which was `⌘` before v0.1.25). The web view never sees Fn, so the native side reads it and replays each press; while Fn is the key and Push to talk is on, Fn in Yoke doesn't open the emoji picker or dictation, and in the terminal the key is never Push to talk. A hold of the button under 300 ms is ignored; pressing another key, clicking, or the window losing focus abandons a hold; after release Yoke waits up to 8 s for the final transcript before sending.

## Speak and the countdown

*For newcomers:*

In Speak, the words you say appear at the end of your message as you talk, a shade lighter until Yoke is sure of them. When you stop, a bar fills up with **Sending in …** so you can see it's about to go. A finished sentence goes after about 3 seconds; if you trail off mid-sentence, it waits about 10. Keep talking and it waits. Start typing and it pauses. To send right away, press `Return` (or `⌘Return`, if that's the key you send with) while the bar fills, or end with **"send it"**.

While a reply is read aloud, the microphone is off, so Yoke doesn't take its own voice for yours. It comes back on when the reply ends.

Very short sounds like "yeah" or "um" are never sent on their own. If you'd rather press the button yourself, switch **Auto-send** off.

*For builders and engineers:*

While a reply plays aloud, Speak and Push to talk close the microphone and the bar says "Paused while Yoke speaks". Your draft stays, and the microphone opens again when playback ends. A countdown the reply interrupted starts over.

Live words are drawn in a lighter shade right after the draft's last character, and join it at each pause. After a pause, "Sending in 3s" counts down as the bar fills: 3 s when the draft ends with `.`, `?` or `!`, and 10 s otherwise, including after a trailing word such as "and", "to" or "um" and after an ellipsis. Talking cancels it; typing or moving the caret pauses it ("Paused while you type") and it restarts from a full wait 1 s after your last keystroke. The [key that sends](https://yoke.is/docs/chat-and-board#send-key) sends at once while it counts, even with the focus outside the message box, unless it's on a link or another control, or a dialog is open. A draft you typed into still sends on the 3 s wait if it ends a sentence. Ending with "send it" sends after about a second. Drafts under two words, and drafts of only filler ("yeah", "mm-hmm", "um", "okay"), never auto-send. The **Auto-send** switch appears only in Speak; it's on by default (off for invited people).

## Replies read aloud in Speak

*For newcomers:*

In Speak, Yoke also reads each new reply aloud as it finishes, one at a time. While it reads, the bar says **Responding**.

To keep the replies quiet, click the speaker button in the bar, or press `⌘⇧R`. While a reply plays muted, the bar says **Muted** and its words still light up as they would be read. A muted reply still uses credits. Press the button or `⌘⇧R` again to hear them.

Press `Esc` or **Stop** while a reply is being read and it ends. Speak then reads no more replies until you switch to **Send** or **Push to talk** and back to **Speak**. Reading aloud uses credits: with none left, or with AI Enabled off, Speak stops reading replies until credits or AI Enabled come back.

*For builders:*

Since v0.1.23, Speak reads each reply that finishes in the open chat, one at a time and never over another reading, and the top bar's **Read aloud** switch is gone. It doesn't read replies in a project you joined as an invited person. The voice and speed are the ones in **Settings → Read aloud**, and each reply costs 1 credit per started 1,000 characters, at least 1 (see [Chat](https://yoke.is/docs/chat-and-board#chat)).

The speaker button in the bar, shown only in Speak, and `⌘⇧R` mute or unmute reply audio. Yoke remembers the choice, and it also applies to **Listen** while you're in Speak. A muted reply is still charged and still highlights its words; the bar says "Muted" instead of "Responding".

`Esc` or the global **Stop** during a reading holds Speak's reading until you switch away from Speak and back; clicking Speak while it's already chosen doesn't lift it. If a reply's charge is refused (no credits, or AI Enabled off), Speak reads no more replies until a later status check shows credits and AI Enabled are back.

*For engineers:*

Since v0.1.23. Replies are queued as they finish in the open chat's own project, never a joined one, and played one at a time through the same player and per-reply charge as **Listen**. The mute state is stored in localStorage as `yoke.voice.replyMuted`; muted playback still authorizes the charge and runs the word timing, without sound, and the bar's caption is "Muted" instead of "Responding". `⌘⇧R` toggles it.

A stop during automatic playback (`Esc`, or the global Stop) clears the queue and holds reading until Speak is turned off and on again (choosing it while it's already on is a no-op). A charge the relay refuses clears the queue and holds reading until an AI status read reports credits and AI Enabled, or Speak is turned on again; the refusal shows as "Last playback attempt: …". An AI status read that reports AI Enabled off or no credits holds reading the same way, and shows that status instead.

## When Speak can't check your voice

*For newcomers and builders:*

Once you've recorded your voice in Settings, Speak holds speech that isn't yours. If it can't tell whether something was your voice, it holds that too instead of sending it, and says **Couldn't check the latest was your voice**. If the voice model is broken it adds "record your voice again in Settings to fix it". Click **It was me** to move the held words into the box.

*For engineers:*

With a voiceprint enrolled, a judgeable segment that can't be scored (a missing or corrupt model, or a measurement that yields nothing) comes back unmatched with a kind, `model` or `measure`, and is held under the "Not you" line. The raw error goes only to the backend log; the voice log records `held-unchecked` with a word count. No voiceprint, or a segment under 1 s, sends as before. Recording again re-downloads and verifies the model.

## When Speak switches to Push to talk

*For newcomers and builders:*

In Speak, Yoke hears everything near your Mac, including people talking in the room. When your agent can tell that something it heard wasn't meant for it, it doesn't answer it. If that happens twice within ten minutes, Yoke switches you from Speak to **Push to talk** so the room stops reaching your agent, and the bar says **Switched to Push to talk: I was hearing room conversation. Click Speak to turn it back on.**

Nothing is lost: hold `Fn` (or the key you chose) to talk, or click **Speak** when the room is quiet again.

*For engineers:*

Since v0.1.4. An agent marks a reply as room conversation by starting it with `<!-- yoke:room-conversation -->`; Yoke hides those replies. Only final replies to your own messages count (another person's mic in a shared room isn't yours). Two within a 10-minute window while in Speak set the mode to Push to talk, and the notice replaces "\[Fn\] to talk" (or the chosen key) in the bar until the next mode change, which also resets the count.

## Focus pause

*For newcomers and builders:*

Speak only listens while Yoke is the app in front. When you switch to another app, lock the screen or put your Mac to sleep, it pauses (the button says **Paused while Yoke is in the background**) and picks up again when you come back. So a phone call in another app doesn't end up as a message to your agents.

The microphone also turns off while you look at the Board or Settings, so the talk key can't start talking to a chat you can't see. It turns back on when you return to the chat.

*For engineers:*

Since v0.1.3 the capture pipeline pauses on window blur, screen lock and sleep, and resumes on focus. Push to talk is unaffected because a hold is abandoned on blur anyway. Since v0.1.5 the main composer also counts as in front only while it's on screen: switching to the Board or Settings closes the mic and drops a hold in progress, and returning to the chat reopens it.

## What the colours mean

*For newcomers, builders and engineers:*

**Speak** turns amber while it's listening; **Push to talk** turns amber while you hold it. **Red** means the microphone isn't working (see below).

## Microphone access and the speech model

*For newcomers:*

The first time you use voice, your Mac asks whether Yoke may use the microphone. Click **Allow**. If you clicked Don't Allow by mistake, Yoke shows **Open System Settings**; click it and switch Yoke on.

Yoke then downloads its speech engine, about 660 MB, once. In versions before v0.1.48 that download has failed since December 25, 2026: if you see a message about bytes, update Yoke and try again. The bar shows its progress. After that, voice works even without the internet, and your voice is turned into text on your Mac without the audio being sent anywhere.

*For builders:*

macOS asks for microphone access on first use. If it's off, Yoke says "Yoke can't hear you: microphone access is off." with an **Open System Settings** button (Privacy & Security → Microphone). First use also downloads the speech models (about 660 MB) once; transcription then runs fully offline on your Mac. Before v0.1.48 this download fails with a size mismatch, because the publisher replaced the file on December 25, 2026; update Yoke. A Mac that already has the models keeps them. If a download fails, Yoke says what to do: check your connection, wait a few minutes, free up 1 GB, or update.

*For engineers:*

On-device pipeline: Silero VAD plus NVIDIA Parakeet-TDT 0.6b v2 (int8) via [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx). First use fetches the four published Parakeet files (≈661 MB) from a fixed commit of the publisher's Hugging Face repository, whose files can't change under the same address, and the 0.6 MB VAD from sherpa-onnx's GitHub releases, into `~/Library/Application Support/is.yoke.app/voice-models/` and verifies size and SHA-256. Versions before v0.1.48 fetched a tarball from the GitHub release, which was replaced on December 25, 2026, so their first download fails. The files are the same ones, so a Mac that has them downloads nothing. Transcription itself makes no network calls: the audio isn't sent off the Mac, and the text goes only where a typed message would (your agents, and a room's relay, encrypted, when the project is shared). Updates install only on restart so the TCC microphone grant survives.

## Drag to ask

*For newcomers and builders:*

Want to ask about something on screen? Start on an empty spot, where the pointer is an arrow, and drag a dotted box around it. The rest of the window dims. When you let go, a picture of that part opens, titled **Selection**. Nothing has been sent yet. Click **Chat** to ask: a small box titled **Ask … about** opens and, a moment later, asks your agent **Tell me about this.** If you already asked about the same thing, it shows that conversation instead of asking again. Type a follow-up if you like. If **Chat** is greyed out, Yoke found no words or items in the box: click **Sketch** and draw on the picture first. Since v0.1.48 another button asks Yoke's Help about what you selected, and you can ask more in the same box. It is beside **Chat**, and its name is **Ask Help** since v0.1.50 (**Help** before). It shows in your own projects while the Concierge is running. Since v0.1.50 the life-buoy, set apart from the other buttons, is **Get support**: one press sends the picture and its text to Yoke's support team as a ticket, so look at the picture first ([what it sends](https://yoke.is/docs/privacy#support)). You then see the ticket's number, and can add a comment. It's in Yoke for Mac, not in a browser. Press `Esc` to close the picture or the question box. Once the opening question has gone, closing sends nothing more. Since v0.1.44, a follow-up you haven't sent is there when you ask about the same thing again, until you quit Yoke.

The pointer shows what pressing does: where you see a text cursor, or in the blank space beside a message's or a task's words, pressing selects text as usual; where you see a hand, pressing drags (a Board card, or the edge of a pane). Hold `⌥` (Option) to draw a box starting in that blank space instead, or on a card.

Selecting text in the chat or a task copies it for you: the words stay highlighted and a small note says **Copied**. Nothing is sent. To ask about the words, click **Ask about this** in that note. In the terminal, a selection is copied too, and `⌘`-`C` copies without stopping what's running.

*For engineers:*

A press on empty space (the arrow cursor) that moves more than 6 px draws a selection box and dims everything outside it; a press on selectable text (the I-beam) selects text, as does one in the blank space beside it since v0.1.41 (past a line's end, or between paragraphs, in a message, an opened document or a task), and one on something draggable (a Board card, a pane edge: the grab hand) drags it. `⌥` starts a box in that blank space or on a card too, but not on a line of text, in a text field or in the composer. Release captures the box and opens it in a viewer titled "Selection"; nothing is sent. **Chat** there opens "Ask \<Concierge> about", which sends the opening question "Tell me about this." after 1.5 s, unless you close it first or already asked about the same selection (answered, or sent in the last 10 minutes), which shows that exchange instead; a picture you drew on is always asked about. If that send fails, the popover says why. The message carries a text description of the covered elements, and the picture only if you drew on it with **Sketch**. With no text or labeled items in the box, **Chat** stays off until you do. **Ask Help**, beside **Chat** (since v0.1.50; before that **Help**, in its own box, since v0.1.48), opens "Ask Help about" in the same way: the question goes to the project's Concierge with `@help` in front, and so do follow-ups that don't start by naming someone. It shows only to the project's Owner, while the Concierge is in the swarm. **Get support**, the life-buoy in a box of its own (since v0.1.50, in the Mac app), makes one support ticket of type `bug` on that press, with the picture and the text description, once you're signed in; a selection over something only the project's Owner sees makes no picture, so no ticket. `Esc` or a click outside closes the viewer or the popover. Since v0.1.44, words left unsent in the popover come back when it opens on the same thing, in the same project and channel, until Yoke quits; they are kept in memory only.

A text drag in chat or a task panel copies the selection to the clipboard locally and keeps the native highlight, which survives the chat's and panel's refreshes; its popup shows Copying…, Copied (or Copy failed, with a Copy retry) and **Ask about this**, which opens the same Ask popover with the selected text as its context. Moving focus into a text field dismisses the popup. The terminal uses xterm's own selection; `⌘`-`C` copies it and sends no interrupt.

Next: [Chat and Board](https://yoke.is/docs/chat-and-board)

Source: https://yoke.is/docs/voice
