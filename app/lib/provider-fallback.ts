// Provider-owned destinations shared by the title page and the link repair.
// Exact JustWatch URLs are always preferred. When a stored offer link is still
// TMDB's regional watch page, the title page derives the provider's own search
// or home page here instead of hiding the service.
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

  if (name.includes("justwatch")) return null;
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
    return tld ? `https://blockbuster.${tld}/` : null;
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
  if (name.includes("telia play")) {
    return tld === "fi"
      ? "https://www.teliaplay.fi/"
      : "https://www.teliaplay.se/";
  }
  if (name.includes("tele2")) {
    return "https://www.tele2play.se/";
  }
  if (name.includes("tv 2 play") || name.includes("tv2 play")) {
    return "https://play.tv2.no/";
  }
  if (name.includes("tv 2") || name.includes("tv2")) {
    return "https://www.tv2.dk/";
  }
  if (name.includes("tv4")) {
    return "https://www.tv4play.se/";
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
  if (name.includes("ruutu")) {
    return "https://www.ruutu.fi/";
  }
  if (name.includes("mtv")) {
    return "https://www.mtv.fi/";
  }
  if (name.includes("viddla")) {
    return "https://www.viddla.fi/";
  }
  if (name.includes("nordisk film")) {
    return "https://nordiskfilmplus.dk/";
  }
  if (name.includes("drtv")) {
    return "https://www.dr.dk/drtv";
  }
  if (name.includes("yle")) {
    return "https://areena.yle.fi/";
  }
  if (name.includes("nrk")) {
    return "https://tv.nrk.no/";
  }
  if (name.includes("ruv")) {
    return "https://www.ruv.is/";
  }
  if (name.includes("svt")) {
    return "https://www.svtplay.se/";
  }
  if (name.includes("bloodstream")) {
    return "https://www.bloodstream.is/";
  }
  if (name.includes("eye film")) {
    return "https://www.eyefilm.nl/";
  }
  if (name.includes("kocowa")) {
    return "https://www.kocowa.com/";
  }
  if (name.includes("cultpix")) {
    return "https://www.cultpix.com/";
  }
  if (name.includes("artiflix")) {
    return "https://www.artiflix.com/";
  }
  if (name.includes("ivi")) {
    return "https://www.ivi.tv/";
  }
  if (name.includes("youtube")) {
    return "https://www.youtube.com/premium";
  }
  if (name.includes("wow presents")) {
    return "https://www.wowpresentsplus.com/";
  }
  if (name.includes("public domain")) {
    return "https://publicdomainmovies.net/";
  }
  if (name.includes("curiosity")) {
    return "https://curiositystream.com/";
  }
  if (name.includes("iwant")) {
    return "https://www.iwanttfc.com/";
  }
  if (name.includes("shahid")) {
    return "https://shahid.mbc.net/";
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
