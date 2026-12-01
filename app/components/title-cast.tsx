import type { TitleCastRow } from "~/server/queries.server";

export function TitleCast({ cast }: { cast: readonly TitleCastRow[] }) {
  if (cast.length === 0) return null;

  return (
    <section>
      <p className="eyebrow">Cast</p>
      <ul className="mt-3 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-4">
        {cast.map((member) => (
          <li key={member.personId + ":" + member.billing} className="min-w-0">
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
    </section>
  );
}
