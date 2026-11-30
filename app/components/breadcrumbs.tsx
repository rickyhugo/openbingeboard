import type { ReactNode } from "react";
import { Link } from "react-router";

export interface Crumb {
  label: string;
  to?: string;
}

function CrumbTrail({ items }: { items: Crumb[] }) {
  return items.map((item, index) => {
    const last = index === items.length - 1;
    return (
      <span key={index} className="flex items-center gap-1.5">
        {index > 0 && <span className="opacity-40">/</span>}
        {item.to && !last ? (
          <Link
            to={item.to}
            className="transition-colors hover:text-foreground hover:underline"
          >
            {item.label}
          </Link>
        ) : (
          <span
            aria-current={last ? "page" : undefined}
            className="font-medium text-foreground"
          >
            {item.label}
          </span>
        )}
      </span>
    );
  });
}

export function Breadcrumbs({ items }: { items: Crumb[] }) {
  return (
    <nav
      aria-label="Breadcrumb"
      className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground"
    >
      <CrumbTrail items={items} />
    </nav>
  );
}

// Render as the first child of <main> so it sticks for the whole page. The
// shell header is h-10 (md:h-16) at z-40, so window-scroll pages park this at
// z-30 below it; inner-scroll pages pass top-0.
export function StickyBreadcrumbs({
  items,
  maxW = "max-w-7xl",
  topClassName = "top-10 md:top-16",
  leading,
}: {
  items: Crumb[];
  maxW?: string;
  topClassName?: string;
  leading?: ReactNode;
}) {
  return (
    <div
      className={`sticky z-30 border-b border-border bg-card ${topClassName}`}
    >
      <div className={`mx-auto flex ${maxW} items-center gap-2 px-4 py-2`}>
        {leading}
        <nav
          aria-label="Breadcrumb"
          className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-muted-foreground"
        >
          <CrumbTrail items={items} />
        </nav>
      </div>
    </div>
  );
}
