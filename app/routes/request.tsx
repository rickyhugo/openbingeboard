import { Link, useNavigation } from "react-router";
import { ArrowRight } from "@phosphor-icons/react/dist/ssr";
import { and, count, eq } from "drizzle-orm";
import { StickyBreadcrumbs } from "~/components/breadcrumbs";
import { Button, buttonVariants } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { getDb, type Db } from "~/db/client.server";
import { title, titleRequest } from "~/db/schema";
import {
  parseTitleRequest,
  TITLE_REQUEST_QUEUE_LIMIT,
  type ParsedTitleRequest,
} from "~/lib/title-request";
import type { Route } from "./+types/request";

type RequestActionResult =
  | { state: "success"; query: string; searchHref: string }
  | {
      state: "already-catalog";
      query: string;
      titleId: string;
      titleName: string;
    }
  | { state: "already-added"; query: string; titleId: string | null }
  | { state: "already-requested"; query: string }
  | { state: "already-checked"; query: string }
  | { state: "queue-full"; query: string }
  | { state: "error"; query: string; message: string };

function searchHrefFor(parsed: ParsedTitleRequest | null): string {
  if (parsed?.target.type === "name") {
    return "/?q=" + encodeURIComponent(parsed.target.name);
  }
  return "/";
}

async function catalogHit(db: Db, parsed: ParsedTitleRequest) {
  const target = parsed.target;
  if (target.type === "imdb") {
    return (
      await db
        .select({ id: title.id, name: title.name })
        .from(title)
        .where(eq(title.imdbId, target.imdbId))
        .limit(1)
    )[0];
  }
  if (target.type === "tmdb") {
    return (
      await db
        .select({ id: title.id, name: title.name })
        .from(title)
        .where(
          and(eq(title.tmdbId, target.tmdbId), eq(title.kind, target.kind)),
        )
        .limit(1)
    )[0];
  }
  return undefined;
}

export async function loader({ request }: Route.LoaderArgs) {
  const query = new URL(request.url).searchParams.get("q") ?? "";
  return { q: query.trim().slice(0, 200) };
}

export function meta() {
  return [{ title: "Request a title · OpenBingeBoard" }];
}

export async function action({
  request,
}: Route.ActionArgs): Promise<RequestActionResult> {
  const form = await request.formData();
  const raw = String(form.get("q") ?? "");
  const parsed = parseTitleRequest(raw);
  const query = parsed?.query ?? raw.trim().slice(0, 200);

  // A filled field means a bot. Return the normal confirmation without writing.
  if (String(form.get("website") ?? "").trim()) {
    return { state: "success", query, searchHref: searchHrefFor(parsed) };
  }

  if (!parsed) {
    return {
      state: "error",
      query,
      message: "Enter a title, an IMDb link, or a TMDB link.",
    };
  }

  const db = getDb();
  const existingTitle = await catalogHit(db, parsed);
  if (existingTitle) {
    return {
      state: "already-catalog",
      query,
      titleId: existingTitle.id,
      titleName: existingTitle.name,
    };
  }

  const existingRequest = (
    await db
      .select()
      .from(titleRequest)
      .where(eq(titleRequest.requestKey, parsed.target.requestKey))
      .limit(1)
  )[0];

  if (existingRequest) {
    if (existingRequest.status === "imported") {
      return {
        state: "already-added",
        query,
        titleId: existingRequest.titleId,
      };
    }
    if (existingRequest.status === "pending") {
      return { state: "already-requested", query };
    }
    if (
      existingRequest.status === "needs_review" ||
      existingRequest.status === "skipped"
    ) {
      return { state: "already-checked", query };
    }

    const now = Math.floor(Date.now() / 1000);
    await db
      .update(titleRequest)
      .set({
        query: parsed.query,
        imdbId: parsed.target.type === "imdb" ? parsed.target.imdbId : null,
        tmdbId: parsed.target.type === "tmdb" ? parsed.target.tmdbId : null,
        kind: parsed.target.type === "tmdb" ? parsed.target.kind : null,
        status: "pending",
        titleId: null,
        error: null,
        attempts: 0,
        updatedAt: now,
      })
      .where(eq(titleRequest.id, existingRequest.id));
    return { state: "success", query, searchHref: searchHrefFor(parsed) };
  }

  const queued = (
    await db
      .select({ value: count() })
      .from(titleRequest)
      .where(eq(titleRequest.status, "pending"))
  )[0]?.value;
  if ((queued ?? 0) >= TITLE_REQUEST_QUEUE_LIMIT) {
    return { state: "queue-full", query };
  }

  const now = Math.floor(Date.now() / 1000);
  await db
    .insert(titleRequest)
    .values({
      id: crypto.randomUUID(),
      requestKey: parsed.target.requestKey,
      query: parsed.query,
      imdbId: parsed.target.type === "imdb" ? parsed.target.imdbId : null,
      tmdbId: parsed.target.type === "tmdb" ? parsed.target.tmdbId : null,
      kind: parsed.target.type === "tmdb" ? parsed.target.kind : null,
      status: "pending",
      attempts: 0,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing();

  return { state: "success", query, searchHref: searchHrefFor(parsed) };
}

function ResultView({ result }: { result: RequestActionResult }) {
  if (result.state === "error") return null;

  const backToSearch = () => (
    <Link
      to={result.state === "success" ? result.searchHref : "/"}
      className={buttonVariants({ variant: "outline", size: "sm" })}
    >
      Back to search
    </Link>
  );

  let body;
  if (result.state === "success") {
    body = (
      <p className="mt-2 text-sm leading-6 text-muted-foreground">
        We&apos;ll check availability and add it in the next run.
      </p>
    );
  } else if (result.state === "already-catalog") {
    body = (
      <p className="mt-2 text-sm leading-6 text-muted-foreground">
        It is already in the catalog as {result.titleName}.
      </p>
    );
  } else if (result.state === "already-added") {
    body = (
      <p className="mt-2 text-sm leading-6 text-muted-foreground">
        It was added in an earlier request.
      </p>
    );
  } else if (result.state === "already-requested") {
    body = (
      <p className="mt-2 text-sm leading-6 text-muted-foreground">
        It is already in the request queue. We&apos;ll check it in the next run.
      </p>
    );
  } else if (result.state === "already-checked") {
    body = (
      <p className="mt-2 text-sm leading-6 text-muted-foreground">
        This request was already checked and did not enter the catalog.
      </p>
    );
  } else {
    body = (
      <p className="mt-2 text-sm leading-6 text-muted-foreground">
        The request queue is full. Try again later.
      </p>
    );
  }

  const titleId =
    result.state === "already-catalog" || result.state === "already-added"
      ? result.titleId
      : null;

  const heading =
    result.state === "success"
      ? "Request received"
      : result.state === "already-catalog"
        ? "Already in the catalog"
        : result.state === "already-added"
          ? "Already added"
          : result.state === "already-requested"
            ? "Already requested"
            : result.state === "already-checked"
              ? "Already checked"
              : "Queue full";

  return (
    <div className="border border-border bg-card p-6">
      <p className="text-base font-semibold tracking-tight">{heading}</p>
      {result.state !== "queue-full" && (
        <p className="mt-1 text-sm text-foreground">“{result.query}”</p>
      )}
      {body}
      <div className="mt-5 flex flex-wrap items-center gap-2">
        {titleId ? (
          <Link
            to={"/title/" + titleId}
            className={buttonVariants({ size: "sm" })}
          >
            View title
            <ArrowRight weight="bold" />
          </Link>
        ) : null}
        {backToSearch()}
      </div>
    </div>
  );
}

export default function Request({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const navigation = useNavigation();
  const submitting = navigation.state === "submitting";
  const result = actionData;
  const showForm = !result || result.state === "error";
  const value =
    result && result.state === "error" ? result.query : loaderData.q;

  return (
    <main className="flex min-h-0 flex-1 flex-col">
      <StickyBreadcrumbs
        topClassName="top-0"
        maxW="max-w-3xl"
        items={[{ label: "Catalog", to: "/" }, { label: "Request a title" }]}
      />

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-gutter:stable_both-edges]">
        <section className="mx-auto max-w-3xl px-4 py-10">
          <h1 className="text-2xl font-semibold tracking-tight">
            Request a title
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground">
            Send a title, an IMDb link, or a TMDB link. We check the Nordic
            catalog and add what we can.
          </p>

          {result && !showForm ? (
            <div className="mt-6 max-w-xl">
              <ResultView result={result} />
            </div>
          ) : null}

          {showForm ? (
            <form method="post" className="mt-6 max-w-xl">
              <label
                htmlFor="request-query"
                className="block text-xs font-medium"
              >
                Title, IMDb link, or TMDB link
              </label>
              <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                <Input
                  id="request-query"
                  name="q"
                  type="text"
                  required
                  maxLength={200}
                  defaultValue={value}
                  placeholder="Breaking Bad or tt0903747"
                  autoComplete="off"
                  spellCheck={false}
                />
                <Button type="submit" disabled={submitting}>
                  {submitting ? "Sending" : "Send request"}
                </Button>
              </div>

              <div
                aria-hidden="true"
                inert
                className="absolute left-[-9999px] top-auto h-px w-px overflow-hidden"
              >
                <label htmlFor="request-website">Website</label>
                <Input
                  id="request-website"
                  name="website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                />
              </div>

              {result?.state === "error" ? (
                <p role="alert" className="mt-3 text-xs text-destructive">
                  {result.message}
                </p>
              ) : null}
            </form>
          ) : null}
        </section>
      </div>
    </main>
  );
}
