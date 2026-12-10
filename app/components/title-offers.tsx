import { EyeSlash } from "@phosphor-icons/react/dist/ssr";
import { cn } from "cn";
import { isFallbackOfferLink } from "~/lib/offer-link";
import { providerFallbackLink } from "~/lib/provider-fallback";
import { ProviderChip } from "~/components/provider-chip";
import { useProfile } from "~/components/profile-provider";
import type { OfferRow } from "~/server/queries.server";

const OFFER_GROUPS = [
  { key: "flatrate", label: "Stream" },
  { key: "free", label: "Free" },
  { key: "ads", label: "Free with ads" },
  { key: "rent", label: "Rent" },
  { key: "buy", label: "Buy" },
] as const;

export function TitleOffers({
  offers,
  titleName,
  region,
}: {
  offers: readonly OfferRow[];
  titleName: string;
  region: string;
}) {
  const { state, hydrated } = useProfile();
  const selected = new Set(state.services);
  const hasSelected = hydrated && selected.size > 0;

  const ordered = offers
    .filter((offer) => !offer.providerName.toLowerCase().includes("justwatch"))
    .sort(
      (a, b) =>
        Number(selected.has(b.providerId)) - Number(selected.has(a.providerId)),
    );

  return (
    <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {OFFER_GROUPS.map((group) => {
        const groupOffers = ordered.filter(
          (offer) => offer.monetization === group.key,
        );
        if (groupOffers.length === 0) return null;

        return (
          <div key={group.key} className="border">
            <div className="border-b bg-muted/50 px-3 py-2 text-xs font-medium text-muted-foreground">
              {group.label}
            </div>
            <ul>
              {groupOffers.map((offer) => {
                const inServices = selected.has(offer.providerId);
                const dim = hasSelected && !inServices;
                // A TMDB or JustWatch page is a directory, not the provider's
                // offer, so it renders as a plain row without "Open".
                const href =
                  offer.link && !isFallbackOfferLink(offer.link)
                    ? offer.link
                    : providerFallbackLink(
                        offer.providerName,
                        region,
                        titleName,
                      );

                const content = (
                  <>
                    <div className="flex min-w-0 flex-1 items-center gap-1.5">
                      <ProviderChip
                        name={offer.providerName}
                        monetization={offer.monetization}
                        className={dim ? "opacity-60" : undefined}
                      />
                      {dim ? (
                        <span
                          className="shrink-0 text-muted-foreground/70"
                          title="Not in your services"
                        >
                          <EyeSlash
                            weight="bold"
                            className="size-3.5"
                            aria-hidden="true"
                          />
                          <span className="sr-only">Not in your services</span>
                        </span>
                      ) : null}
                    </div>
                    {href ? (
                      <span
                        className={cn(
                          "shrink-0 text-xs font-medium text-muted-foreground group-hover:text-foreground",
                          dim && "opacity-60",
                        )}
                      >
                        Open
                      </span>
                    ) : null}
                  </>
                );

                return (
                  <li
                    key={`${offer.providerId}-${offer.monetization}`}
                    className={cn(
                      "border-b last:border-b-0",
                      dim && "bg-muted/20",
                    )}
                  >
                    {href ? (
                      <a
                        href={href}
                        target="_blank"
                        rel="noreferrer"
                        className="group flex min-w-0 items-center justify-between gap-3 px-3 py-2 transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset"
                      >
                        {content}
                      </a>
                    ) : (
                      <div className="flex min-w-0 items-center justify-between gap-3 px-3 py-2">
                        {content}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
