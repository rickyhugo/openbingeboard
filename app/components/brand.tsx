import { Link } from "react-router";
import { cn } from "cn";

// Stacked cards with a play cutout; whole-unit geometry on a 24 viewBox keeps
// it crisp from favicon to sidebar.
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={cn("h-5 w-5 shrink-0", className)}
    >
      <path d="M3 3h14v6h4v12H9v-4H3V3Zm5 4v6l5-3-5-3Z" />
    </svg>
  );
}

export function Brand({
  className,
  wordmarkClassName,
}: {
  className?: string;
  wordmarkClassName?: string;
}) {
  return (
    <Link
      to="/"
      className={cn(
        "flex min-w-0 items-center gap-2 focus-visible:outline-none",
        className,
      )}
    >
      <BrandMark />
      <span
        className={cn(
          "truncate text-base font-semibold tracking-tight",
          wordmarkClassName,
        )}
      >
        OpenBingeBoard
      </span>
    </Link>
  );
}
