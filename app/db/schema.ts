import { desc, sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  unique,
} from "drizzle-orm/sqlite-core";

/**
 * Mirrors db/migrations/0001-0005 and the local D1 schema. D1 migrations stay
 * the DDL source of truth; drizzle-kit generate is only a drift check.
 *
 * title_fts and person_fts (FTS5) are not here: Drizzle cannot model virtual
 * tables, so they and their shadow tables stay raw SQL from db/migrations.
 */

export const title = sqliteTable(
  "title",
  {
    id: text("id").primaryKey(),
    tmdbId: integer("tmdb_id").notNull(),
    kind: text("kind", { enum: ["movie", "series"] }).notNull(),
    imdbId: text("imdb_id"),
    name: text("name").notNull(),
    originalName: text("original_name"),
    year: integer("year"),
    overview: text("overview"),
    posterPath: text("poster_path"),
    backdropPath: text("backdrop_path"),
    runtime: integer("runtime"),
    tmdbVote: real("tmdb_vote"),
    tmdbVotes: integer("tmdb_votes"),
    popularity: real("popularity").notNull().default(0),
    releaseDate: text("release_date"),
    releaseType: integer("release_type"),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    unique().on(table.kind, table.tmdbId),
    index("idx_title_kind_year").on(table.kind, table.year),
    index("idx_title_popularity").on(desc(table.popularity)),
    index("idx_title_release_date").on(table.releaseDate),
    check("title_kind_check", sql`${table.kind} in ('movie', 'series')`),
  ],
);

export const genre = sqliteTable("genre", {
  id: integer("id").primaryKey(),
  name: text("name").notNull().unique(),
});

export const titleGenre = sqliteTable(
  "title_genre",
  {
    titleId: text("title_id")
      .notNull()
      .references(() => title.id, { onDelete: "cascade" }),
    genreId: integer("genre_id")
      .notNull()
      .references(() => genre.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.titleId, table.genreId] })],
);

export const rating = sqliteTable(
  "rating",
  {
    titleId: text("title_id")
      .notNull()
      .references(() => title.id, { onDelete: "cascade" }),
    source: text("source", {
      enum: ["imdb", "rt", "metacritic", "tmdb"],
    }).notNull(),
    score: real("score").notNull(),
    scale: real("scale").notNull(),
    votes: integer("votes"),
    url: text("url"),
    fetchedAt: integer("fetched_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.titleId, table.source] }),
    index("idx_rating_source_score").on(table.source, desc(table.score)),
    check(
      "rating_source_check",
      sql`${table.source} in ('imdb', 'rt', 'metacritic', 'tmdb')`,
    ),
  ],
);

export const provider = sqliteTable("provider", {
  id: integer("id").primaryKey(),
  name: text("name").notNull(),
  logoPath: text("logo_path"),
  displayPriority: integer("display_priority").notNull().default(1000),
});

export const offer = sqliteTable(
  "offer",
  {
    titleId: text("title_id")
      .notNull()
      .references(() => title.id, { onDelete: "cascade" }),
    providerId: integer("provider_id")
      .notNull()
      .references(() => provider.id, { onDelete: "cascade" }),
    region: text("region").notNull(),
    monetization: text("monetization", {
      enum: ["flatrate", "rent", "buy", "ads", "free"],
    }).notNull(),
    link: text("link"),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    primaryKey({
      columns: [
        table.titleId,
        table.providerId,
        table.region,
        table.monetization,
      ],
    }),
    index("idx_offer_title").on(table.titleId),
    index("idx_offer_region_offer").on(
      table.region,
      table.monetization,
      table.providerId,
    ),
    index("offer_region_provider_idx").on(table.region, table.providerId),
    check(
      "offer_monetization_check",
      sql`${table.monetization} in ('flatrate', 'rent', 'buy', 'ads', 'free')`,
    ),
  ],
);

// Cast, director, and creator credits (db/migrations/0007 and 0008). Billing
// is the TMDB cast order, 0-based; non-cast credits have no order and use -1 so
// a person can be both an actor and a director under the same key.
export const titleCast = sqliteTable(
  "title_cast",
  {
    titleId: text("title_id")
      .notNull()
      .references(() => title.id, { onDelete: "cascade" }),
    personId: integer("person_id").notNull(),
    name: text("name").notNull(),
    character: text("character"),
    billing: integer("billing").notNull(),
    role: text("role", { enum: ["cast", "director", "creator"] })
      .notNull()
      .default("cast"),
  },
  (table) => [
    primaryKey({ columns: [table.titleId, table.personId, table.billing] }),
    index("idx_title_cast_billing").on(table.titleId, table.billing),
    index("idx_title_cast_person").on(table.personId),
  ],
);

export const ingestRun = sqliteTable(
  "ingest_run",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    region: text("region").notNull(),
    startedAt: integer("started_at").notNull(),
    finishedAt: integer("finished_at"),
    titlesSeen: integer("titles_seen").notNull().default(0),
    offersUpserted: integer("offers_upserted").notNull().default(0),
    status: text("status", { enum: ["running", "ok", "failed"] })
      .notNull()
      .default("running"),
    error: text("error"),
  },
  (table) => [
    check(
      "ingest_run_status_check",
      sql`${table.status} in ('running', 'ok', 'failed')`,
    ),
  ],
);

// better-auth tables (db/migrations/0002_auth.sql). Date columns store ISO
// strings, so they stay text: the Drizzle adapter converts Date to ISO text.

export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("emailVerified", { mode: "boolean" }).notNull(),
  image: text("image"),
  createdAt: text("createdAt").notNull(),
  updatedAt: text("updatedAt").notNull(),
});

export const session = sqliteTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: text("expiresAt").notNull(),
    token: text("token").notNull().unique(),
    createdAt: text("createdAt").notNull(),
    updatedAt: text("updatedAt").notNull(),
    ipAddress: text("ipAddress"),
    userAgent: text("userAgent"),
    userId: text("userId")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (table) => [index("session_userId_idx").on(table.userId)],
);

export const account = sqliteTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("accountId").notNull(),
    providerId: text("providerId").notNull(),
    userId: text("userId")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("accessToken"),
    refreshToken: text("refreshToken"),
    idToken: text("idToken"),
    accessTokenExpiresAt: text("accessTokenExpiresAt"),
    refreshTokenExpiresAt: text("refreshTokenExpiresAt"),
    scope: text("scope"),
    password: text("password"),
    createdAt: text("createdAt").notNull(),
    updatedAt: text("updatedAt").notNull(),
  },
  (table) => [index("account_userId_idx").on(table.userId)],
);

export const verification = sqliteTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: text("expiresAt").notNull(),
    createdAt: text("createdAt").notNull(),
    updatedAt: text("updatedAt").notNull(),
  },
  (table) => [index("verification_identifier_idx").on(table.identifier)],
);

export const userProfile = sqliteTable("user_profile", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  data: text("data").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const titleEmbedding = sqliteTable(
  "title_embedding",
  {
    titleId: text("title_id")
      .primaryKey()
      .references(() => title.id, { onDelete: "cascade" }),
    model: text("model").notNull(),
    dim: integer("dim").notNull(),
    vector: text("vector").notNull(),
    updatedAt: integer("updated_at").notNull(),
    contentHash: text("content_hash"),
  },
  (table) => [index("title_embedding_model_idx").on(table.model)],
);
