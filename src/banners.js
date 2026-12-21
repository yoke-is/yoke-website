// Graphite scenes for each changelog section, with their intrinsic image dimensions.
// Drawing provenance and generation prompts live in public/changelog-art/.
const scene = (name, width = 1200, height = 675) => ({ src: `/changelog-art/${name}.webp`, width, height });

export const SCENES = {
  chat: scene("chat"),
  agents: scene("swarm"),
  setup: scene("settings"),
  updates: scene("settings"),
  board: scene("board-band", 1520, 520),
  voice: scene("voice"),
  help: scene("help"),
  accounts: scene("accounts"),
  teams: scene("teams"),
  design: scene("design"),
  performance: scene("performance"),
  security: scene("security-band", 1520, 520),
  more: scene("more"),
  fixes: scene("fixes-band", 1520, 520),
};
