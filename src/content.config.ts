import { defineCollection, reference } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const roles = ['all', 'tank', 'healer', 'dps', 'ranged', 'raidlead', 'gtfo'] as const;

const dungeons = defineCollection({
  loader: glob({ pattern: '*.json', base: './src/content/dungeons' }),
  schema: ({ image }) =>
    z.object({
      name: z.string(),
      description: z.string().optional(),
      image: image().optional(),
    }),
});

// One markdown file per boss: src/content/bosses/<dungeon-id>/<boss-slug>.md
const bosses = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/bosses' }),
  schema: ({ image }) =>
    z.object({
      name: z.string(),
      dungeon: reference('dungeons'),
      order: z.number(),
      image: image().optional(),
      imageAlt: z.string().optional(),
      extraImages: z.array(z.object({ image: image(), alt: z.string() })).default([]),
      // Quick-glance cards shown above the full write-up
      summary: z.array(z.object({ role: z.enum(roles), text: z.string() })),
      abilities: z.array(z.object({ names: z.array(z.string().min(1)).min(1), description: z.string() })).default([]),
      videos: z.array(z.object({ label: z.string(), url: z.string().url(), note: z.string().optional() })).default([]),
    }),
});

export const collections = { dungeons, bosses };
