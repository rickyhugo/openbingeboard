// Provider-owned destinations for the repair path when JustWatch is blocked.
// Exact JustWatch URLs are always preferred. These keep "Open" on the actual
// service instead of the TMDB directory page, so a repair run can finish
// instead of failing on an external rate limit.
const REGION_TLD: Record<string, string> = {
  SE: "se",
  DK: "dk",
  FI: "fi",
  NO: "no",
};

const REGION_LANG: Record<string, string> = {
  SE: "sv",
  DK: "da",
  FI: "fi",
  NO: "no",
};

const query = (title: string) => encodeURIComponent(title.trim());
const search = (base: string, title: string) => base + query(title);

export function providerFallbackLink(
  providerName: string,
  region: string,
  title: string,
): string | null {
  const name = providerName.toLowerCase();
  const tld = REGION_TLD[region];
  const lang = REGION_LANG[region];

  if (name.includes("netflix")) {
    return search("https://www.netflix.com/search?q=", title);
  }
  if (name.includes("disney")) {
    return "https://www.disneyplus.com/";
  }
  if (
    name.includes("amazon channel") ||
    name.includes("prime video") ||
    name.includes("amazon video")
  ) {
    return search("https://www.primevideo.com/search/?phrase=", title);
  }
  if (name.includes("apple tv")) {
    return search("https://tv.apple.com/search?term=", title);
  }
  if (name.includes("viaplay")) {
    return tld
      ? search(`https://viaplay.${tld}/search?query=`, title)
      : "https://viaplay.com/";
  }
  if (name.includes("sf anytime")) {
    return lang
      ? search(`https://www.sfanytime.com/${lang}/search?q=`, title)
      : null;
  }
  if (name.includes("blockbuster")) {
    return tld && region !== "FI" ? `https://blockbuster.${tld}/` : null;
  }
  if (name.includes("rakuten")) {
    return "https://www.rakuten.tv/";
  }
  if (name.includes("hbo") || name === "max") {
    return "https://play.max.com/";
  }
  if (name.includes("sky")) {
    return "https://www.skyshowtime.com/";
  }
  if (name.includes("crunchyroll")) {
    return search("https://www.crunchyroll.com/search?q=", title);
  }
  if (name.includes("mubi")) {
    return search("https://mubi.com/en/search?q=", title);
  }
  if (name.includes("tele2")) {
    return "https://www.tele2play.se/";
  }
  if (name.includes("tv 2 play") || name.includes("tv2 play")) {
    return "https://play.tv2.no/";
  }
  if (name.includes("elisa")) {
    return "https://www.elisaviihde.fi/";
  }
  if (name.includes("allente")) {
    return "https://www.allente.se/";
  }
  if (name.includes("cineasterna")) {
    return lang
      ? `https://www.cineasterna.com/${lang}/`
      : "https://www.cineasterna.com/";
  }
  if (name.includes("pluto")) {
    return search("https://pluto.tv/en/search?q=", title);
  }
  if (name.includes("plex")) {
    return search("https://watch.plex.tv/search?q=", title);
  }
  if (name.includes("strim")) {
    return "https://strim.no/";
  }
  if (name.includes("filmstriben")) {
    return "https://filmstriben.dk/";
  }
  if (name.includes("kirjastokino")) {
    return "https://www.kirjastokino.fi/";
  }
  if (name.includes("filmoteket")) {
    return "https://www.filmoteket.no/";
  }
  if (name.includes("draken")) {
    return "https://drakenfilm.se/";
  }
  if (name.includes("britbox")) {
    return "https://www.britbox.com/";
  }
  if (name.includes("hayu")) {
    return "https://www.hayu.com/";
  }
  if (name.includes("lionsgate")) {
    return "https://www.lionsgateplus.com/";
  }

  return null;
}
