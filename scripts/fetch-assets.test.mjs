import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./fetch-assets.mjs', import.meta.url));
const mock = `
let attempts = 0;
globalThis.fetch = async (input) => {
  const url = new URL(input);
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
  if (url.hostname === 'oauth.battle.net') return json({ access_token: 'mock' });
  if (url.hostname === 'nether.wowhead.com') {
    return process.env.SCENARIO === 'wowheadFallback'
      ? json({ icon: 'spell_frost_iceclaw' })
      : json({}, 404);
  }
  if (url.hostname === 'wow.zamimg.com') {
    const icon = url.pathname.startsWith('/images/wow/icons/large/') && url.pathname.endsWith('.jpg');
    const model = url.pathname.startsWith('/modelviewer/classicplus/webthumbs/npc/') && url.pathname.endsWith('.webp');
    if (!icon && !model) {
      throw new Error('Unexpected CDN URL: ' + url);
    }
    return new Response('image');
  }
  if (url.hostname !== 'example.test' && url.searchParams.get('namespace') !== 'static-forever-us') {
    throw new Error('Wrong namespace: ' + url.searchParams.get('namespace'));
  }
  if (url.pathname.endsWith('/journal-encounter')) {
    if (process.env.SCENARIO === 'override' && url.searchParams.get('name.en_US') === 'Full Boss Name') {
      return json({ results: [{ data: { id: 123, name: { en_US: 'Full Boss Name' } } }] });
    }
    return process.env.SCENARIO === 'encounter' ? json({}, 500) : json({ results: [] });
  }
  if (url.pathname === '/data/wow/journal-encounter/123') return json({ creatures: [{ creature_display: { id: 456 } }] });
  if (url.pathname === '/data/wow/creature/259867') return json({ creature_displays: [{ id: 456 }] });
  if (url.pathname === '/data/wow/media/creature-display/456') {
    return json({ assets: [{ key: 'zoom', value: 'https://example.test/portrait.jpg' }] });
  }
  if (url.pathname.endsWith('/spell')) {
    const name = url.searchParams.get('name.en_US');
    if (name === 'Broken') {
      attempts++;
      if (process.env.SCENARIO === 'unauthorized') return json({}, 401);
      if (process.env.SCENARIO === 'persistent') return json({}, 500);
      if (process.env.SCENARIO === 'retry' && attempts === 1) throw new TypeError('network failure');
      if (process.env.SCENARIO === 'retry' && attempts === 2) return json({}, 429);
      if (process.env.SCENARIO === 'encounter') return json({ results: [] });
    }
    return json({ results: [{ data: { id: name === 'Broken' ? 1 : 2, name: { en_US: name } } }] });
  }
  if (url.pathname.includes('/media/spell/')) {
    if ((process.env.SCENARIO === 'missing' || process.env.SCENARIO === 'wowheadFallback') && url.pathname.endsWith('/1')) return json({}, 404);
    if (process.env.SCENARIO === 'media' && url.pathname.endsWith('/1')) return json({}, 500);
    return json({ assets: [{ key: 'icon', value: 'https://example.test/' + url.pathname.split('/').pop() + '.jpg' }] });
  }
  if (url.hostname === 'example.test') return new Response('image');
  throw new Error('Unexpected request: ' + url);
};
`;

async function run(scenario) {
  const dir = await mkdtemp(join(tmpdir(), 'wow-assets-test-'));
  try {
    await mkdir(join(dir, 'src/content/bosses/test'), { recursive: true });
    await mkdir(join(dir, 'src/data'), { recursive: true });
    await writeFile(join(dir, 'src/content/bosses/test/boss.md'), '---\nname: Boss\nnames: [Broken, Alias]\nnames: [Working]\n---\n');
    if (scenario === 'override' || scenario === 'creature' || scenario === 'iconFile' || scenario === 'model') {
      await mkdir(join(dir, 'scripts'));
      await writeFile(join(dir, 'scripts/asset-overrides.json'), JSON.stringify({
        encounterNames: { 'test/boss': ['Full Boss Name'] },
        creatures: scenario === 'creature' ? { 'test/boss': 259867 } : {},
        bossSpells: { 'test/boss': { broken: 1302623 } },
        modelDisplays: scenario === 'model' ? { 'test/boss': 136071 } : {},
        iconFiles: scenario === 'iconFile'
          ? { 'test/boss': { broken: 'spell_frost_iceclaw.jpg', alias: 'spell_frost_iceclaw.jpg' } }
          : {},
        spells: { broken: 42 },
      }));
    }
    const old = {
      bosses: scenario === 'model' ? {} : { 'test/boss': '/bosses/old.jpg' },
      abilities: { 'test/boss': { broken: '/icons/old.jpg' } },
    };
    await writeFile(join(dir, 'src/data/wow-assets.json'), JSON.stringify(old));
    const result = spawnSync(process.execPath, ['--import', `data:text/javascript,${encodeURIComponent(mock)}`, script], {
      cwd: dir,
      env: { ...process.env, BLIZZARD_CLIENT_ID: 'mock', BLIZZARD_CLIENT_SECRET: 'mock', SCENARIO: scenario },
      encoding: 'utf8',
    });
    return { ...result, assets: JSON.parse(await readFile(join(dir, 'src/data/wow-assets.json'), 'utf8')), old };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('retries transient API errors and fetches subsequent abilities', async () => {
  const result = await run('retry');
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.assets.abilities['test/boss'], {
    broken: '/icons/spells/1.jpg',
    alias: '/icons/spells/1.jpg',
    working: '/icons/spells/2.jpg',
  });
});

test('preserves failed assets and writes other results after retries are exhausted', async () => {
  const result = await run('persistent');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /failed after retries/);
  assert.deepEqual(result.assets.abilities['test/boss'], {
    broken: '/icons/old.jpg',
    alias: '/icons/old.jpg',
    working: '/icons/spells/2.jpg',
  });
});

test('fails immediately on permanent API errors without overwriting the manifest', async () => {
  const result = await run('unauthorized');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /401/);
  assert.deepEqual(result.assets, result.old);
});

test('preserves old entries when the encounter lookup fails', async () => {
  const result = await run('encounter');
  assert.equal(result.status, 1);
  assert.equal(result.assets.bosses['test/boss'], '/bosses/old.jpg');
  assert.deepEqual(result.assets.abilities['test/boss'], {
    broken: '/icons/old.jpg',
    alias: '/icons/old.jpg',
    working: '/icons/spells/2.jpg',
  });
  assert.doesNotMatch(result.stdout, /ability: test\/boss \/ Broken/);
});

test('preserves an icon when its media lookup fails', async () => {
  const result = await run('media');
  assert.equal(result.status, 1);
  assert.deepEqual(result.assets.abilities['test/boss'], {
    broken: '/icons/old.jpg',
    alias: '/icons/old.jpg',
    working: '/icons/spells/2.jpg',
  });
});

test('uses full encounter names and boss-specific spell IDs before global names', async () => {
  const result = await run('override');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.assets.bosses['test/boss'], '/bosses/test/boss.jpg');
  assert.deepEqual(result.assets.abilities['test/boss'], {
    broken: '/icons/spells/1302623.jpg',
    alias: '/icons/spells/1302623.jpg',
    working: '/icons/spells/2.jpg',
  });
});

test('preserves previous assets when Forever media is unavailable', async () => {
  const result = await run('missing');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.assets.bosses['test/boss'], '/bosses/old.jpg');
  assert.deepEqual(result.assets.abilities['test/boss'], {
    broken: '/icons/old.jpg',
    alias: '/icons/old.jpg',
    working: '/icons/spells/2.jpg',
  });

  assert.match(result.stdout, /ability: test\/boss \/ Broken/);
  assert.doesNotMatch(result.stdout, /ability: test\/boss \/ Alias/);
});

test('uses the Forever creature display when the journal has no encounter', async () => {
  const result = await run('creature');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.assets.bosses['test/boss'], '/bosses/test/boss.jpg');
});

test('downloads mapped Blizzard icons from the icon CDN when the Forever API has no match', async () => {
  const result = await run('iconFile');
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.assets.abilities['test/boss'], {
    broken: '/icons/spells/spell_frost_iceclaw.jpg',
    alias: '/icons/spells/spell_frost_iceclaw.jpg',
    working: '/icons/spells/2.jpg',
  });
});

test('downloads boss model renders when Forever creature media is unavailable', async () => {
  const result = await run('model');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.assets.bosses['test/boss'], '/bosses/test/boss.webp');
  assert.doesNotMatch(result.stdout, /boss image: test\/boss/);
});

test('uses Wowhead Forever spell tooltips when Blizzard does not provide spell media', async () => {
  const result = await run('wowheadFallback');
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.assets.abilities['test/boss'], {
    broken: '/icons/spells/spell_frost_iceclaw.jpg',
    alias: '/icons/spells/spell_frost_iceclaw.jpg',
    working: '/icons/spells/2.jpg',
  });
});

test('maps portraits and spell icon sources for bosses merged from main', async () => {
  const overrides = JSON.parse(await readFile(new URL('./asset-overrides.json', import.meta.url), 'utf8'));
  const bosses = ['anara', 'council-of-thorns', 'elder-minderel', 'tracker-stillwind'];
  for (const slug of bosses) {
    const key = `mt-hyjal/${slug}`;
    assert.ok(overrides.modelDisplays[key], `missing model display for ${key}`);
    const markdown = await readFile(new URL(`../src/content/bosses/${key}.md`, import.meta.url), 'utf8');
    const groups = [...markdown.matchAll(/names:\s*\[([^\]]+)\]/g)];
    for (const [, list] of groups) {
      const names = list.split(',').map(name => name.trim().replace(/^['"]|['"]$/g, ''));
      if (names.some(name => ['Sentinels', 'Sentinel', 'Druid of the Talon', 'Druid of the Claw', 'Huntress', 'Huntresses'].includes(name))) continue;
      assert.ok(
        names.some(name =>
          overrides.iconFiles?.[key]?.[name.toLowerCase()] ||
          overrides.bossSpells?.[key]?.[name.toLowerCase()],
        ),
        `missing icon source for ${key}: ${names.join(', ')}`,
      );
    }
  }
});
