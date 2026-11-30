import { ArrowUpRight } from "@phosphor-icons/react/dist/ssr";
import { buttonVariants } from "~/components/ui/button";
import { formatScore } from "~/components/rating-badge";
import { cn } from "cn";
import type { RatingRow } from "~/server/queries.server";
import type { ImdbStats } from "~/server/extras.server";

const LABELS: Record<RatingRow["source"], string> = {
  imdb: "IMDb",
  rt: "Rotten Tomatoes",
  metacritic: "Metacritic",
  tmdb: "TMDB",
};

export function TitleScores({
  ratings,
  stats,
}: {
  ratings: readonly RatingRow[];
  stats: ImdbStats | null;
}) {
  if (ratings.length === 0) return null;

  return (
    <section>
      <p className="eyebrow">Scores</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {ratings.map((rating) => (
          <ScoreBlock
            key={rating.source}
            rating={rating}
            stats={rating.source === "imdb" ? stats : null}
          />
        ))}
      </div>
    </section>
  );
}

function ScoreBlock({
  rating,
  stats,
}: {
  rating: RatingRow;
  stats: ImdbStats | null;
}) {
  const percent = Math.max(
    2,
    Math.min(100, (rating.score / rating.scale) * 100),
  );
  const buckets =
    stats === null
      ? []
      : Array.from({ length: 11 }, (_, bucket) => {
          const entry = stats.histogram.find((item) => item.bucket === bucket);
          return entry?.count ?? 0;
        });
  const max = Math.max(1, ...buckets);
  const currentBucket = Math.floor(rating.score);

  return (
    <div className="flex flex-col border border-border bg-card/40 p-4">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-medium">{LABELS[rating.source]}</span>
        <span className="font-mono text-2xl">
          {formatScore(rating.score, rating.scale, rating.source)}
        </span>
      </div>

      <p className="mt-1 text-xs text-muted-foreground">
        {rating.votes === null
          ? "No vote count"
          : new Intl.NumberFormat("en-US").format(rating.votes) + " votes"}
      </p>

      {stats ? (
        <p className="mt-2 text-xs leading-5 text-muted-foreground">
          Higher than {stats.percentile}% of {stats.total} rated titles in this
          catalogue.
        </p>
      ) : null}

      <div className="mt-3">
        <div className="h-1.5 w-full bg-muted">
          <div
            className="h-full bg-foreground"
            style={{ width: percent + "%" }}
          />
        </div>
        <p className="mt-1 font-mono text-[10px] text-muted-foreground">
          Out of {rating.scale}.
        </p>
      </div>

      {stats ? (
        <div className="mt-3 border-t border-border/70 pt-3">
          <p className="text-[10px] text-muted-foreground">
            IMDb scores in this catalogue
          </p>
          <div className="mt-2 flex h-24 items-end gap-[2px]">
            {buckets.map((count, bucket) => (
              <div
                key={bucket}
                className={cn(
                  "flex-1",
                  bucket === currentBucket
                    ? "bg-foreground"
                    : "bg-muted-foreground/30",
                )}
                style={{ height: Math.max(2, (count / max) * 100) + "%" }}
                title={bucket + ": " + count + " titles"}
              />
            ))}
          </div>
          <div className="mt-1 flex justify-between font-mono text-[9px] text-muted-foreground">
            <span>0</span>
            <span>5</span>
            <span>10</span>
          </div>
          <p className="mt-1 text-[10px] text-muted-foreground">
            The highlighted bar is this title.
          </p>
        </div>
      ) : null}

      {rating.url ? (
        <a
          href={rating.url}
          target="_blank"
          rel="noreferrer"
          className={cn(
            buttonVariants({ variant: "outline", size: "sm" }),
            "mt-4 w-full justify-between",
          )}
        >
          Open on {LABELS[rating.source]}
          <ArrowUpRight weight="bold" className="size-3.5" />
        </a>
      ) : null}
    </div>
  );
}
