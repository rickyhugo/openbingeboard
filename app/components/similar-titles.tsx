import { TitleCard } from "~/components/title-card";
import type { OfferRow, TitleRow } from "~/server/queries.server";

const GRID =
  "mt-4 grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6";

export function SimilarTitles({
  sourceName,
  titles,
  offers,
}: {
  sourceName: string;
  titles: readonly TitleRow[];
  offers: Record<string, OfferRow[]>;
}) {
  if (titles.length < 3) return null;

  return (
    <section>
      <p className="eyebrow">More like this</p>
      <div className={GRID}>
        {titles.map((title) => (
          <TitleCard
            key={title.id}
            title={title}
            offers={offers[title.id] ?? []}
            fromLabel={sourceName}
          />
        ))}
      </div>
    </section>
  );
}
