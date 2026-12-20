import { getCollection } from 'astro:content';

export async function getDungeonBosses(dungeonId: string) {
  const bosses = await getCollection('bosses', (b) => b.data.dungeon.id === dungeonId);
  return bosses.sort((a, b) => a.data.order - b.data.order);
}

// Boss URL slug = filename, without the dungeon folder
export const bossSlug = (id: string) => id.split('/').pop()!;
