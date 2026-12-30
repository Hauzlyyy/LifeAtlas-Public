import { z } from './schema-zod.ts';

export const catalogFile = /^[a-f0-9]{24}(?:-thumb)?\.webp$/;
export const planningThemes = ['family', 'faith', 'career', 'finance', 'travel', 'learning', 'impact', 'wellbeing', 'nature', 'creative'] as const;
const copy = z.object({ id: z.string().min(1).max(350), en: z.string().min(1).max(350), zh: z.string().min(1).max(350) });
const source = z.url({ protocol: /^https$/ });
const entryKey = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,119}$/i);
const photoFields = {
  alt: copy,
  description: copy,
  source,
  license: z.string().min(1).max(80),
  license_url: source,
  credit: z.string().min(1).max(250),
};

const catalogFields = {
  theme: z.enum(planningThemes).optional(),
  suggested: z.array(entryKey).max(12).optional(),
  coordinates: z.object({
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    coordinate_label: z.string().min(1).max(250),
    coordinate_source: source,
  }).optional(),
};

export const destinationMediaSchema = z.record(entryKey, z.object({
  title: z.string().min(1).max(500),
  ...catalogFields,
  images: z.array(z.object({ file: z.string().regex(/^[a-f0-9]{24}\.webp$/), ...photoFields })).max(5),
}));

export const embeddedCatalogSchema = z.object({
  ...catalogFields,
  images: z.array(z.object({ id: z.uuid(), ...photoFields })).max(5),
});

export type DestinationMedia = z.infer<typeof destinationMediaSchema>;
export type DestinationImage = DestinationMedia[string]['images'][number];
