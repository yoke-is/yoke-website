// The changelog's change types and areas. yoke-is/yoke's scripts/build-changelog.mjs offers the model the
// same slugs; the ingest endpoint drops any it doesn't know.

export const CHANGE_TYPES = [["feature", "Feature"], ["enhancement", "Enhancement"], ["bug_fix", "Bug Fix"]];
export const TYPE_LABEL = Object.fromEntries(CHANGE_TYPES);

export const CATEGORIES = [
  ["chat", "Chat"], ["voice", "Voice"], ["board", "Board"], ["agents", "Agents"], ["help", "Help"],
  ["accounts", "Accounts"], ["setup", "Setup"], ["updates", "Updates"], ["teams", "Teams"],
  ["design", "Design"], ["performance", "Performance"], ["security", "Security"],
];
export const CATEGORY_LABEL = Object.fromEntries(CATEGORIES);
