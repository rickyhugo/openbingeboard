import { Link, useLocation } from "react-router";
import { AccountPanel } from "~/components/account-panel";
import { useProfile } from "~/components/profile-provider";
import { buttonVariants } from "~/components/ui/button";
import type { Route } from "./+types/profile.account";

export function meta() {
  return [{ title: "Account · OpenBingeBoard" }];
}

export default function ProfileAccount() {
  const profile = useProfile();
  const location = useLocation();
  // Send the user back to the page they came from after sign-in.
  const signInTo =
    "/login?mode=signin&next=" + encodeURIComponent(location.pathname);

  if (!profile.hydrated) {
    return <p className="text-sm text-muted-foreground">Loading...</p>;
  }

  if (!profile.user) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-4 border border-dashed border-border bg-card/40 p-5">
        <div>
          <p className="text-sm font-semibold">You are browsing as a guest.</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Sign in to manage your account details.
          </p>
        </div>
        <Link to={signInTo} className={buttonVariants({ size: "sm" })}>
          Sign in
        </Link>
      </div>
    );
  }

  return <AccountPanel />;
}
