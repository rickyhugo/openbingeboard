const IMAGE_BASE = "https://image.tmdb.org/t/p";

export function posterUrl(
  path: string | null,
  size: "w185" | "w342" | "w500" = "w342",
): string | null {
  return path ? `${IMAGE_BASE}/${size}${path}` : null;
}

export function providerLogoUrl(path: string | null): string | null {
  return path ? `${IMAGE_BASE}/w92${path}` : null;
}

export function initials(value: string): string {
  return value
    .replace(/^(the|a|an)\s+/i, "")
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0] ?? "")
    .join("")
    .toUpperCase();
}

export function formatRuntime(minutes: number | null): string | null {
  if (!minutes) return null;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest}m`;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

export function imdbUrl(imdbId: string | null): string | null {
  return imdbId ? `https://www.imdb.com/title/${imdbId}/` : null;
}

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

// Fixed English labels keep the server and client render identical. Dates are
// ISO YYYY-MM-DD from TMDB's regional release list.
export function formatReleaseDate(
  iso: string | null,
  withYear = false,
): string | null {
  if (!iso) return null;
  const [year, month, day] = iso.split("-").map(Number);
  if (!year || !month || !day || month < 1 || month > 12) return null;
  return `${day} ${MONTHS[month - 1]}${withYear ? " " + year : ""}`;
}

export const ATTRIBUTION = {
  tmdb: "https://www.themoviedb.org/",
  justWatch: "https://www.justwatch.com/",
  omdb: "https://www.omdbapi.com/",
} as const;
