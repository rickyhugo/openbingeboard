import { useRouteLoaderData } from "react-router";
import { ThemeToggle } from "~/components/theme-toggle";
import type { loader as rootLoader } from "~/root";
import type { Route } from "./+types/profile.appearance";

export function meta() {
  return [{ title: "Appearance · OpenBingeBoard" }];
}

export default function ProfileAppearance() {
  const data = useRouteLoaderData<typeof rootLoader>("root");

  return (
    <section>
      <div className="border border-border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold">Theme</h2>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              Light, dark, or follow your system.
            </p>
          </div>
          <ThemeToggle initial={data?.theme ?? "light"} />
        </div>
      </div>
    </section>
  );
}
