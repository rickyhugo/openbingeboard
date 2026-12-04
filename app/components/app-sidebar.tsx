import type { ReactNode } from "react";
import { Link, useLocation } from "react-router";
import {
  BookmarkSimple,
  CheckCircle,
  Gear,
  GithubLogo,
  Info,
  PlusCircle,
  SignOut,
  SquaresFour,
} from "@phosphor-icons/react/dist/ssr";
import { Button, buttonVariants } from "~/components/ui/button";
import { authClient } from "~/lib/auth-client";
import { cn } from "cn";
import { CountrySelect } from "~/components/country-select";
import { ThemeToggle } from "~/components/theme-toggle";
import type { Theme } from "~/lib/theme";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
} from "~/components/ui/sidebar";
import { useProfile } from "~/components/profile-provider";
import type { ProviderRow } from "~/server/queries.server";

function NavItem({
  to,
  active,
  icon,
  label,
  badge,
}: {
  to: string;
  active: boolean;
  icon: ReactNode;
  label: ReactNode;
  badge?: number;
}) {
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        isActive={active}
        render={<Link to={to} aria-current={active ? "page" : undefined} />}
      >
        {icon}
        {label}
        {badge !== undefined && <SidebarMenuBadge>{badge}</SidebarMenuBadge>}
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

export function AppSidebar({
  theme,
}: {
  providers: readonly ProviderRow[];
  theme: Theme;
}) {
  const { state, user, reset } = useProfile();
  const { pathname, search } = useLocation();

  const authNext = encodeURIComponent(
    pathname === "/" || pathname === "/login" ? "/profile" : pathname + search,
  );
  const initial = user
    ? (user.name || user.email || "?").slice(0, 1).toUpperCase()
    : "";

  const isCatalogActive = pathname === "/" || pathname.startsWith("/title");
  const isRequestActive = pathname === "/request";
  const isWatchedActive = pathname === "/library/watched";
  const isWantActive = pathname === "/library/want";
  const isServicesActive = pathname === "/services";

  async function signOut() {
    await authClient.signOut().catch(() => {});
    reset();
    window.location.assign("/");
  }

  return (
    <Sidebar collapsible="offcanvas" variant="inset">
      <SidebarContent className="px-2">
        <SidebarGroup className="p-2">
          <SidebarGroupLabel>Region</SidebarGroupLabel>
          <CountrySelect />
        </SidebarGroup>

        <SidebarGroup className="p-2">
          <SidebarGroupLabel>Browse</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu className="gap-0.5">
              <NavItem
                to="/"
                active={isCatalogActive}
                icon={<SquaresFour weight="bold" />}
                label="Catalog"
              />
              <NavItem
                to="/request"
                active={isRequestActive}
                icon={<PlusCircle weight="bold" />}
                label="Request a title"
              />
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup className="p-2">
          <SidebarGroupLabel>Your library</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu className="gap-0.5">
              <NavItem
                to="/library/watched"
                active={isWatchedActive}
                icon={<CheckCircle weight="bold" />}
                label="Watched"
                badge={state.watched.length}
              />
              <NavItem
                to="/library/want"
                active={isWantActive}
                icon={<BookmarkSimple weight="bold" />}
                label="Want to watch"
                badge={state.want.length}
              />
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup className="p-2">
          <SidebarGroupLabel>Services</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu className="gap-0.5">
              <NavItem
                to="/services"
                active={isServicesActive}
                icon={<Gear weight="bold" />}
                label="Manage services"
              />
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup className="p-2">
          <SidebarGroupLabel>Saved views</SidebarGroupLabel>
          <SidebarGroupContent>
            {state.saved.length > 0 ? (
              <SidebarMenu className="gap-0.5">
                {state.saved.slice(0, 4).map((filter) => (
                  <NavItem
                    key={filter.id}
                    to={"/" + filter.query}
                    active={false}
                    icon={<BookmarkSimple weight="bold" />}
                    label={<span className="truncate">{filter.name}</span>}
                  />
                ))}
                <NavItem
                  to="/profile/preferences#saved"
                  active={false}
                  icon={null}
                  label="Manage views"
                />
              </SidebarMenu>
            ) : (
              <p className="px-2 py-1.5 text-[11px] leading-5 text-muted-foreground">
                Save views from the catalog filters.
              </p>
            )}
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border p-2">
        {user ? (
          <div className="flex items-center gap-1">
            <Link
              to="/profile"
              className={cn(
                "flex min-w-0 flex-1 items-center gap-2 rounded-none p-1.5 text-left transition-colors hover:bg-sidebar-accent",
                pathname.startsWith("/profile") && "bg-sidebar-accent",
              )}
            >
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold text-foreground">
                {initial}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-medium">
                  {user.name || "My profile"}
                </span>
                <span className="block truncate text-[10px] text-muted-foreground">
                  {user.email}
                </span>
              </span>
            </Link>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Sign out"
              title="Sign out"
              onClick={signOut}
            >
              <SignOut weight="bold" />
            </Button>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2 p-1.5">
            <span className="text-xs text-muted-foreground">Guest</span>
            <div className="flex items-center gap-1.5">
              <Link
                to={"/login?mode=signin&next=" + authNext}
                className={buttonVariants({ variant: "outline", size: "xs" })}
              >
                Log in
              </Link>
              <Link
                to={"/login?mode=signup&next=" + authNext}
                className={buttonVariants({ size: "xs" })}
              >
                Sign up
              </Link>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between border-t border-sidebar-border px-1 pb-0.5 pt-1">
          <div className="flex items-center gap-0.5">
            <Link
              to="/about"
              aria-label="About"
              title="About"
              className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
            >
              <Info weight="bold" />
            </Link>
            <a
              href="https://github.com/rickyhugo/openbingeboard"
              target="_blank"
              rel="noreferrer"
              aria-label="View source on GitHub"
              title="View source on GitHub"
              className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
            >
              <GithubLogo weight="bold" />
            </a>
          </div>
          <ThemeToggle initial={theme} />
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
