// The changelog's change types and areas. yoke-is/yoke's scripts/build-changelog.mjs offers the model the
// same slugs; the ingest endpoint drops any it doesn't know.

export const CHANGE_TYPES = [["feature", "Feature"], ["enhancement", "Enhancement"], ["bug_fix", "Bug Fix"]];
export const TYPE_LABEL = Object.fromEntries(CHANGE_TYPES);

// Each area's slug, its name on the page, and what that part of Yoke is, for someone who has never used it.
const AREAS = [
  ["chat", "Project chat", "Talking with your agents and teammates in a project"],
  ["voice", "Voice", "Speaking to Yoke, and hearing replies read aloud"],
  ["board", "Task board", "The Board, where a project's tasks are kept"],
  ["agents", "AI agents", "The AI agents that do the work, and what they are doing"],
  ["help", "Help and support", "Finding out how Yoke works, and reporting a problem"],
  ["accounts", "Accounts and usage", "Signing in, and how much of your AI plans you have used"],
  ["setup", "Setup and settings", "Setting up Yoke, your projects and your Macs"],
  ["updates", "App updates", "New versions of Yoke, and how they install"],
  ["teams", "Sharing with people", "Inviting people to a project and working in it together"],
  ["design", "Look and feel", "How Yoke looks and reads"],
  ["performance", "Speed", "How fast Yoke is, and how much of your Mac it uses"],
  ["security", "Privacy and security", "Keeping your account, projects and data safe"],
];
export const CATEGORIES = AREAS.map(([slug, label]) => [slug, label]);
export const CATEGORY_LABEL = Object.fromEntries(CATEGORIES);
export const CATEGORY_ABOUT = Object.fromEntries(AREAS.map(([slug, , about]) => [slug, about]));
