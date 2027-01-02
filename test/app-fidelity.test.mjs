import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const read = (file) => readFile(new URL(`../public/${file}`, import.meta.url), 'utf8');

test('demos use the app SVG marks instead of initials and a star', async () => {
  const hero = await read('hero-demo.js');
  const features = await read('features.html');
  const home = await read('index.html');
  for (const [name, text] of [['hero', hero], ['features', features], ['home', home]]) {
    assert.doesNotMatch(text, /<(?:span)[^>]*class="(?:mono|agent-mono|trace-mono)"[^>]*>(?:Cl|Cx)<\/span>/, name);
  }
  assert.doesNotMatch(hero, /M12 2 9\.5 8\.5 3 9\.3/, 'the old star is absent');
  for (const name of ['claudecode', 'codex', 'memory']) {
    const svg = await read(`app-icons/${name}.svg`);
    assert.ok(svg.includes('<path'), name);
    assert.ok(hero.includes(svg.match(/<path[^>]*d="([^"]+)"/)[1]), `hero uses ${name}'s exact path`);
  }
});

test('hero Memory uses the current project map and unified history structure', async () => {
  const hero = await read('hero-demo.js');
  for (const hook of ['mem-map', 'mem-project-plex', 'mem-history', 'mem-timeline', 'mem-redaction']) {
    assert.ok(hero.includes(`class="${hook}"`), hook);
  }
  assert.ok(hero.includes('class="sub-bar mem-head"') && hero.includes('class="modes mem-view-switch"'), 'mem-head is a sub-bar, and Memory has its view switch');
});

test('demo app bars use the current app class', async () => {
  const css = await read('app-ui.css');
  assert.ok(css.includes('.yk .app-bar {'));
  for (const file of ['hero-demo.js', 'features.html']) {
    const page = await read(file);
    assert.ok(page.includes('class="app-bar"'), file);
    // A usage meter's track is also class="bar" in the app; only the old app bar is refused.
    assert.doesNotMatch(page, /class="bar"(?! role="meter")/, file);
  }
});

test('task ID marks are rounded squares in generated chat and Board pills', async () => {
  const css = await read('app-ui.css');
  for (const selector of ['.yk .bead-pill .dot', '.yk .board-view .chip::before']) {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rule = css.match(new RegExp(escaped + ' \\{([^}]+)\\}'));
    assert.ok(rule, selector);
    assert.match(rule[1], /width: 7px; height: 7px; border-radius: 2px;/);
  }
});
