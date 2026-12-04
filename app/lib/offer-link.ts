// TMDB's regional watch page and JustWatch listings are directory pages, not
// the provider's own offer. Both the UI and the ingest merge use this
// predicate so a fallback can never look like a direct link.
const FALLBACK_HOSTS = ["themoviedb.org", "justwatch.com"] as const;

export function isFallbackOfferLink(link: string | null | undefined): boolean {
  if (!link) return false;
  let host: string;
  try {
    host = new URL(link).hostname.toLowerCase();
  } catch {
    return true;
  }
  return FALLBACK_HOSTS.some(
    (fallback) => host === fallback || host.endsWith("." + fallback),
  );
}
