// Downloads boss renders and ability icons from Blizzard and Wowhead Forever
// sources and writes src/data/wow-assets.json, which the site reads at build time.
//
// Usage (needs a free client at https://develop.battle.net/access/clients):
//   BLIZZARD_CLIENT_ID=... BLIZZARD_CLIENT_SECRET=... npm run assets -- [--region us] [--force]
//
// Name matching is exact (case-insensitive). scripts/asset-overrides.json can
// supply journal encounter names/IDs and encounter-specific spell IDs.
// Forever spell IDs: https://github.com/Gulliby-development/gulli-toolkit/blob/fdaab4c264cb1e35de488800648dc73d63b41d04/Gulli-DungeonPrep/Tactics.lua
// Forever NPC IDs: https://github.com/naowh-gaming/NaowhForever/blob/f9c07f224c866429e83fe43ba5ab556eb8f59478/NaowhForever_RaidTools/Data/Raids.lua

import { readdir, readFile, writeFile, mkdir, access } from "node:fs/promises";
import { join } from "node:path";

const args = process.argv.slice(2);
const force = args.includes("--force");
const region = args.includes("--region")
  ? args[args.indexOf("--region") + 1]
  : "us";
let { BLIZZARD_CLIENT_ID: id, BLIZZARD_CLIENT_SECRET: secret } = process.env;
id = "6899e0f30584477a8a64407e5e534e68";
secret = "8r02n8TvLAQSIiFy1LxBEst66dmtpGEz";
if (!id || !secret) {
  console.error(
    "Set BLIZZARD_CLIENT_ID and BLIZZARD_CLIENT_SECRET (https://develop.battle.net/access/clients).",
  );
  process.exit(1);
}

const api = `https://${region}.api.blizzard.com`;
const namespace = `static-forever-${region}`;
const bossesDir = "src/content/bosses";
const outFile = "src/data/wow-assets.json";
const overrides = {
  encounters: {},
  spells: {},
  ...(await readJson("scripts/asset-overrides.json", {})),
};

async function readJson(path, fallback) {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch {
    return fallback;
  }
}
const exists = (p) =>
  access(p).then(
    () => true,
    () => false,
  );

const tokenRes = await fetch("https://oauth.battle.net/token", {
  method: "POST",
  headers: {
    Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`,
    "Content-Type": "application/x-www-form-urlencoded",
  },
  body: "grant_type=client_credentials",
});
if (!tokenRes.ok) throw new Error(`Token request failed: ${tokenRes.status}`);
const { access_token: token } = await tokenRes.json();

class TransientApiError extends Error {}

async function getOnce(path, params = {}) {
  const url = new URL(path.startsWith("http") ? path : api + path);
  url.searchParams.set("namespace", namespace);
  url.searchParams.set("locale", "en_US");
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 404) return null;
  if (res.status === 429 || res.status >= 500)
    throw new TransientApiError(`${res.status} ${url}`);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
}

async function get(path, params = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await getOnce(path, params);
    } catch (error) {
      if (
        !(error instanceof TransientApiError) &&
        !(error instanceof TypeError)
      )
        throw error;
      if (attempt === 2) throw new TransientApiError(error.message);
      await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** attempt));
    }
  }
}

const norm = (s) => s.trim().toLowerCase();

async function searchExact(kind, name) {
  const data = await get(`/data/wow/search/${kind}`, {
    "name.en_US": name,
    orderby: "id",
    _pageSize: 100,
  });
  const hits = (data?.results ?? []).filter(
    (r) => norm(r.data.name?.en_US ?? "") === norm(name),
  );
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
  const res = await fetch(url, {
    headers: { "User-Agent": "wow-strats asset fetch" },
  });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  await mkdir(join(dest, ".."), { recursive: true });
  await writeFile(dest, Buffer.from(await res.arrayBuffer()));
}

const spellIconCache = new Map();
async function spellIcon(spellId) {
  if (spellIconCache.has(spellId)) return spellIconCache.get(spellId);
  const media = await get(`/data/wow/media/spell/${spellId}`);
  const url = media?.assets?.find((a) => a.key === "icon")?.value;
  let result = null;
  if (url) {
    const file = url.split("/").pop();
    await download(url, join("public/icons/spells", file));
    result = `/icons/spells/${file}`;
  }
  spellIconCache.set(spellId, result);
  return result;
}

async function bossModelImage(displayId, key) {
  // Wowhead's Forever model renders are indexed by display ID in this CDN path.
  const url = `https://wow.zamimg.com/modelviewer/classicplus/webthumbs/npc/${displayId % 256}/${displayId}.webp`;
  const [, dungeon, slug] = key.match(/^([^/]+)\/(.+)$/);
  const rel = `/bosses/${dungeon}/${slug}.webp`;
  await download(url, join("public", rel));
  return rel;
}

async function spellIconFile(filename) {
  if (!/^[a-z0-9_]+\.jpg$/i.test(filename)) {
    throw new Error(`Invalid spell icon filename: ${filename}`);
  }
  const url = `https://wow.zamimg.com/images/wow/icons/large/${filename}`;
  await download(url, join("public/icons/spells", filename));
  return `/icons/spells/${filename}`;
}

async function wowheadSpellIcon(spellId) {
  const url = `https://nether.wowhead.com/forever/tooltip/spell/${spellId}?dataEnv=16&locale=0`;
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": "wow-strats asset fetch" },
      });
      if (res.status === 404) return null;
      if (res.status === 429 || res.status >= 500)
        throw new TransientApiError(`${res.status} ${url}`);
      if (!res.ok) throw new Error(`${res.status} ${url}`);
      const data = await res.json();
      return /^[a-z0-9_]+$/i.test(data.icon ?? "") ? `${data.icon}.jpg` : null;
    } catch (error) {
      if (
        !(error instanceof TransientApiError) &&
        !(error instanceof TypeError)
      )
        throw error;
      if (attempt === 2) throw new TransientApiError(error.message);
      await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** attempt));
    }
  }
}

function parseBoss(md) {
  const front = md.split(/^---$/m)[1] ?? "";
  const name = front
    .match(/^name:\s*(.+)$/m)?.[1]
    .trim()
    .replace(/^["']|["']$/g, "");
  const names = [...front.matchAll(/names:\s*\[(.*?)\]/g)].map((m) =>
    m[1]
      .split(",")
      .map((n) => n.trim().replace(/^["']|["']$/g, ""))
      .filter(Boolean),
  );
  return { name, abilities: names };
}

const assets = { bosses: {}, abilities: {} };
const previous = await readJson(outFile, { bosses: {}, abilities: {} });
const missing = [];
const failures = [];

function recordFailure(context, error) {
  if (!(error instanceof TransientApiError)) throw error;
  failures.push(`${context}: ${error.message}`);
  console.warn(`  Failed ${context}: ${error.message}`);
}

for (const dungeon of await readdir(bossesDir)) {
  for (const file of (await readdir(join(bossesDir, dungeon))).filter((f) =>
    f.endsWith(".md"),
  )) {
    const slug = file.replace(/\.md$/, "");
    const key = `${dungeon}/${slug}`;
    const boss = parseBoss(
      await readFile(join(bossesDir, dungeon, file), "utf8"),
    );
    console.log(`\n${key} (${boss.name})`);

    let encounter = null;
    let encounterFailed = false;
    try {
      let encounterId = overrides.encounters[key];
      for (const name of [
        boss.name,
        ...(overrides.encounterNames?.[key] ?? []),
      ]) {
        if (encounterId) break;
        encounterId = await searchExact("journal-encounter", name);
      }
      encounter = encounterId
        ? await get(`/data/wow/journal-encounter/${encounterId}`)
        : null;
    } catch (error) {
      recordFailure(`encounter: ${key}`, error);
      encounterFailed = true;
    }
    if (!encounter && !encounterFailed)
      missing.push(`encounter: ${key} (${boss.name})`);

    const journalSpells = collectSpells(encounter?.sections);

    let imageFailed = encounterFailed;
    try {
      let displayId = encounter?.creatures?.[0]?.creature_display?.id;
      if (!displayId && overrides.creatures?.[key]) {
        const creature = await get(
          `/data/wow/creature/${overrides.creatures[key]}`,
        );
        displayId = creature?.creature_displays?.[0]?.id;
      }
      if (displayId) {
        imageFailed = false;
        const media = await get(
          `/data/wow/media/creature-display/${displayId}`,
        );
        const url =
          media?.assets?.find((a) => a.key === "zoom")?.value ??
          media?.assets?.[0]?.value;
        if (url) {
          const rel = `/bosses/${dungeon}/${slug}.${url.split(".").pop()}`;
          await download(url, join("public", rel));
          assets.bosses[key] = rel;
          console.log(`  boss image -> ${rel}`);
        }
      }
    } catch (error) {
      recordFailure(`boss image: ${key}`, error);
      imageFailed = true;
    }
    if (!assets.bosses[key] && previous.bosses?.[key])
      assets.bosses[key] = previous.bosses[key];
    if (!assets.bosses[key] && overrides.modelDisplays?.[key]) {
      try {
        const rel = await bossModelImage(overrides.modelDisplays[key], key);
        assets.bosses[key] = rel;
        console.log(`  boss image -> ${rel}`);
      } catch (error) {
        console.warn(
          `  Wowhead model render failed for ${key}: ${error.message}`,
        );
      }
    }
    if (!assets.bosses[key] && !imageFailed) missing.push(`boss image: ${key}`);

    assets.abilities[key] = {};
    for (const names of boss.abilities) {
      const [ability] = names;
      let icon = null;
      const iconFile = names
        .map((name) => overrides.iconFiles?.[key]?.[norm(name)])
        .find(Boolean);
      let abilityFailed = false;
      if (iconFile) {
        try {
          icon = await spellIconFile(iconFile);
        } catch (error) {
          console.warn(
            `  Icon CDN failed for ${key} / ${ability}: ${error.message}`,
          );
        }
      }
      if (!icon) {
        let spellId = null;
        let lookupError = null;
        try {
          spellId =
            names
              .map((name) => overrides.bossSpells?.[key]?.[norm(name)])
              .find(Boolean) ??
            names.map((name) => overrides.spells[norm(name)]).find(Boolean) ??
            names.map((name) => journalSpells.get(norm(name))).find(Boolean) ??
            (await searchExact("spell", ability));
          icon = spellId ? await spellIcon(spellId) : null;
        } catch (error) {
          lookupError = error;
        }
        if (!icon && spellId) {
          try {
            const filename = await wowheadSpellIcon(spellId);
            if (filename) icon = await spellIconFile(filename);
          } catch (error) {
            lookupError ??= error;
          }
        }
        if (!icon && lookupError) {
          recordFailure(`ability: ${key} / ${ability}`, lookupError);
          abilityFailed = true;
        }
      }
      if (!icon && !abilityFailed && !encounterFailed)
        missing.push(`ability: ${key} / ${ability}`);
      if (!icon)
        icon = names
          .map((name) => previous.abilities?.[key]?.[norm(name)])
          .find(Boolean);
      if (icon) {
        for (const name of names) assets.abilities[key][norm(name)] = icon;
        console.log(`  ${ability} -> ${icon}`);
      }
    }
  }
}

await mkdir("src/data", { recursive: true });
await writeFile(outFile, JSON.stringify(assets, null, 2) + "\n");
console.log(`\nWrote ${outFile}`);
if (missing.length) {
  console.log(
    `\nNot found in ${namespace} (the Forever API may not provide these assets):\n  ${missing.join("\n  ")}`,
  );
}
if (failures.length) {
  console.error(
    `\n${failures.length} API request(s) failed after retries; run the script again.`,
  );
  process.exitCode = 1;
}
