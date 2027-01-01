import { z } from 'zod';

import type { RemoteApi } from './api';
import { htmlToText } from './mappers';

const text = z
  .union([z.string(), z.number()])
  .nullish()
  .transform((v) => htmlToText(String(v ?? '')));
const raw = z
  .union([z.string(), z.number()])
  .nullish()
  .transform((v) => String(v ?? ''));
const count = z.coerce.number().int().nonnegative().catch(0);

const newsSchema = z
  .object({
    id: z.coerce.number().int(),
    title: text,
    title_en: text,
    message: text,
    message_en: text,
    timestamp: raw,
    username: text,
    profilepicture: raw,
    like_count: count,
    dislike_count: count,
    seen_count: count,
    seen_times: z.unknown(),
    user_opinion: z.enum(['like', 'dislike']).nullable().catch(null),
  })
  .transform((n) => ({
    id: n.id,
    title: n.title,
    titleEn: n.title_en,
    message: n.message,
    messageEn: n.message_en,
    date: n.timestamp.slice(0, 10),
    author: n.username,
    authorPicture: n.profilepicture,
    likes: n.like_count,
    dislikes: n.dislike_count,
    views: n.seen_count,
    // The server sends null for items this user has never opened.
    unseen: n.seen_times === null,
    opinion: n.user_opinion,
  }));

export type NewsArticle = z.output<typeof newsSchema>;
export type Opinion = 'like' | 'dislike';

export const fetchNewsArticles = (api: RemoteApi): Promise<NewsArticle[]> =>
  api.get('news', newsSchema.array());

export const markNewsSeen = (api: RemoteApi, newsId: number) =>
  api.send('POST', 'news/seen', { newsId });

export const setNewsOpinion = (api: RemoteApi, newsId: number, opinion: Opinion) =>
  api.send('POST', 'news/opinion', { newsId, opinion });

export function profilePictureUrl(api: RemoteApi, file: string): string | undefined {
  return file ? api.imageUrl(`profile_pictures/${encodeURIComponent(file)}`) : undefined;
}

const scorer = z
  .object({ profilepicture: raw, profilepicture_visible: z.unknown() })
  .nullish()
  .catch(null);

const picture = (user: z.output<typeof scorer>) =>
  user && user.profilepicture_visible !== 0 ? user.profilepicture : '';

const statsSchema = z.object({
  numbers: z.object({ total_locations: count, total_pictures: count }),
  updates: z
    .array(z.object({ reportedby_mod: text, count_value: count, user: scorer }))
    .catch([]),
  pictures: z
    .array(z.object({ username_mod: text, count_value: count, user: scorer }))
    .catch([]),
});

export type Score = { name: string; count: number; picture: string };

export type Statistics = {
  locations: number;
  photos: number;
  topLocations: Score[];
  topPhotos: Score[];
};

export async function fetchStatistics(api: RemoteApi): Promise<Statistics> {
  const stats = await api.get('app_stats', statsSchema);
  return {
    locations: stats.numbers.total_locations,
    photos: stats.numbers.total_pictures,
    topLocations: stats.updates.map((row) => ({
      name: row.reportedby_mod,
      count: row.count_value,
      picture: picture(row.user),
    })),
    topPhotos: stats.pictures.map((row) => ({
      name: row.username_mod,
      count: row.count_value,
      picture: picture(row.user),
    })),
  };
}
