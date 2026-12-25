import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { SITE_MENU, SITE_NAV } from '../src/site-nav.js';

const pub = new URL('../public/', import.meta.url);

test('every page with the site header carries the same phone menu, and so does the generated nav', () => {
  const missing = [];
  for (const dir of ['', 'docs/', 'blog/', 'handbook/', 'principles/']) {
    for (const f of readdirSync(new URL(dir, pub)).filter(f => f.endsWith('.html'))) {
      const html = readFileSync(new URL(dir + f, pub), 'utf8');
      const header = html.match(/<header class="site-header[\s\S]*?<\/header>/)?.[0];
      if (header && !header.includes(SITE_MENU)) missing.push(dir + f);
      if (header && !html.includes('<script src="/account-nav.js" defer></script>')) missing.push(`${dir + f}: account-nav.js`);
    }
  }
  assert.deepEqual(missing, []);
  assert.ok(SITE_NAV.includes(SITE_MENU));
  for (const href of ['/features', '/docs', '/blog', '/changelog', 'https://github.com/yoke-is', '/sign-in#log-in', '/sign-up', 'https://app.yoke.is/']) assert.ok(SITE_MENU.includes(`href="${href}"`), href);
});
