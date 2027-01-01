// The home page hero: a live replica of the Yoke app, drawn with the app's own CSS (app-ui.css) inside
// a shadow root, playing a ~44 s story on a loop with Hooli's made-up Search team. A camera zooms into
// each moment: teammates talk in the project's chat, Priya speaks her request and it sends when she
// pauses, the Concierge hands work to a Claude and a Codex agent who work at the same time, Priya raises
// a task's priority on the board, Memory keeps who decided what, and the Ship tab shows how it ships.
// Under the window each chapter, when it plays, links to its feature on /features.
//
// Mount: the hero's <div class="hero-demo" id="app-demo"></div> plus this script (defer). Under
// prefers-reduced-motion it draws one still frame and never animates. It pauses off screen, when the
// tab is hidden, and with its Pause button.
(() => {
  const host = document.getElementById("app-demo");
  if (!host) return;
  // The page holds the slot's space for this script; give it back if the demo can't be drawn.
  let stop = () => {};
  const giveUp = () => { stop(); host.classList.remove("is-live"); host.classList.add("no-demo"); };
  if (host.shadowRoot) return;   // already drawn
  if (!host.attachShadow) return giveUp();
  try {
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const reduced = motion.matches;

    const PRODUCT = {"Cl": "<svg aria-hidden=\"true\" fill=\"currentColor\" fill-rule=\"evenodd\" height=\"1em\" viewBox=\"0 0 24 24\" width=\"1em\" xmlns=\"http://www.w3.org/2000/svg\"><path clip-rule=\"evenodd\" d=\"M20.998 10.949H24v3.102h-3v3.028h-1.487V20H18v-2.921h-1.487V20H15v-2.921H9V20H7.488v-2.921H6V20H4.487v-2.921H3V14.05H0V10.95h3V5h17.998v5.949zM6 10.949h1.488V8.102H6v2.847zm10.51 0H18V8.102h-1.49v2.847z\"></path></svg>", "Cx": "<svg aria-hidden=\"true\" fill=\"currentColor\" fill-rule=\"evenodd\" height=\"1em\" viewBox=\"0 0 24 24\" width=\"1em\" xmlns=\"http://www.w3.org/2000/svg\"><path clip-rule=\"evenodd\" d=\"M8.086.457a6.105 6.105 0 013.046-.415c1.333.153 2.521.72 3.564 1.7a.117.117 0 00.107.029c1.408-.346 2.762-.224 4.061.366l.063.03.154.076c1.357.703 2.33 1.77 2.918 3.198.278.679.418 1.388.421 2.126a5.655 5.655 0 01-.18 1.631.167.167 0 00.04.155 5.982 5.982 0 011.578 2.891c.385 1.901-.01 3.615-1.183 5.14l-.182.22a6.063 6.063 0 01-2.934 1.851.162.162 0 00-.108.102c-.255.736-.511 1.364-.987 1.992-1.199 1.582-2.962 2.462-4.948 2.451-1.583-.008-2.986-.587-4.21-1.736a.145.145 0 00-.14-.032c-.518.167-1.04.191-1.604.185a5.924 5.924 0 01-2.595-.622 6.058 6.058 0 01-2.146-1.781c-.203-.269-.404-.522-.551-.821a7.74 7.74 0 01-.495-1.283 6.11 6.11 0 01-.017-3.064.166.166 0 00.008-.074.115.115 0 00-.037-.064 5.958 5.958 0 01-1.38-2.202 5.196 5.196 0 01-.333-1.589 6.915 6.915 0 01.188-2.132c.45-1.484 1.309-2.648 2.577-3.493.282-.188.55-.334.802-.438.286-.12.573-.22.861-.304a.129.129 0 00.087-.087A6.016 6.016 0 015.635 2.31C6.315 1.464 7.132.846 8.086.457zm-.804 7.85a.848.848 0 00-1.473.842l1.694 2.965-1.688 2.848a.849.849 0 001.46.864l1.94-3.272a.849.849 0 00.007-.854l-1.94-3.393zm5.446 6.24a.849.849 0 000 1.695h4.848a.849.849 0 000-1.696h-4.848z\"></path></svg>", "Ge": "<svg aria-hidden=\"true\" fill=\"currentColor\" fill-rule=\"evenodd\" height=\"1em\" viewBox=\"0 0 24 24\" width=\"1em\" xmlns=\"http://www.w3.org/2000/svg\"><path d=\"M20.616 10.835a14.147 14.147 0 01-4.45-3.001 14.111 14.111 0 01-3.678-6.452.503.503 0 00-.975 0 14.134 14.134 0 01-3.679 6.452 14.155 14.155 0 01-4.45 3.001c-.65.28-1.318.505-2.002.678a.502.502 0 000 .975c.684.172 1.35.397 2.002.677a14.147 14.147 0 014.45 3.001 14.112 14.112 0 013.679 6.453.502.502 0 00.975 0c.172-.685.397-1.351.677-2.003a14.145 14.145 0 013.001-4.45 14.113 14.113 0 016.453-3.678.503.503 0 000-.975 13.245 13.245 0 01-2.003-.678z\"></path></svg>", "Gr": "<svg aria-hidden=\"true\" fill=\"currentColor\" fill-rule=\"evenodd\" height=\"1em\" viewBox=\"0 0 24 24\" width=\"1em\" xmlns=\"http://www.w3.org/2000/svg\"><path d=\"M9.27 15.29l7.978-5.897c.391-.29.95-.177 1.137.272.98 2.369.542 5.215-1.41 7.169-1.951 1.954-4.667 2.382-7.149 1.406l-2.711 1.257c3.889 2.661 8.611 2.003 11.562-.953 2.341-2.344 3.066-5.539 2.388-8.42l.006.007c-.983-4.232.242-5.924 2.75-9.383.06-.082.12-.164.179-.248l-3.301 3.305v-.01L9.267 15.292M7.623 16.723c-2.792-2.67-2.31-6.801.071-9.184 1.761-1.763 4.647-2.483 7.166-1.425l2.705-1.25a7.808 7.808 0 00-1.829-1A8.975 8.975 0 005.984 5.83c-2.533 2.536-3.33 6.436-1.962 9.764 1.022 2.487-.653 4.246-2.34 6.022-.599.63-1.199 1.259-1.682 1.925l7.62-6.815\"></path></svg>"};
    const MEMORY = "<svg class=\"icon\" width=\"16\" height=\"16\" aria-hidden=\"true\" viewBox=\"0 0 24 24\" fill=\"currentColor\" xmlns=\"http://www.w3.org/2000/svg\"><path d=\"M19.5 4.7832V7.6709L22 9.11426V14.8867L19.499 16.3311L19.5 19.2178L14.5 22.1045L12 20.6611L9.5 22.1045L4.5 19.2178V16.3311L2 14.8877L2.00098 9.11328L4.5 7.66992V4.78418L9.5 1.89746L11.999 3.34082L14.501 1.89648L19.5 4.7832ZM13 5.07227L12.999 8.42285L15.9639 10.1338L14.9639 11.8662L11 9.57715V5.07324L9.5 4.20703L6.49902 5.93848V8.8252L4 10.2676V13.7334L6.5 15.1768V18.0635L9.5 19.7959L11 18.9287L11.001 15.5771L8.03613 13.8652L9.03613 12.1338L13.001 14.4229V18.9297L14.5 19.7959L17.5 18.0625V15.1768L20 13.7324V10.2695L17.499 8.8252L17.5 5.9375L14.501 4.20605L13 5.07227Z\"/></svg>";
    const ICON = {
      discuss: '<path d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"/>',
      chat: '<path d="M2.25 12.76c0 1.6 1.123 2.994 2.707 3.227 1.087.16 2.185.283 3.293.369V21l4.076-4.076a1.526 1.526 0 0 1 1.037-.443 48.282 48.282 0 0 0 5.68-.494c1.584-.233 2.707-1.626 2.707-3.228V6.741c0-1.602-1.123-2.995-2.707-3.228A48.394 48.394 0 0 0 12 3c-2.392 0-4.744.175-7.043.513C3.373 3.746 2.25 5.14 2.25 6.741v6.018Z"/>',
      sketch: '<path d="M4 15c2 -4.97 7.356 -11 9 -11c4.25 0 -5.5 11.958 -3 13s5.65 -6.678 7.4 -5.902c1.75 .777 -1.05 7.589 -.3 8.63s3.15 -.897 3.9 -2.728"/>',
      build: '<path d="m15 12-9.373 9.373a1 1 0 0 1-3.001-3L12 9"/><path d="m18 15 4-4"/><path d="m21.5 11.5-1.914-1.914A2 2 0 0 1 19 8.172v-.344a2 2 0 0 0-.586-1.414l-1.657-1.657A6 6 0 0 0 12.516 3H9l1.243 1.243A6 6 0 0 1 12 8.485V10l2 2h1.172a2 2 0 0 1 1.414.586L18.5 14.5"/>',
      inbox: '<polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11"/>',
      people: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><path d="M16 3.128a4 4 0 0 1 0 7.744"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><circle cx="9" cy="7" r="4"/>',
      library: '<path d="m16 6 4 14"/><path d="M12 6v14"/><path d="M8 8v12"/><path d="M4 4v16"/>',
      help: '<circle cx="12" cy="12" r="10"/><path d="m4.93 4.93 4.24 4.24"/><path d="m14.83 9.17 4.24-4.24"/><path d="m14.83 14.83 4.24 4.24"/><path d="m9.17 14.83-4.24 4.24"/><circle cx="12" cy="12" r="4"/>',
      down: '<path d="m6 9 6 6 6-6"/>',
      board: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M8 7v7"/><path d="M12 7v4"/><path d="M16 7v9"/>',
      deploy: '<path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"/><path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09"/><path d="M9 12a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.4 22.4 0 0 1-4 2z"/><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 .05 5 .05"/>',
      shipped: '<path d="M12 22V12"/><path d="m16 17 2 2 4-4"/><path d="M21 11.127V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.729l7 4a2 2 0 0 0 2 .001l1.32-.753"/><path d="M3.29 7 12 12l8.71-5"/><path d="m7.5 4.27 8.997 5.148"/>',
    };
    const icon = (k) => k === "memory" ? MEMORY : `<svg class="icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k]}</svg>`;
    // The app's beadChip/markIcon/chiclet structure, with made-up P2 tasks for this story.
    const taskLabel = (id) => `task-${id.slice(id.lastIndexOf("-") + 1)}`;
    const taskPill = (id) => `<button type="button" class="chip bead-pill" tabindex="-1" data-bead="${id}"><i class="dot" aria-hidden="true"></i>${taskLabel(id)}<span class="prio" aria-hidden="true">P2</span></button>`;
    // The picture beside a Claude agent's message, as the app draws it.
    const FACE = `<span class="kind msg-face" aria-hidden="true">${PRODUCT.Cl}</span>`;
    // The app's priority chiclets (board.ts PRIORITIES): colour and name per level.
    const PRIO = { 0: ["var(--bad, #a61b1b)", "Urgent"], 1: ["#7c3aed", "High"], 2: ["#2563eb", "Medium"], 3: ["#6f6d66", "Low"], 4: ["", "Someday"] };
    // Colours go on through the CSSOM (paint()), since the page's CSP blocks style attributes.
    const chiclet = (p) => `<span class="prio${p === 4 ? " outline" : ""}" data-p="${p}" title="P${p} ${PRIO[p][1]}">P${p}</span>`;
    const card = (id, title, col, who = "", size = "S", prio = 2) =>
      `<div class="card" data-card="${id}"><p class="t">${title}</p><div class="s"><span class="chip c-${col}">${taskLabel(id)}</span>${chiclet(prio)}${who ? `<span class="who-tag">${who}</span>` : ""}<span class="size">${size}</span></div></div>`;
    const lane = (col, name, cards) =>
      `<section class="lane lane-${col}" data-lane="${col}"><h3>${name}<span data-count>${cards.length}</span></h3><div class="lane-cards">${cards.join("")}</div></section>`;
    // Lucide 1.90.0: the app's 16px tool glyphs (LICENSES/ISC-lucide.txt).
    const COMPOSER_TOOLS = `
      <button type="button" class="vc-tool" tabindex="-1" aria-label="Attach a file" title="Attach a file"><svg class="icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m16 6-8.414 8.586a2 2 0 0 0 2.829 2.829l8.414-8.586a4 4 0 1 0-5.657-5.657l-8.379 8.551a6 6 0 1 0 8.485 8.485l8.379-8.551"/></svg></button>
      <button type="button" class="vc-tool" tabindex="-1" aria-label="Take a screenshot" title="Take a screenshot"><svg class="icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 3a2 2 0 0 0-2 2"/><path d="M19 3a2 2 0 0 1 2 2"/><path d="M21 19a2 2 0 0 1-2 2"/><path d="M5 21a2 2 0 0 1-2-2"/><path d="M9 3h1"/><path d="M9 21h1"/><path d="M14 3h1"/><path d="M14 21h1"/><path d="M3 9v1"/><path d="M21 9v1"/><path d="M3 14v1"/><path d="M21 14v1"/></svg></button>
      <button type="button" class="vc-tool" tabindex="-1" aria-label="Draw on a canvas" title="Draw on a canvas"><svg class="icon" width="16" height="16" aria-hidden="true" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M20 8V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h6"/><path d="M6 12c1-3 2 3 3 0s2 2 3-1"/><path d="m13 19 1-4 6-6a1.4 1.4 0 0 1 2 2l-6 6-3 2Z"/><path d="m18 11 2 2"/></svg></button>
      <button type="button" class="vc-tool" tabindex="-1" aria-label="Terminal" title="Terminal" aria-pressed="false"><svg class="icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m7 11 2-2-2-2"/><path d="M11 13h4"/><rect width="18" height="18" x="3" y="3" rx="2" ry="2"/></svg></button>
      <button type="button" class="vc-tool emoji-button" tabindex="-1" aria-label="Emoji" title="Emoji"><svg class="icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 10V9"/><path d="M16.472 15a6 6 0 0 1-8.943 0"/><path d="M9 10V9"/><circle cx="12" cy="12" r="10"/></svg></button>`;
    // Each chapter: its name, the /features section it links to, and one line on what it shows.
    const CHAPTERS = [
      ["Multiplayer", "/features#rooms", "Invite anyone into a project with a link. People and agents share one chat."],
      ["Talk to your swarm", "/features#voice", "Voice first: Speak and pause, and it sends. Hold Fn to talk in loud rooms, or type and Send."],
      ["Human to agent handoff", "/features#concierge", "Tell the Concierge what you want. It hands out the work and reports back."],
      ["Agent swarm", "/features#agents", "Claude Code and Codex agents work at the same time. Green is working."],
      ["Set and track priorities", "/features#board", "Every task lands on a live board. Set a priority and the swarm works in that order."],
      ["Organizational memory", "/features#sparkle", "Your team’s decisions become standing answers the whole swarm uses."],
      ["Deploy what you built", "/features#deploy", "The Ship tab shows how each project ships and how to check what’s live."],
    ];
    // The app's voice meter: 32 bars. hero-demo.css gives each its height while someone talks.
    const METER = "<i></i>".repeat(32);

    // The window as the story starts. Rebuilt at the top of every loop.
    const WINDOW = `
      <nav class="side">
        <div class="side-head"><h2>Projects</h2></div>
        <ul class="projects">
          <li><span class="proj" aria-current="true"><span class="mono green">S</span><span class="name">Search</span><span class="sub">search on this Mac</span></span></li>
          <li><span class="proj"><span class="mono gray">M</span><span class="name">Mail</span><span class="sub">mail on mail-studio</span></span></li>
          <li><span class="proj"><span class="mono gray">A</span><span class="name">Ads</span><span class="sub">ads on build-mini</span></span></li>
        </ul>
        <span class="grow"></span>
        <button type="button" class="add" tabindex="-1">${icon("inbox")}Inbox</button>
        <button type="button" class="add" tabindex="-1">${icon("people")}People</button>
        <button type="button" class="add" tabindex="-1">${icon("library")}Library</button>
        <button type="button" class="add" tabindex="-1" data-tab="memory">${icon("memory")}Memory</button>
        <button type="button" class="add" tabindex="-1">Search<kbd>⌘K</kbd></button>
        <button type="button" class="add" tabindex="-1">${icon("help")}Help</button>
        <div class="account"><span class="account-row"><span class="avatar" aria-hidden="true">P</span><span class="name">Priya Raman</span>${icon("down")}</span></div>
      </nav>
      <div class="app-bar">
        <div class="bar-side"><h1>Search</h1></div>
        <div class="modes view-toggle" role="group" aria-label="View">
          <button type="button" tabindex="-1" data-tab="chat" aria-pressed="true">${icon("discuss")}<span class="view-word">Discuss</span></button>
          <button type="button" tabindex="-1" data-tab="board" aria-pressed="false">${icon("build")}<span class="view-word">Build</span></button>
          <button type="button" tabindex="-1" data-tab="deploy" aria-pressed="false">${icon("deploy")}<span class="view-word">Ship</span></button>
          <button type="button" tabindex="-1" aria-pressed="false">${icon("shipped")}<span class="view-word">Use</span></button>
        </div>
        <div class="bar-side bar-end"><span class="meta">Concierge · search on this Mac</span></div>
      </div>
      <main class="views">
        <section class="view view-chat">
          <div class="sub-bar build-bar"><div class="sub-seg discuss-views" role="group" aria-label="Discuss views"><button type="button" tabindex="-1" aria-pressed="true">${icon("chat")}Chat</button><button type="button" tabindex="-1" aria-pressed="false">${icon("sketch")}Sketch</button></div></div>
          <div class="thread"><div class="col" data-thread>
            <div class="msg spoken"><div class="who">${FACE}<b>Concierge</b><span class="who-at">9:02</span></div><p>Morning. Overnight, crawler finished the news-site list and review approved two fixes. Nothing needs you.</p></div>
          </div></div>
          <div class="col composer-wrap">
            <div class="vc"><div class="vc-listen" data-listen hidden><span class="vc-level">${METER}</span><span class="vc-state"><span class="vc-dot"></span><span data-caption>Listening</span></span></div><div class="vc-box">
              <div class="vc-field"><textarea class="vc-text" data-composer rows="2" aria-label="Message" placeholder="Message Concierge — @ to ask another" tabindex="-1" readonly></textarea></div>
              <div class="vc-row">
                <div class="vc-modes" role="group" aria-label="Input mode"><button type="button" tabindex="-1" data-mode="send" aria-pressed="true">Send</button><button type="button" tabindex="-1" data-mode="ptt" aria-pressed="false" aria-label="Push to talk: choose it, then hold Fn to talk"><kbd class="talk-key">Fn</kbd> to talk</button><button type="button" tabindex="-1" data-mode="speak" aria-pressed="false">Speak</button></div>
                <button type="button" class="vc-toggle" role="switch" aria-checked="true" tabindex="-1" data-autosend hidden><span class="vc-sw"></span>Auto-send</button>
                <span class="vc-spacer"></span><div class="vc-tools">${COMPOSER_TOOLS}</div><button type="button" class="vc-send" tabindex="-1" data-send disabled>Send</button>
              </div>
            </div></div>
          </div>
        </section>
        <section class="view view-deploy deploy-view" aria-label="Deploy">
          <header class="deploy-title"><div class="deploy-title-row"><h2>How the Search project ships</h2><button type="button" class="deploy-refresh" tabindex="-1">Refresh</button></div></header>
          <ul class="deploy-methods">
            <li data-method><div><strong>GitHub Actions</strong></div><p>deploy.yml runs on every merge to main and publishes the search service.</p></li>
            <li data-method><div><strong>Feature flags</strong><span class="deploy-candidate">Candidate</span></div><p>flags.yaml turns <span class="code">fresh_first</span> on for a share of searches.</p></li>
          </ul>
          <section class="deploy-note" data-note><h3>Project deployment note</h3><p>.yoke/deploy.md · project guidance, not an executed deployment</p><pre>Merging to main ships the search service. Check what’s live on the status page, then turn fresh_first on for 5% of searches.</pre></section>
        </section>
        <section class="view view-board board-view">
          <div class="board-main"><div class="lanes">
            ${lane("backlog", "Backlog", [card("srch-42", "Rank fresher pages first", "backlog", "", "M", 1), card("srch-43", "Tests for the fresh_first flag", "backlog"), card("srch-46", "Show “updated” dates on results", "backlog", "", "S", 3)])}
            ${lane("blocked", "Blocked", [])}
            ${lane("in_progress", "In progress", [card("srch-45", "fresh_first flag, off by default", "in_progress", "ranker")])}
            ${lane("done", "Done", [card("srch-44", "Crawl 500 news sites every 15 min", "done", "", "M"), card("srch-51", "Log queries with zero results", "done")])}
          </div></div>
          <div class="prio-menu" role="menu" aria-label="Priority" data-prio-menu hidden>${[0, 1, 2, 3, 4].map((p) => `<button type="button" role="menuitemradio" tabindex="-1" aria-checked="${p === 2}" data-p="${p}">${chiclet(p)} ${PRIO[p][1]}</button>`).join("")}</div>

        </section>
        <section class="view view-memory memory">
          <div class="sub-bar mem-head"><div class="modes mem-view-switch" role="group" aria-label="Memory view"><button type="button" tabindex="-1" aria-pressed="false" data-mem-view="timeline">Timeline</button><button type="button" tabindex="-1" aria-pressed="true" data-mem-view="graph">Graph</button></div><select class="mem-who-filter" aria-label="Created by" tabindex="-1"><option>Everyone</option></select><span class="mem-by">Powered by Sparkle</span></div>
          <p class="mem-redaction">When chat is sent to Sparkle, the passwords, API keys and invite links Yoke recognizes are replaced with [REDACTED SECRET]. It can miss one.</p>
          <div class="mem-body" data-mem-body="graph">
            <div class="mem-graph"><section class="mem-map" aria-label="Memory map">
              <header class="mem-map-head"><h2>Project memory</h2><span class="mem-map-count" data-mem-count>2 saved or found memories</span></header>
              <div class="mem-plex"><div class="mem-plex-viewport"><div class="mem-project-plex" aria-label="Connected thoughts">
                <svg class="mem-project-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M50 45 Q25 45 25 20"/><path d="M50 45 Q75 45 75 20"/><path d="M25 20 Q17 45 17 78"/><path d="M25 20 Q50 45 50 78" data-connection="cap" hidden/><path d="M75 20 Q83 45 83 78"/></svg>
                <button type="button" tabindex="-1" class="mem-thought-select mem-plex-focus" data-node="project" aria-current="true"><span class="mem-thought-title">Search</span></button>
                <button type="button" tabindex="-1" class="mem-thought-select mem-plex-group mem-tone-decisions" data-node="decisions"><span class="mem-thought-title">Decisions</span></button>
                <button type="button" tabindex="-1" class="mem-thought-select mem-plex-group mem-tone-rules" data-node="rules"><span class="mem-thought-title">Rules</span></button>
                <button type="button" tabindex="-1" class="mem-thought-select mem-plex-leaf mem-tone-decisions" data-node="crawl" title="Crawl 500 news sites every 15 minutes"><span class="mem-thought-title">500 news sites / 15 min</span></button>
                <button type="button" tabindex="-1" class="mem-thought-select mem-plex-leaf mem-tone-decisions" data-node="cap" hidden title="Tests before the fresh_first flag ships — Lena Ortiz"><span class="mem-thought-title">Tests before it ships</span></button>
                <button type="button" tabindex="-1" class="mem-thought-select mem-plex-leaf mem-tone-rules" data-node="privacy" title="Zero-result queries are logged without the user’s IP — Lena Ortiz"><span class="mem-thought-title">Never log the user’s IP</span></button>
              </div></div></div>
            </section></div>
            <section class="mem-history" aria-label="Memory timeline">
              <ol class="mem-timeline" aria-label="Timeline" data-mems><li class="mem-day">Sun, Dec 13</li><li class="mem-row decision"><article class="mem-card"><div class="mem-card-head"><time>10:20 AM</time><span class="mem-kind">Decision</span></div><p class="mem-text">Crawl the top 500 news sites every 15 minutes; the rest after a day of clean error rates.</p><span class="mem-credit"><span class="mem-who">Marcus Webb</span></span></article></li><li class="mem-row saved"><article class="mem-card"><div class="mem-card-head"><time>9:15 AM</time><span class="mem-origin">Saved</span><span class="mem-pri">P1</span></div><p class="mem-text">Zero-result queries are logged without the user’s IP.</p><span class="mem-credit"><span class="mem-who">Lena Ortiz</span></span></article></li></ol>
            </section>
          </div>
        </section>
      </main>
      <aside class="panel">
        <div class="panel-head"><h2>Agents in Search</h2></div>
        <ul class="agents" data-agents>
          <li class="agent idle idle mark-gray"><span class="kind">${PRODUCT.Ge}</span><span class="who"><span class="name">review</span><span class="role">reviewer</span></span><span class="now">Idle</span></li>
        </ul>
      </aside>`;

    const AGENT = (id, mono, name, maker) =>
      `<li class="agent busy ok mark-green is-new" data-agent="${id}"><span class="kind" title="${maker}, working">${PRODUCT[mono]}</span><span class="who"><span class="name">${name}</span><span class="role">${maker}</span></span><span class="now"><span class="spin"></span><span data-now>Starting</span></span></li>`;
    const MEM = (text, who, where, when) =>
      `<li class="mem-row decision is-new"><article class="mem-card"><div class="mem-card-head"><time>${when}</time><span class="mem-kind">Decision</span></div><p class="mem-text">${text}</p><span class="mem-credit"><span class="mem-who">${who}</span><span>${where}</span></span></article></li>`;
    const remember = (text, who, where, when, node) => {
      $("[data-mems] .mem-day").insertAdjacentHTML("afterend", MEM(text, who, where, when));
      if (node) for (const el of win.querySelectorAll(`[data-node="${node}"], [data-connection="${node}"]`)) el.removeAttribute("hidden");
      $("[data-mem-count]").textContent = `${$("[data-mems]").querySelectorAll(".mem-card").length} saved or found memories`;
    };
    // Memory shows its Graph or its Timeline, one at a time.
    const memView = (name) => {
      $("[data-mem-body]").dataset.memBody = name;
      for (const b of win.querySelectorAll("[data-mem-view]")) b.setAttribute("aria-pressed", String(b.dataset.memView === name));
    };
    const ASK = "Fresher news results for Thursday’s launch, behind a flag. Tests before it ships.";
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = `<link rel="stylesheet" href="/app-ui.css"><link rel="stylesheet" href="/deploy-demo.css"><link rel="stylesheet" href="/hero-demo.css">
      <div class="stage-box" aria-hidden="true"><div class="stage"><div class="cam"><div class="yk hero-window" data-tab="chat"></div></div></div></div>
      <div class="under">
        <ol class="chapters" aria-label="Demo chapters">${CHAPTERS.map(([name], i) => `<li data-ch="${i}"><button type="button"><span>${name}</span></button></li>`).join("")}</ol>
        <button type="button" class="pause" hidden>Pause</button>
      </div>
      <p class="learn" data-learn hidden><span data-learn-note></span> <a data-more href="/features">Learn more</a></p>
      <p class="sr">Animation of the Yoke app with a made-up company, Hooli. Lena Ortiz and Marcus Webb talk with Priya Raman in the Search project’s chat. Priya switches the composer to Speak and says what she wants; it sends when she pauses. The Concierge hands the ranking change to a Claude agent and the tests to a Codex agent, who work at the same time. On the board Priya raises the tests to P1 and the cards move as the agents finish. Memory records the team’s decisions under the names of the people who made them, powered by Sparkle, and the Ship tab shows how the project ships.</p>`;
    const stageBox = root.querySelector(".stage-box");
    const stage = root.querySelector(".stage");
    const cam = root.querySelector(".cam");
    const win = root.querySelector(".hero-window");
    const chapters = [...root.querySelectorAll(".chapters li")];
    const learn = root.querySelector("[data-learn]");
    const button = root.querySelector(".pause");
    const $ = (sel) => win.querySelector(sel);
    const draft = (text) => { $("[data-composer]").value = text; $("[data-send]").disabled = !text.trim(); };
    host.classList.add("is-live");

    // The window has a fixed logical size and is scaled to fit its box. Narrow boxes drop the sidebar;
    // phone-width boxes get a portrait window with the agents panel under the current tab.
    let W = 1120;
    let H = 660;
    let fitW = 0;
    const fit = () => {
      const outer = host.getBoundingClientRect().width;   // unrounded; nothing above the host is transformed
      const w = stageBox.clientLeft ? outer - 2 * stageBox.clientLeft : outer;   // inside the box's border
      if (!w || w === fitW) return;   // the height written below must not re-trigger the observer
      fitW = w;
      const phone = outer < 540;
      const narrow = !phone && outer < 720;
      W = phone ? 440 : narrow ? 900 : 1120;
      H = phone ? 700 : 660;
      win.classList.toggle("narrow", narrow);
      win.classList.toggle("phone", phone);
      stage.style.width = `${W}px`;
      stage.style.height = `${H}px`;
      stage.style.transform = `scale(${w / W})`;
      stageBox.style.height = `${(H * w) / W}px`;
      if (shot) aim(shot, true);
    };

    // Camera: zoom so the targets fill most of the window, centred and kept inside it. Rects are
    // measured against the window's own rect, which carries every transform, so they come out in
    // window units whatever the camera is doing.
    let shot = null;
    const unit = () => { const r = win.getBoundingClientRect(); return { r, k: r.width / W }; };
    const aim = (targets, instant = false) => {
      shot = targets;
      cam.classList.toggle("cut", instant);
      if (!targets) { cam.style.transform = "none"; return; }
      const { r: o, k } = unit();
      const rects = [].concat(targets).flatMap((s) => [...win.querySelectorAll(s)]).map((el) => el.getBoundingClientRect()).filter((r) => r.width);
      if (!rects.length || !k) return;
      const x = (Math.min(...rects.map((r) => r.left)) - o.left) / k, y = (Math.min(...rects.map((r) => r.top)) - o.top) / k;
      const w = (Math.max(...rects.map((r) => r.right)) - o.left) / k - x, h = (Math.max(...rects.map((r) => r.bottom)) - o.top) / k - y;
      const pad = 36;
      const z = Math.max(1, Math.min(1.9, W / (w + pad * 2), H / (h + pad * 2)));
      const tx = Math.max(0, Math.min(W - W / z, x + w / 2 - W / (2 * z)));
      const ty = Math.max(0, Math.min(H - H / z, y + h / 2 - H / (2 * z)));
      cam.style.transform = `scale(${z}) translate(${-tx}px, ${-ty}px)`;
    };
    const wide = (instant = false) => aim(null, instant);

    // The app's bar: Discuss, Build, Ship and Use; Chat and Sketch are in Discuss's own bar. Memory lives in the sidebar.
    const tab = (name) => {
      win.dataset.tab = name;
      for (const b of win.querySelectorAll(".view-toggle [data-tab]")) b.setAttribute("aria-pressed", String(b.dataset.tab === name));
      const memory = win.querySelector('.side [data-tab="memory"]');
      if (name === "memory") memory.setAttribute("aria-current", "page");
      else memory.removeAttribute("aria-current");
    };
    const chapter = (i) => {
      chapters.forEach((li, n) => {
        li.classList.toggle("on", n === i);
        const control = li.querySelector("button");
        if (n === i) control.setAttribute("aria-current", "step");
        else control.removeAttribute("aria-current");
      });
      learn.hidden = !CHAPTERS[i];
      if (!CHAPTERS[i]) return;
      const [name, href, note] = CHAPTERS[i];
      learn.querySelector("[data-learn-note]").textContent = note;
      const more = learn.querySelector("[data-more]");
      more.href = href;
      more.setAttribute("aria-label", `Learn more about ${name}`);
    };
    // The composer's input mode, as the app shows it: Speak lit amber while the mic is live, with
    // the voice meter above the box and Auto-send beside the modes.
    const mode = (m) => {
      for (const b of win.querySelectorAll("[data-mode]")) {
        b.setAttribute("aria-pressed", String(b.dataset.mode === m));
        if (b.dataset.mode === "speak" && m === "speak") b.dataset.mic = "live";
        else delete b.dataset.mic;
      }
      $("[data-listen]").hidden = m !== "speak";
      $("[data-autosend]").hidden = m !== "speak";
    };
    const hear = (tone, caption) => { const l = $("[data-listen]"); l.dataset.tone = tone; l.querySelector("[data-caption]").textContent = caption; };
    const now = (agent, text, idle = false) => {
      const row = win.querySelector(`[data-agent="${agent}"]`);
      const el = row?.querySelector("[data-now]");
      if (!el) return;
      if (idle) {
        row.classList.replace("busy", "idle"); row.classList.replace("ok", "idle");
        row.classList.replace("mark-green", "mark-gray");
        row.querySelector(".spin")?.remove();
      }
      el.classList.remove("swap"); void el.offsetWidth;
      el.textContent = text; el.classList.add("swap");
    };
    const syncTaskPills = () => {
      const colors = { backlog: "var(--idle, #807e77)", blocked: "var(--warn-mark, #b05e00)", in_progress: "var(--ok, #2a8f52)", done: "var(--ink, #15140f)" };
      const words = { backlog: "Open", blocked: "Blocked", in_progress: "In progress", done: "Closed" };
      for (const pill of win.querySelectorAll(".bead-pill[data-bead]")) {
        const id = pill.dataset.bead;
        const card = win.querySelector(`[data-card="${id}"] .chip`);
        const column = [...card.classList].find((name) => name.startsWith("c-")).slice(2);
        const dot = pill.querySelector(".dot");
        dot.className = `dot col-${column}`;
        dot.style.background = colors[column];
        const p = win.querySelector(`[data-card="${id}"] .prio`).dataset.p;
        const prio = pill.querySelector(".prio");
        prio.textContent = `P${p}`;
        prio.style.setProperty("--pc", PRIO[p][0]);
        pill.title = `${taskLabel(id)} · ${words[column]} · P${p} ${PRIO[p][1]} · open on the board`;
      }
    };
    const paint = () => { for (const c of win.querySelectorAll(".prio[data-p]")) if (PRIO[c.dataset.p][0]) c.style.setProperty("--pc", PRIO[c.dataset.p][0]); };
    const add = (sel, html) => { win.querySelector(sel).insertAdjacentHTML("beforeend", html); syncTaskPills(); };
    const counts = () => {
      for (const l of win.querySelectorAll("[data-lane]")) l.querySelector("[data-count]").textContent = l.querySelectorAll(".card").length;
    };
    // Move a card to another lane, sliding it from where it was (FLIP, in window units).
    const move = (id, col, who) => {
      const el = win.querySelector(`[data-card="${id}"]`);
      if (!el) return;
      const { k } = unit();
      const a = el.getBoundingClientRect();
      const chip = el.querySelector(".chip");
      chip.className = `chip c-${col}`;
      syncTaskPills();
      if (who !== undefined) {
        el.querySelector(".who-tag")?.remove();
        if (who) el.querySelector(".prio").insertAdjacentHTML("afterend", `<span class="who-tag">${who}</span>`);
      }
      win.querySelector(`[data-lane="${col}"] .lane-cards`).prepend(el);
      counts();
      const b = el.getBoundingClientRect();
      if (reduced || seeking) return;
      el.classList.add("lift");
      el.animate([{ transform: `translate(${(a.left - b.left) / k}px, ${(a.top - b.top) / k}px)` }, { transform: "none" }],
        { duration: 900, easing: "cubic-bezier(.65,0,.35,1)" }).finished.then(() => el.classList.remove("lift"), () => {});
    };

    // [ms from loop start, action]. Speech is expanded into one step per few characters.
    const STEPS = [
      [0, () => chapter(0)],
      [600, () => aim(["[data-thread]"])],
      [1100, () => add("[data-thread]", '<div class="msg spoken them is-new" data-lena><div class="who"><span class="member-avatar msg-face" aria-hidden="true">LO</span><b>Lena Ortiz</b><span class="who-at">human, 10:36</span></div><div class="bubble">The news vertical launches Thursday. Tests before anything ships.</div></div>')],
      [2600, () => add("[data-thread]", '<div class="msg spoken them is-new" data-marcus><div class="who"><span class="member-avatar msg-face" aria-hidden="true">MW</span><b>Marcus Webb</b><span class="who-at">human, 10:38</span></div><div class="bubble">I’ll watch crawl errors this week.</div></div>')],
      [3700, () => aim(["[data-lena]", "[data-marcus]"])],
      [5000, () => { chapter(1); mode("speak"); hear("live", "Listening"); aim(["[data-marcus]", ".composer-wrap"]); }],
      [5900, () => hear("hearing", "Hearing you")],
      ...Array.from({ length: Math.ceil(ASK.length / 3) }, (_, i) => [6100 + i * 80, () => { draft(ASK.slice(0, (i + 1) * 3)); }]),
      [8500, () => hear("live", "Listening")],
      [9300, () => {
        draft("");
        add("[data-thread]", `<div class="msg spoken me is-new"><div class="who mine"><span class="member-avatar msg-face" aria-hidden="true">AL</span><b>Ana Lee</b><span>you</span><span class="who-at">10:40</span></div><div class="bubble">${ASK}</div></div><div class="working is-new" data-working><span class="dots"><i></i><i></i><i></i></span><span>Concierge is working on it</span></div>`);
      }],
      [10600, () => {
        chapter(2);
        $("[data-working]").remove();
        add("[data-thread]", `<div class="msg spoken is-new" data-reply><div class="who">${FACE}<b>Concierge</b><span class="who-at">10:41</span></div><p>On it. Two agents, working at the same time:</p><ul><li><b>ranker</b> (Claude Code) boosts fresh pages, behind <span class="chip">fresh_first</span></li><li><b>tests</b> (Codex) writes the tests for the flag</li></ul><p>On the board: ${taskPill("srch-42")} and ${taskPill("srch-43")}.</p></div>`);
        aim(["[data-reply]"]);
      }],
      [11600, () => add("[data-agents]", AGENT("ranker", "Cl", "ranker", "Claude Code"))],
      [12000, () => add("[data-agents]", AGENT("tests", "Cx", "tests", "Codex"))],
      [13000, () => { chapter(3); aim([".panel h2", "[data-agents]"]); }],
      [13700, () => now("ranker", "Reading ranking/score.py")],
      [14200, () => now("tests", "Writing tests for fresh_first")],
      [15400, () => now("ranker", "Adding freshness_boost() behind the flag")],
      [15900, () => now("tests", "12 tests written, 3 failing as expected")],
      [17100, () => now("ranker", "pytest tests/ranking: 40 passed")],
      [17600, () => now("tests", "Running against ranker’s change")],
      [18800, () => { chapter(4); wide(); tab("board"); }],
      [19600, () => aim([".lane h3", ".lane-cards"])],
      [20200, () => move("srch-42", "in_progress", "ranker")],
      [21000, () => move("srch-43", "in_progress", "tests")],
      [21900, () => { const m = $("[data-prio-menu]"); $('[data-card="srch-43"]').append(m); m.hidden = false; aim(['[data-card="srch-43"]', "[data-prio-menu]"]); }],
      [22900, () => { for (const b of win.querySelectorAll("[data-prio-menu] [data-p]")) b.setAttribute("aria-checked", String(b.dataset.p === "1")); }],
      [23500, () => { $("[data-prio-menu]").hidden = true; $('[data-card="srch-43"] .prio').outerHTML = chiclet(1); paint(); syncTaskPills(); win.querySelector('[data-lane="in_progress"] .lane-cards').prepend($('[data-card="srch-43"]')); now("tests", "P1: finishing the flag tests first"); aim([".lane h3", ".lane-cards"]); }],
      [24800, () => move("srch-45", "done", "")],
      [25700, () => { move("srch-43", "done", ""); now("tests", "52 tests passing"); }],
      [26500, () => move("srch-42", "done", "")],
      [27600, () => { chapter(5); wide(); tab("memory"); }],
      [28300, () => aim([".mem-head", ".mem-body"])],
      [28800, () => remember("Tests before the fresh_first flag ships.", "Lena Ortiz", "in chat", "10:36 AM", "cap")],
      [30300, () => remember("Fresher news ships behind <span class=\"code\">fresh_first</span>.", "Priya Raman", "spoken in chat", "10:41 AM")],
      [30700, () => memView("timeline")],
      [32800, () => { chapter(6); wide(); tab("deploy"); }],
      [33500, () => aim([".deploy-title", ".deploy-methods"])],
      [35500, () => aim(["[data-note]"])],
      [37800, () => { wide(); tab("chat"); add("[data-thread]", `<div class="msg spoken is-new" data-final><div class="who">${FACE}<b>Concierge</b><span class="who-at">10:58</span></div><p>Done: ${taskPill("srch-42")} is in, behind the flag, with 52 tests passing. Merging to main ships it; then turn <span class="chip">fresh_first</span> on for 5% of searches.</p></div>`); for (const a of ["ranker", "tests"]) now(a, "Done, idle", true); }],
      [38600, () => aim(["[data-final]"])],
      [42200, () => wide()],
    ];
    STEPS.sort((a, b) => a[0] - b[0]);
    const LOOP = 44000;
    const STILL = 7400;   // the frame shown under reduced motion: Priya speaking, the voice meter lit

    let t = 0, next = 0, last = 0, raf = 0, paused = false, visible = false, seeking = false;
    const reset = () => {
      win.innerHTML = WINDOW;
      paint();
      tab("chat"); wide(true); chapter(-1);
      t = 0; next = 0;
    };
    const run = (until) => { while (next < STEPS.length && t >= STEPS[next][0] && STEPS[next][0] <= until) STEPS[next++][1](); };
    const frame = (ts) => {
      raf = requestAnimationFrame(frame);   // first, so one failing step can't stop the loop
      t += Math.min(ts - last, 100); last = ts;
      run(Infinity);
      if (t >= LOOP - 700) stage.classList.add("fade");
      if (t >= LOOP) { reset(); stage.classList.remove("fade"); }
    };
    stop = () => { paused = true; cancelAnimationFrame(raf); };
    const sync = () => {
      cancelAnimationFrame(raf);
      if (visible && !paused && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); }
    };

    let held = [];
    const still = () => {
      cancelAnimationFrame(raf);
      for (const a of stage.getAnimations({ subtree: true })) a.cancel();
      held = [];
      reset();
      stage.classList.remove("fade", "paused");
      win.classList.add("still");
      t = STILL; run(STILL);
      wide(true); chapter(1);
      button.hidden = true;
    };

    // Replay from the initial state so revisiting a chapter cannot duplicate messages or cards.
    const chapterTimes = [3700, 7400, 12000, 17600, 23000, 30300, 33500];
    const seek = (i) => {
      cancelAnimationFrame(raf);
      for (const a of stage.getAnimations({ subtree: true })) a.cancel();
      held = [];
      paused = true;
      seeking = true;
      win.classList.add("still");
      reset();
      stage.classList.remove("fade");
      stage.classList.add("paused");
      t = chapterTimes[i];
      run(t);
      seeking = false;
      aim(shot, true);
      chapter(i);
      button.textContent = "Play";
    };
    chapters.forEach((li, i) => li.querySelector("button").addEventListener("click", () => seek(i)));

    reset();
    new ResizeObserver(fit).observe(stageBox);
    fit();
    // Each chapter has a fixed slot (hero-demo.css), sized for macOS's system font. A wider font
    // shrinks the labels until the longest fits, down to 10px, so the row keeps its wrap points.
    const labels = chapters.map((li) => li.querySelector("span"));
    const ol = root.querySelector(".chapters");
    let labelFrame = 0;
    const fitLabels = () => {
      labelFrame = 0;
      ol.style.fontSize = "";
      const over = Math.max(...labels.map((s) => s.getBoundingClientRect().width / s.parentElement.clientWidth));
      if (over > 1) ol.style.fontSize = `${Math.max(10, Math.floor(13 / over * 4) / 4)}px`;
    };
    // Measured on the next frame: changing the labels' size inside the observer would loop it.
    const labelObserver = new ResizeObserver(() => { labelFrame ||= requestAnimationFrame(fitLabels); });
    labels.forEach((s) => labelObserver.observe(s));
    [...root.querySelectorAll("link")].find((l) => l.getAttribute("href") === "/hero-demo.css").addEventListener("load", fitLabels);
    if (reduced) {
      still();
      return;
    }
    // Turned on while the page is open: stop where it is and show the still frame for good.
    motion.addEventListener("change", (e) => { if (e.matches) { paused = true; still(); } }, { once: true });
    button.hidden = false;
    button.addEventListener("click", () => {
      paused = !paused;
      if (!paused && win.classList.contains("still")) {
        win.classList.remove("still");
        // Seeking has already reached these states; resume only ongoing motion, not old entrances.
        for (const a of stage.getAnimations({ subtree: true })) {
          if (a.effect?.getTiming().iterations !== Infinity) a.finish();
        }
      }
      button.textContent = paused ? "Play" : "Pause";
      stage.classList.toggle("paused", paused);
      // Everything in flight: keyframes, transitions (camera, tabs) and card slides. Only what was
      // running is paused and only that is resumed, so finished fade-ins never replay.
      // getAnimations() flushes style first, so keyframes already frozen by .paused aren't "running".
      if (paused) {
        held = stage.getAnimations({ subtree: true }).filter((a) => a.playState === "running");
        for (const a of held) a.pause();
      } else {
        for (const a of held) if (a.playState === "paused") a.play();
        held = [];
      }
      sync();
    });
    document.addEventListener("visibilitychange", sync);
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; sync(); }).observe(host);
  } catch (e) {
    giveUp();
    throw e;
  }
})();
