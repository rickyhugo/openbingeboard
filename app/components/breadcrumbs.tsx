import { Link } from "react-router";

export interface Crumb {
  label: string;
  to?: string;
}

function CrumbTrail({ items }: { items: Crumb[] }) {
  return (
    <>
      {items.map((item, index) => {
        const last = index === items.length - 1;
        return (
          <span key={index} className="flex items-center gap-1.5">
            {index > 0 ? <span className="opacity-40">/</span> : null}
            {item.to && !last ? (
              <Link
                to={item.to}
                className="transition-colors hover:text-foreground hover:underline"
              >
                {item.label}
              </Link>
            ) : (
              <span
                {...(last ? { "aria-current": "page" as const } : {})}
                className="font-medium text-foreground"
              >
                {item.label}
              </span>
            )}
          </span>
        );
      })}
    </>
  );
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

// Page-top breadcrumb bar. Render as the first child of <main> so it sticks
// for the whole page, not just its parent section. The shell header above is
// h-10 (md:h-16) at z-40, so the bar parks under it at z-30 and page content
// scrolls beneath.
export function StickyBreadcrumbs({
  items,
  maxW = "max-w-7xl",
}: {
  items: Crumb[];
  maxW?: string;
}) {
  return (
    <div className="sticky top-10 z-30 border-b border-border bg-card md:top-16">
      <nav
        aria-label="Breadcrumb"
        className={`mx-auto flex ${maxW} flex-wrap items-center gap-1.5 px-4 py-2 text-xs text-muted-foreground`}
      >
        <CrumbTrail items={items} />
      </nav>
    </div>
  );
}
