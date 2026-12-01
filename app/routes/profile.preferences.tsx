import { Link, useRevalidator } from "react-router";
import { CountrySelect } from "~/components/country-select";
import { useProfile } from "~/components/profile-provider";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";
import type { Route } from "./+types/profile.preferences";

export function meta() {
  return [{ title: "Preferences · OpenBingeBoard" }];
}

export default function ProfilePreferences() {
  const profile = useProfile();
  const revalidator = useRevalidator();

  return (
    <div className="space-y-10">
      <section>
        <h2 className="text-sm font-semibold">Country</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Controls availability, services, and links.
          {revalidator.state === "loading" ? " Updating..." : ""}
        </p>
        <div className="mt-3 max-w-xs">
          <CountrySelect />
        </div>
      </section>

      <section id="saved">
        <h2 className="text-sm font-semibold">Saved views</h2>
        {profile.state.saved.length === 0 ? (
          <p className="mt-3 border border-dashed border-border bg-card/40 p-4 text-xs text-muted-foreground">
            No saved views yet. Apply filters in the catalog, then choose Save.
          </p>
        ) : (
          <ul className="mt-3 overflow-hidden border border-border bg-card">
            {profile.state.saved.map((filter) => (
              <li
                key={filter.id}
                className="flex items-center gap-3 border-b border-border/60 px-4 py-3 last:border-b-0"
              >
                <Link
                  to={"/" + filter.query}
                  className="min-w-0 flex-1 text-xs font-medium hover:text-foreground"
                >
                  {filter.name}
                </Link>
                <span className="hidden max-w-[45%] truncate font-mono text-[10px] text-muted-foreground sm:block">
                  {filter.query || "/"}
                </span>
                <AlertDialog>
                  <AlertDialogTrigger
                    render={
                      <Button variant="ghost" size="xs">
                        Delete
                      </Button>
                    }
                  />
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Delete saved view?</AlertDialogTitle>
                      <AlertDialogDescription>
                        “{filter.name}” will be removed from this browser and
                        cannot be undone.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                      <AlertDialogAction
                        variant="destructive"
                        onClick={() => profile.removeFilter(filter.id)}
                      >
                        Delete
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
