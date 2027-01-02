// Which changes tell of the same feature as a release's pictured item, so /changelog shows it once: the
// change moves inside that item instead of standing below the release as an entry with a stock picture.
// Nothing in a release export names its commits, so this is a list made by hand: release, then the
// picture's id in public/release-visuals/, then the first 12 characters of each change's commit, newest
// first. An item no change repeats has an empty list. A change can be from before or after its release.
const CHANGES = {
  "v0.1.28": {
    "guest-channels": ["e223b0a5e0f3", "d77e8d769398"],
    "private-channels": ["43ecf3ba9356", "8382371598d8"],
    "channel-agents": ["adf645f0e4d8", "0258bcc1b8e8"],
    "mention-menu": ["d80741ba9c0e", "9b308db7116c"],
    "board-facets": ["ee023380a544"],
    "connect-linear": ["c4f5292279fb"],
    "autonomy-from-settings": ["25ee297c3a0c"],
    "local-web": [],
  },
  "v0.1.30": {
    "invite-people": ["81cd2bd4ca57"],
    "agents-rows": ["9a2b4947b251", "5e5065be926e"],
  },
  "v0.1.34": { reply: ["d19f02e7de2a", "3506a67f186a"] },
  "v0.1.35": {
    "build-deploy-shipped": ["1c33c68cfd86"],
    "help-ticket": ["bfff7828667f"],
    "yoke-team-messages": ["2555608157e8"],
  },
  "v0.1.36": {
    "threads-list": ["4382fccd55e8"],
    "emoji-picker": ["8647f373ea28"],
    "camera-bubble": ["009b3adadada"],
    "help-sidebar": ["c5f5bf332252"],
    "own-agent-message": ["4b55be4842e7"],
    "dark-theme": ["137c645f64fa"],
    "copy-logs": ["ecf069d6f88f"],
  },
  "v0.1.37": {
    "several-shared-projects": ["d39b2324a2e1"],
    "yoke-team-mention": ["4348ac2f3ef7"],
  },
  "v0.1.38": {
    "choose-option": ["8238e1ee73ed"],
    "keep-your-place": ["ab1bad92dfa3"],
    "epic-deploy": ["2088d1e43a61"],
    "paired-macs": ["0124ba76141a"],
  },
  "v0.1.43": { "chat-voices": ["449e50f72cd7"] },
  "v0.1.44": { "task-layers": ["7de1bc339809"], "inbox-card": ["6b651c54f9a2"] },
  "v0.1.45": {
    "latest-pictures": ["abcdfb76e67a", "253e14e5250e"],
    "threads-choices": ["0a629ca5914f"],
    "agents-not-running": ["f32ed0428e57"],
    "person-card": ["e94ef5dea007"],
    "send-dm-to": ["fc064c53f43f"],
  },
  "v0.1.46": {
    "mention-tint": ["687cf56ffd76"],
    "agents-panel-layout": ["086a9187bf33"],
    "library-labels": ["0bcba232c754"],
    "short-links": ["a354e48c41d6"],
  },
  "v0.1.48": {
    "sketch-send": ["1c9fbb770612"],
    "agent-queue": ["a446235c606e"],
    "reply-model": ["35b6af7be7f6"],
    "selection-help": ["496197c0d794"],
  },
  "v0.1.49": {
    "send-key": ["3102d306e9dd"],
    "ticket-list": [],
    "inbox-recheck": ["778c2b326ce7"],
  },
  "v0.1.50": {
    "task-chat": ["eeed0b7ab44e"],
    "picture-take-back": ["319afa0cbf0a"],
    "thread-new-replies": ["71e9c1ca7de0"],
    "groups": ["4dc75dcb52b9"],
    "new-chat": ["736d333b6169"],
    "get-support": ["96aabb81e233"],
  },
  "v0.1.52": {
    "preview-admins": ["2ca8308ffd70"],
    "board-add": ["700da8ee7cea"],
    "codex-limits": ["c9846602c580"],
  },
  "v0.1.53": {
    "answer-link": ["1be94cde0509"],
  },
  "v0.1.54": {
    "catch-up": ["f037c8368e64"],
    "other-mac-login": ["369df5408f9d"],
    "mention-viewers": ["f8cb67064504"],
  },
  "v0.1.55": {
    "thread-names": ["0b4387fa445b"],
    "one-key-shortcuts": ["69def847847e"],
    "first-examples": ["3209dd581975"],
  },
  "v0.1.56": {
    "share-social": ["5cefa30312f3", "40855b23fe10"],
    "search-filters": ["a4481a997695"],
    "pin-message": ["8843613755c5"],
    "follow-thread": ["0079c192ebab"],
    "calendar-offer": ["6aeb6de405ba"],
    "project-without-agents": ["10ac101afd36"],
    "checked-in": ["575b84bab852"],
    "library-follow-up": ["74a9076b0cc9"],
    "undo-card-move": ["ef31497c6a12"],
    "task-session": ["b2b9c1f792b8"],
    "support-inbox": ["ac7b97c0215f"],
    "ask-worked": ["a9c07fce7490"],
    "urgent-tasks": ["81adb0010eb9"],
    "sketch-group": ["b0eaa2d082b7"],
    "viewer-channels": ["94f20c9d0755"],
    "remove-channel": ["d9dcb9f3e5e5"],
    "worker-keys": ["d2bb6b914437"],
    "who-can-open": ["3fb1edbdda00"],
    "build-disk-space": ["9e7085dc3609"],
  },
  "v0.1.57": {
    "format-message": ["a23e107f68ba"],
    "task-mention": ["cdca25f50a69"],
    "admin-agent-started": ["8d4373c66736"],
    "own-agent-codex": ["aedbc3621d53"],
    "first-screen": ["9f9bd2536265"],
    "share-social": ["ed09eea0dc1d"],
    "usage-note": ["8666b00631ce"],
  },
  "v0.1.58": {
    "new-chat": ["75a7b2c5b43c"],
    "shipped-thread": ["8d0fb3f400d6"],
    "save-pictures": ["89bc243af2bf"],
    "drop-files": ["a4badcca8e29"],
    "remove-mac": ["6befcc2020bf"],
    "edit-report": ["ba2c8bf6a8f2"],
  },
  "v0.1.59": {
    "instant-replies": ["d0f1bea6d771"],
    "search-chats": ["160f2883b3f7"],
    "move-message": ["6379efcbd497"],
    "answer-live": ["09ea4cbcc165"],
    "joined-inbox": ["a5e04bbe679b"],
    "approve-inbox": ["cde7f0d9a8d6"],
    "merge-queue": ["6226207916a8"],
    "page-link-people": ["4c774c40e318"],
    "card-files-invited": ["c491ee9e0470"],
    "mac-gets-app": ["87bce234d890"],
  },
  "v0.1.60": {
    "own-agent-sign-in": ["340b23b1afe2"],
    "thread-link-follows": ["164f276d9e5c"],
    "agent-gives-up": ["f3934a01f09a"],
    "first-log-in": ["92e3fc4723c6"],
  },
};

const HOMES = new Map(Object.entries(CHANGES).flatMap(([tag, items]) =>
  Object.entries(items).flatMap(([id, shas]) => shas.map((sha) => [sha, { tag, id }]))));

/** The release item that tells of the change `sha` too, as `{ tag, id }`; undefined for most changes. */
export const releaseItemOf = (sha) => HOMES.get(sha.slice(0, 12));

/** The changes listed for a release's pictured item; undefined when nobody has listed the item yet. */
export const changesOf = (tag, id) => CHANGES[tag]?.[id];
