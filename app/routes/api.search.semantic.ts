import { countryFromRequest } from "~/lib/country.server";
import { EMBEDDING_MODEL, EMBEDDING_MODEL_KEY } from "~/lib/ai/embedding";
import { searchSemanticTitles } from "~/server/semantic.server";
import type { Route } from "./+types/api.search.semantic";

interface SearchBody {
  vector?: unknown;
  services?: unknown;
  kind?: unknown;
  minRating?: unknown;
  maxRating?: unknown;
  yearFrom?: unknown;
  yearTo?: unknown;
  genre?: unknown;
  monetization?: unknown;
  reference?: unknown;
  text?: unknown;
  model?: unknown;
  dim?: unknown;
}

const numberIn = (value: unknown, min: number, max = Infinity) =>
  typeof value === "number" && value >= min && value <= max ? value : undefined;

const integerIn = (value: unknown, min: number, max = Infinity) =>
  typeof value === "number" &&
  Number.isInteger(value) &&
  value >= min &&
  value <= max
    ? value
    : undefined;

export async function action({ request }: Route.ActionArgs) {
  if (request.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > 32_000) {
    return Response.json({ error: "Request too large" }, { status: 413 });
  }

  let body: SearchBody;
  try {
    body = (await request.json()) as SearchBody;
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const vector =
    Array.isArray(body.vector) &&
    body.vector.length === EMBEDDING_MODEL.dim &&
    body.vector.every((value) => typeof value === "number")
      ? (body.vector as number[])
      : null;

  if (!vector || !vector.every(Number.isFinite)) {
    return Response.json(
      { error: "A valid query vector is required" },
      { status: 400 },
    );
  }

  if (body.model !== EMBEDDING_MODEL_KEY || body.dim !== EMBEDDING_MODEL.dim) {
    return Response.json(
      { error: "Unsupported embedding model" },
      { status: 400 },
    );
  }

  const services = Array.isArray(body.services)
    ? [
        ...new Set(
          body.services.filter(
            (id): id is number => Number.isInteger(id) && Number(id) > 0,
          ),
        ),
      ].slice(0, 20)
    : [];

  const result = await searchSemanticTitles(
    countryFromRequest(request),
    services,
    vector,
    {
      kind:
        body.kind === "movie" || body.kind === "series" ? body.kind : undefined,
      limit: 18,
      minRating: numberIn(body.minRating, 0, 10) || 0,
      maxRating: numberIn(body.maxRating, 0, 10) || null,
      yearFrom: integerIn(body.yearFrom, 1900, 2100),
      yearTo: integerIn(body.yearTo, 1900, 2100),
      genre: integerIn(body.genre, 1),
      monetization:
        body.monetization === "flatrate" ||
        body.monetization === "rent" ||
        body.monetization === "buy" ||
        body.monetization === "ads" ||
        body.monetization === "free"
          ? body.monetization
          : undefined,
      reference:
        typeof body.reference === "string"
          ? body.reference.trim().slice(0, 120) || null
          : null,
      query:
        typeof body.text === "string"
          ? body.text.trim().slice(0, 120) || null
          : null,
    },
  );

  return Response.json(result);
}
