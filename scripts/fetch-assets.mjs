// Downloads boss renders and ability icons from the Blizzard Game Data API and
// writes src/data/wow-assets.json, which the site reads at build time.
//
// Usage (needs a free client at https://develop.battle.net/access/clients):
//   BLIZZARD_CLIENT_ID=... BLIZZARD_CLIENT_SECRET=... npm run assets -- [--region us] [--force]
//
// Name matching is exact (case-insensitive). Anything not found is listed at
// the end; fix it via scripts/asset-overrides.json:
//   { "encounters": { "mt-hyjal/kathris": 1234 }, "spells": { "soul rip": 5678 } }

import { readdir, readFile, writeFile, mkdir, access } from 'node:fs/promises';
import { join } from 'node:path';

const args = process.argv.slice(2);
const force = args.includes('--force');
const region = args.includes('--region') ? args[args.indexOf('--region') + 1] : 'us';
const { BLIZZARD_CLIENT_ID: id, BLIZZARD_CLIENT_SECRET: secret } = process.env;
if (!id || !secret) {
  console.error('Set BLIZZARD_CLIENT_ID and BLIZZARD_CLIENT_SECRET (https://develop.battle.net/access/clients).');
  process.exit(1);
}

const api = `https://${region}.api.blizzard.com`;
const namespace = `static-${region}`;
const bossesDir = 'src/content/bosses';
const outFile = 'src/data/wow-assets.json';
const overrides = { encounters: {}, spells: {}, ...(await readJson('scripts/asset-overrides.json', {})) };

async function readJson(path, fallback) {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch {
    return fallback;
  }
}
const exists = (p) => access(p).then(() => true, () => false);

const tokenRes = await fetch('https://oauth.battle.net/token', {
  method: 'POST',
  headers: {
    Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}`,
    'Content-Type': 'application/x-www-form-urlencoded',
  },
  body: 'grant_type=client_credentials',
});
if (!tokenRes.ok) throw new Error(`Token request failed: ${tokenRes.status}`);
const { access_token: token } = await tokenRes.json();

async function get(path, params = {}) {
  const url = new URL(path.startsWith('http') ? path : api + path);
  url.searchParams.set('namespace', namespace);
  url.searchParams.set('locale', 'en_US');
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
}

const norm = (s) => s.trim().toLowerCase();

async function searchExact(kind, name) {
  const data = await get(`/data/wow/search/${kind}`, { 'name.en_US': name, orderby: 'id', _pageSize: 100 });
  const hits = (data?.results ?? []).filter((r) => norm(r.data.name?.en_US ?? '') === norm(name));
  return hits[0]?.data.id;
}

// Journal sections nest arbitrarily; collect every spell they reference.
function collectSpells(sections = [], out = new Map()) {
  for (const s of sections) {
    if (s.spell) out.set(norm(s.spell.name), s.spell.id);
    collectSpells(s.sections, out);
  }
  return out;
}

async function download(url, dest) {
  if (!force && (await exists(dest))) return;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  await mkdir(join(dest, '..'), { recursive: true });
  await writeFile(dest, Buffer.from(await res.arrayBuffer()));
}

const spellIconCache = new Map();
async function spellIcon(spellId) {
  if (spellIconCache.has(spellId)) return spellIconCache.get(spellId);
  const media = await get(`/data/wow/media/spell/${spellId}`);
  const url = media?.assets?.find((a) => a.key === 'icon')?.value;
  let result = null;
  if (url) {
    const file = url.split('/').pop();
    await download(url, join('public/icons/spells', file));
    result = `/icons/spells/${file}`;
  }
  spellIconCache.set(spellId, result);
  return result;
}

function parseBoss(md) {
  const front = md.split(/^---$/m)[1] ?? '';
  const name = front.match(/^name:\s*(.+)$/m)?.[1].trim().replace(/^["']|["']$/g, '');
  const names = [...front.matchAll(/names:\s*\[(.*?)\]/g)].flatMap((m) =>
    m[1].split(',').map((n) => n.trim().replace(/^["']|["']$/g, '')).filter(Boolean),
  );
  return { name, abilities: names };
}

const assets = { bosses: {}, abilities: {} };
const missing = [];

for (const dungeon of await readdir(bossesDir)) {
  for (const file of (await readdir(join(bossesDir, dungeon))).filter((f) => f.endsWith('.md'))) {
    const slug = file.replace(/\.md$/, '');
    const key = `${dungeon}/${slug}`;
    const boss = parseBoss(await readFile(join(bossesDir, dungeon, file), 'utf8'));
    console.log(`\n${key} (${boss.name})`);

    const encounterId = overrides.encounters[key] ?? (await searchExact('journal-encounter', boss.name));
    const encounter = encounterId ? await get(`/data/wow/journal-encounter/${encounterId}`) : null;
    if (!encounter) missing.push(`encounter: ${key} (${boss.name})`);

    const journalSpells = collectSpells(encounter?.sections);

    const displayId = encounter?.creatures?.[0]?.creature_display?.id;
    if (displayId) {
      const media = await get(`/data/wow/media/creature-display/${displayId}`);
      const url = media?.assets?.find((a) => a.key === 'zoom')?.value ?? media?.assets?.[0]?.value;
      if (url) {
        const rel = `/bosses/${dungeon}/${slug}.${url.split('.').pop()}`;
        await download(url, join('public', rel));
        assets.bosses[key] = rel;
        console.log(`  boss image -> ${rel}`);
      }
    }
    if (!assets.bosses[key]) missing.push(`boss image: ${key}`);

    assets.abilities[key] = {};
    for (const ability of boss.abilities) {
      const n = norm(ability);
      const spellId = overrides.spells[n] ?? journalSpells.get(n) ?? (await searchExact('spell', ability));
      const icon = spellId ? await spellIcon(spellId) : null;
      if (icon) {
        assets.abilities[key][n] = icon;
        console.log(`  ${ability} -> ${icon}`);
      } else {
        missing.push(`ability: ${key} / ${ability}`);
      }
    }
  }
}

await mkdir('src/data', { recursive: true });
await writeFile(outFile, JSON.stringify(assets, null, 2) + '\n');
console.log(`\nWrote ${outFile}`);
if (missing.length) {
  console.log(`\nNot found (add ids to scripts/asset-overrides.json):\n  ${missing.join('\n  ')}`);
}
