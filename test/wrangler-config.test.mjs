import assert from 'node:assert/strict';
import {readdir} from 'node:fs/promises';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';

test('wrangler.toml is the only Wrangler config, as the deploy refuses a second', async () => {
  const files = await readdir(fileURLToPath(new URL('../', import.meta.url)), {recursive: true});
  const configs = files.filter(f => /(^|[\\/])wrangler\.(toml|jsonc?)$/.test(f) && !/(^|[\\/])(node_modules|\.git)[\\/]/.test(f));
  assert.deepEqual(configs, ['wrangler.toml']);
});
