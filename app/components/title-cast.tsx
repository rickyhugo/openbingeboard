import type { TitleCastRow, TitleCreditRow } from "~/server/queries.server";

export function TitleCast({
  kind,
  cast,
  directors,
}: {
  kind: "movie" | "series";
  cast: readonly TitleCastRow[];
  directors: readonly TitleCreditRow[];
}) {
  if (cast.length === 0 && directors.length === 0) return null;

  return (
    <section>
      {cast.length > 0 ? <p className="eyebrow">Cast</p> : null}
      {directors.length > 0 ? (
        <p className="mt-1 text-xs leading-5 text-muted-foreground">
          {kind === "series" ? "Created by " : "Directed by "}
          {directors.map((person) => person.name).join(", ")}
        </p>
      ) : null}
      {cast.length > 0 ? (
        <ul className="mt-3 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-4">
          {cast.map((member) => (
            <li
              key={member.personId + ":" + member.billing}
              className="min-w-0"
            >
              <p className="truncate text-sm font-medium" title={member.name}>
                {member.name}
              </p>
              {member.character ? (
                <p
                  className="truncate text-xs text-muted-foreground"
                  title={member.character}
                >
                  {member.character}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
