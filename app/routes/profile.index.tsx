import { Link, useLocation } from "react-router";
import {
  ArrowRight,
  BookmarkSimple,
  Check,
  Gear,
  Palette,
  PlayCircle,
  UserCircle,
} from "@phosphor-icons/react/dist/ssr";
import { useProfile } from "~/components/profile-provider";
import { buttonVariants } from "~/components/ui/button";
import type { Route } from "./+types/profile.index";

export function meta() {
  return [{ title: "My profile · OpenBingeBoard" }];
}

const sections = [
  {
    title: "Settings",
    items: [
      { to: "/profile/account", label: "Account", icon: UserCircle },
      { to: "/profile/appearance", label: "Appearance", icon: Palette },
      { to: "/profile/preferences", label: "Preferences", icon: Gear },
    ],
  },
  {
    title: "Library",
    items: [
      { to: "/library/watched", label: "Watched", icon: Check },
      { to: "/library/want", label: "Want to watch", icon: BookmarkSimple },
      { to: "/services", label: "Your services", icon: PlayCircle },
    ],
  },
];

export default function ProfileIndex() {
  const profile = useProfile();
  const location = useLocation();
  const signInTo =
    "/login?mode=signin&next=" + encodeURIComponent(location.pathname);

  return (
    <div className="space-y-10">
      {profile.hydrated && !profile.user ? (
        <div className="flex flex-wrap items-center justify-between gap-4 border border-dashed border-border bg-card/40 p-5">
          <div>
            <p className="text-sm font-semibold">
              You are browsing as a guest.
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Sign in to sync your library, services, and saved views.
            </p>
          </div>
          <Link to={signInTo} className={buttonVariants({ size: "sm" })}>
            Sign in
          </Link>
        </div>
      ) : null}

      {sections.map((section) => (
        <section key={section.title}>
          <h2 className="text-sm font-semibold">{section.title}</h2>
          <ul className="mt-3 divide-y divide-border/60 border border-border bg-card">
            {section.items.map((item) => (
              <li key={item.to}>
                <Link
                  to={item.to}
                  className="flex items-center gap-2 px-4 py-2.5 text-xs transition-colors hover:bg-muted/50"
                >
                  <item.icon
                    weight="bold"
                    className="size-3.5 text-muted-foreground"
                  />
                  <span className="flex-1">{item.label}</span>
                  <ArrowRight weight="bold" className="size-3 opacity-40" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
