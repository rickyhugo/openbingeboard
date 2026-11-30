import { NavLink, Outlet, redirect, useLocation } from "react-router";
import { Gear, Palette, UserCircle } from "@phosphor-icons/react/dist/ssr";
import { Breadcrumbs } from "~/components/breadcrumbs";
import { useProfile } from "~/components/profile-provider";
import { cn } from "cn";
import type { Route } from "./+types/profile";

export async function loader({ request }: Route.LoaderArgs) {
  const tab = new URL(request.url).searchParams.get("tab");
  if (tab === "watched" || tab === "want") {
    throw redirect("/library/" + tab);
  }
  return null;
}

export function meta() {
  return [{ title: "My profile · OpenBingeBoard" }];
}

const NAV = [
  { to: "/profile/account", label: "Account", icon: UserCircle },
  { to: "/profile/appearance", label: "Appearance", icon: Palette },
  { to: "/profile/preferences", label: "Preferences", icon: Gear },
] as const;

export default function ProfileLayout() {
  const profile = useProfile();
  const { pathname, search } = useLocation();
  const active = NAV.find((item) => item.to === pathname);
  const crumbs = active
    ? [{ label: "Profile", to: "/profile" }, { label: active.label }]
    : [{ label: "Profile" }];

  return (
    <main className="flex min-h-0 flex-1 flex-col">
      <div className="mx-auto w-full max-w-6xl px-4 pt-8 md:pt-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <Breadcrumbs items={crumbs} />
            <h1 className="mt-1 text-xl font-semibold tracking-tight">
              My profile
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {profile.hydrated
                ? profile.user
                  ? profile.user.email
                  : "Guest profile. Your lists stay in this browser until you sign in."
                : "Loading..."}
            </p>
            {new URLSearchParams(search).get("error") === "INVALID_TOKEN" ? (
              <p
                role="alert"
                className="mt-3 max-w-xl text-sm text-muted-foreground"
              >
                That verification link was already used or has expired. If your
                email is verified, just sign in below.
              </p>
            ) : null}
          </div>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-gutter:stable_both-edges]">
        <div className="mx-auto max-w-6xl px-4 pb-8 md:pb-10">
          <div className="grid gap-6 pt-6 lg:grid-cols-[180px_minmax(0,1fr)] lg:gap-10">
            <div className="lg:sticky lg:top-0 lg:z-10 lg:bg-card lg:self-start">
              <nav
                aria-label="Profile sections"
                className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 lg:mx-0 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:px-0 lg:pb-0"
              >
                {NAV.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    className={({ isActive }) =>
                      cn(
                        "flex shrink-0 items-center gap-2 border px-3 py-1.5 text-xs transition-colors",
                        isActive
                          ? "border-border bg-card font-medium text-foreground"
                          : "border-transparent text-muted-foreground hover:bg-muted/50 hover:text-foreground",
                      )
                    }
                  >
                    <item.icon weight="bold" className="size-3.5" />
                    {item.label}
                  </NavLink>
                ))}
              </nav>
            </div>
            <div className="min-w-0 space-y-10">
              <Outlet />
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
