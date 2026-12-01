// Credit extraction and SQL shared by the nightly ingest and the one-off
// credits backfill. Both write title_cast and person_fts, so the row shape and
// the index refresh live here instead of in two scripts.

export type CreditRole = "cast" | "director" | "creator";

export interface TitleCredit {
  personId: number;
  name: string;
  character: string | null;
  billing: number;
  role: CreditRole;
}

export interface TmdbCastMember {
  id: number;
  name: string;
  character?: string | null;
  order?: number;
}

export interface TmdbCrewMember {
  id: number;
  name: string;
  job?: string;
}

export interface TmdbCreator {
  id: number;
  name: string;
}

export interface TmdbCreditDetail {
  credits?: { cast?: TmdbCastMember[]; crew?: TmdbCrewMember[] };
  created_by?: TmdbCreator[];
}

// TMDB credits can run to dozens of names; a detail page needs the top
// billing only. Long character strings (multiple roles, "Self - ...") are
// clipped so a card stays one line.
const CAST_LIMIT = 15;
const CAST_CHARACTER_MAX = 80;

// Directors and creators have no billing order. -1 keeps them clear of actor
// billing 0, so a person credited both ways keeps both rows under the
// (title_id, person_id, billing) key.
const NON_CAST_BILLING = -1;

const sqlString = (value: string | null | undefined) =>
  value === null || value === undefined
    ? "NULL"
    : "'" + value.replace(/'/g, "''") + "'";

const sqlNumber = (value: number) => String(value);

function castCharacter(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  return trimmed.length > CAST_CHARACTER_MAX
    ? trimmed.slice(0, CAST_CHARACTER_MAX - 1).trimEnd() + "…"
    : trimmed;
}

// Top 15 cast, plus a movie's directors or a series' creators. TMDB can credit
// one person twice, so actor rows keep billing and non-cast rows share -1.
export function toTitleCredits(
  kind: "movie" | "series",
  detail: TmdbCreditDetail,
): TitleCredit[] {
  const credits: TitleCredit[] = (detail.credits?.cast ?? [])
    .filter((member) => Number.isInteger(member.id) && member.name?.trim())
    .sort(
      (a, b) =>
        (a.order ?? Number.MAX_SAFE_INTEGER) -
        (b.order ?? Number.MAX_SAFE_INTEGER),
    )
    .slice(0, CAST_LIMIT)
    .map((member, billing) => ({
      personId: member.id,
      name: member.name.trim(),
      character: castCharacter(member.character),
      billing,
      role: "cast",
    }));

  const leading: (TmdbCrewMember | TmdbCreator)[] =
    kind === "movie"
      ? (detail.credits?.crew ?? []).filter(
          (member) => member.job === "Director",
        )
      : (detail.created_by ?? []);
  const seen = new Set<number>();
  for (const member of leading) {
    const name = member.name?.trim();
    if (!Number.isInteger(member.id) || !name || seen.has(member.id)) continue;
    seen.add(member.id);
    credits.push({
      personId: member.id,
      name,
      character: null,
      billing: NON_CAST_BILLING,
      role: kind === "movie" ? "director" : "creator",
    });
  }

  return credits;
}

// A full refresh for one title: clear every role, write the current credits,
// then refresh the people index. Running it twice leaves the same rows.
export function creditStatements(
  titleId: string,
  credits: readonly TitleCredit[],
): string[] {
  const id = sqlString(titleId);
  const statements = [`DELETE FROM title_cast WHERE title_id = ${id};`];

  for (const member of credits) {
    const values = [
      id,
      sqlNumber(member.personId),
      sqlString(member.name),
      sqlString(member.character),
      sqlNumber(member.billing),
      sqlString(member.role),
    ].join(", ");
    statements.push(
      `INSERT INTO title_cast (title_id, person_id, name, character, billing, role) VALUES (${values}) ON CONFLICT(title_id, person_id, billing) DO UPDATE SET name=excluded.name, character=excluded.character, role=excluded.role;`,
    );
  }

  // person_fts is a global person directory, one row per person id. Delete
  // this title's ids before inserting so a changed name replaces the old row
  // and a rerun never duplicates. Ids that left this title's credits keep
  // their row on purpose: the person may still be credited on another title.
  const people = new Map<number, string>();
  for (const member of credits) people.set(member.personId, member.name);

  if (people.size > 0) {
    statements.push(
      `DELETE FROM person_fts WHERE person_id IN (${[...people.keys()].join(", ")});`,
    );
    for (const [personId, name] of people) {
      statements.push(
        `INSERT INTO person_fts (person_id, name) VALUES (${sqlNumber(personId)}, ${sqlString(name)});`,
      );
    }
  }

  return statements;
}
