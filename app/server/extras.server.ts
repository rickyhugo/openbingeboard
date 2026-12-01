import { and, asc, count, eq, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { getDb } from "~/db/client.server";
import { genre, offer, provider, rating, title } from "~/db/schema";
import type { OfferRow, TitleRow } from "~/server/queries.server";

export interface GenreRow {
  id: number;
  name: string;
}

export interface ImdbStats {
  total: number;
  percentile: number;
  histogram: readonly { bucket: number; count: number }[];
}

const imdb = alias(rating, "imdb");
const rt = alias(rating, "rt");

const titleFields = {
  id: title.id,
  kind: title.kind,
  name: title.name,
  year: title.year,
  posterPath: title.posterPath,
  popularity: title.popularity,
  tmdbVote: title.tmdbVote,
  imdbScore: imdb.score,
  rtScore: rt.score,
  releaseDate: title.releaseDate,
  comingSoon: sql<number>`coalesce(${title.releaseDate} > date('now') and ${title.releaseType} = 4, 0)`,
};

const offerFields = {
  titleId: offer.titleId,
  providerId: offer.providerId,
  providerName: provider.name,
  monetization: offer.monetization,
  link: offer.link,
};

const offerOrder = sql`case ${offer.monetization}
  when 'flatrate' then 0 when 'free' then 1 when 'ads' then 2
  when 'rent' then 3 else 4 end, ${provider.displayPriority}`;

export const listGenres = (): Promise<GenreRow[]> =>
  getDb()
    .select({ id: genre.id, name: genre.name })
    .from(genre)
    .orderBy(asc(genre.name));

export const getTitlesByIds = async (
  ids: readonly string[],
): Promise<TitleRow[]> => {
  if (ids.length === 0) return [];

  return getDb()
    .select(titleFields)
    .from(title)
    .leftJoin(imdb, and(eq(imdb.titleId, title.id), eq(imdb.source, "imdb")))
    .leftJoin(rt, and(eq(rt.titleId, title.id), eq(rt.source, "rt")))
    .where(inArray(title.id, [...ids]))
    .orderBy(sql`${title.name} collate nocase`);
};

export const listOffers = async (
  region: string,
  ids: readonly string[],
): Promise<OfferRow[]> => {
  if (ids.length === 0) return [];

  return getDb()
    .select(offerFields)
    .from(offer)
    .innerJoin(provider, eq(provider.id, offer.providerId))
    .where(and(eq(offer.region, region), inArray(offer.titleId, [...ids])))
    .orderBy(offerOrder);
};

export const getTitlesWithOffers = async (
  region: string,
  ids: readonly string[],
): Promise<{ titles: TitleRow[]; offers: Record<string, OfferRow[]> }> => {
  const titles = await getTitlesByIds(ids);
  if (titles.length === 0) return { titles, offers: {} };

  const rows = await listOffers(region, ids);
  const offers: Record<string, OfferRow[]> = {};
  for (const row of rows) (offers[row.titleId] ??= []).push(row);

  return { titles, offers };
};

export const getImdbStats = async (score: number): Promise<ImdbStats> => {
  const db = getDb();
  const bucket = sql<number>`cast(${rating.score} as integer)`;

  const histogram = await db
    .select({ bucket: bucket.as("bucket"), count: count() })
    .from(rating)
    .where(eq(rating.source, "imdb"))
    .groupBy(bucket)
    .orderBy(bucket);

  const totals = await db
    .select({ total: count() })
    .from(rating)
    .where(eq(rating.source, "imdb"));

  const below = await db
    .select({ below: count() })
    .from(rating)
    .where(and(eq(rating.source, "imdb"), sql`${rating.score} < ${score}`));

  const total = Number(totals[0]?.total ?? 0);
  const lower = Number(below[0]?.below ?? 0);

  return {
    total,
    percentile: total > 0 ? Math.round((lower / total) * 100) : 0,
    histogram,
  } satisfies ImdbStats;
};
