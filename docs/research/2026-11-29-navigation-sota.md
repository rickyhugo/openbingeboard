# Navigation IA — State of the Art (2025–2026)

Research for OpenBingeBoard's navigation rework: sidebar IA (nav links vs filters),
back/forward clarity, and return-to-context patterns. Established `docs/research/`
with this file — the repo had no docs convention before.

## 1. Separating navigation links from filters in a sidebar

**The core rule across the best apps: the sidebar holds destinations ("places"), not
transient query state. Filters live in the content area's toolbar; only _named, saved_
filters graduate into the sidebar, clearly marked as views.**

- **Linear** is the cleanest reference. Filters are applied in a view's filter menu
  (`F`) and reflected in the URL; the sidebar's **Views** page is where saved filters
  live as first-class, named items. Favoriting a view (star) is the _only_ thing that
  promotes it into the sidebar — user action, explicit, and visually a "favorite".
  Filters and views are documented as separate concepts:
  https://linear.app/docs/filters and https://linear.app/docs/custom-views.
  Their 2026 refresh also dims the sidebar ("navigation should recede once you've
  arrived") and notes "filters and display options" belong in the **view header**, not
  the nav chrome: https://linear.app/now/behind-the-latest-design-refresh.
- **Notion** explicitly splits the sidebar into two kinds of things: **shortcuts
  (actions)** vs **sections that list content**, and pinned **database views** carry
  their filters with them ("The view keeps its filters and sorting") — i.e., a sidebar
  item that is a filter is always a _saved view with a name_, never a raw query:
  https://www.notion.com/help/navigate-with-the-sidebar and
  https://www.notion.com/help/customize-your-sidebar.
- **GitHub** keeps filters entirely out of the sidebar: on the Issues list, labels,
  milestones and the filter dropdown are toolbar controls attached to the list itself,
  while the sidebar is scope navigation (Code, Issues, PRs…). Docs treat filtering as
  something you do _within_ a list, not a nav act:
  https://docs.github.com/en/issues/tracking-your-work-with-issues/filtering-and-searching-issues-and-pull-requests
- **JustWatch** (closest domain analogue) puts provider/service selection in a
  horizontal **Watchbar above the results grid**, not a sidebar, with tabs
  (All / Movies / TV / Filters) for kind + facet filtering. "My Services" is a filter
  _preset in the toolbar_, and "manage services" is onboarding flow, not a nav page:
  https://support.justwatch.com/article/understanding-provider-filters-in-the-justwatch-app,
  https://www.justwatch.com/us.

**Verdict for OpenBingeBoard:** `/?kind=movie` and `/?providers=a,b` styled as nav
links is the anti-pattern every one of these apps avoids. Either make them toolbar
controls (JustWatch/GitHub) or promote them to named saved views (Linear/Notion).

## 2. Back/forward clarity: breadcrumbs, back-to-results, referrer-aware trails

- **Hierarchical vs history-based breadcrumbs are two different jobs.** Baymard's
  usability research found 92% of top e-commerce sites get this wrong and users
  _confuse_ hierarchical breadcrumbs with "back to my results", losing filters when
  the trail dumps them on an unfiltered parent page:
  https://baymard.com/research-articles/ecommerce-breadcrumbs and
  https://www.smashingmagazine.com/2014/08/the-current-state-of-e-commerce-search/
- **The pattern that works: hierarchical breadcrumb + a separate "Back to results"
  control next to it.** Nordstrom/Macy's pioneered this; the pattern guidance is:
  keep it _outside_ the breadcrumb `<nav>`, label it with what it returns to ("Back to
  Series results"), restore filters, sort, page and scroll, focus/mark the card you
  came from, and **only show it when the user actually came from a list** (no button
  for direct/deep arrivals): https://envydesign.jp/patterns/en/breadcrumb-back-to-results/
- **Breadcrumbs should be location-based, not history-based.** W3C G65 allows either
  but the pattern text and examples are hierarchical ("where am I in the structure"),
  with the current page as a non-link last item:
  https://www.w3.org/WAI/WCAG/Techniques/general/G65. OpenBingeBoard's hardcoded
  `[All titles, {title}]` is consistent with this — but it's currently the _only_
  backward affordance, which is what leaves the filter context unrepresented.
- **Linear** doesn't lean on breadcrumbs at all; it leans on the persistent sidebar +
  view header showing current view name/filters (orientation from chrome, not a trail):
  https://linear.app/now/how-we-redesigned-the-linear-ui.
- **Notion/GitHub** breadcrumbs (when present) are pure hierarchy: workspace → page →
  subpage, and repo → scope → item. Neither fabricates a "where you came from" trail.

**Implication:** a title page needs _both_: a hierarchy trail (Catalogue → Films →
Title when it reflects the current query) _and_ a referrer-aware "Back to results"
chip when the user arrived from a filtered list.

## 3. What shadcn/ui itself documents

- **Sidebar** (https://ui.shadcn.com/docs/components/sidebar): the composition is
  `SidebarHeader` (branding/workspace switcher) → `SidebarContent` of `SidebarGroup`s
  (each with `SidebarGroupLabel`, optional `SidebarGroupAction`, `SidebarMenu` of
  `SidebarMenuItem`s with `SidebarMenuButton`, `SidebarMenuBadge`, `SidebarMenuSub`)
  → `SidebarFooter` (user menu). **Groups are the documented unit for separating kinds
  of nav** — the docs' own structure treats every group as semantically homogeneous.
  Current primitives: collapsible groups, `SidebarMenuBadge` (count/dot on items),
  `SidebarGroupAction` (a "+" on the group label), `SidebarRail`, collapsible-to-icon
  mode, `isActive` on `SidebarMenuButton`. The docs also ship blocks like
  `sidebar-07` (collapsible groups) as reference compositions — see the Blocks library
  linked from the same page: https://ui.shadcn.com/blocks.
- **Breadcrumb** (https://ui.shadcn.com/docs/components/breadcrumb):
  `Breadcrumb` → `BreadcrumbList` → `BreadcrumbItem` → `BreadcrumbLink` /
  `BreadcrumbPage` / `BreadcrumbSeparator`, plus `BreadcrumbEllipsis` for collapsed
  trails and a `render` prop for router `Link`s. `BreadcrumbPage` is deliberately
  non-clickable — matching the W3C rule below. Notably, the component has **no
  "back to results" slot** — that must be a separate sibling control, which matches
  the pattern guidance above.
- Nothing in the official docs blesses putting filter state (`?kind=…`) in a sidebar
  menu; all examples route to real paths.

## 4. Accessibility and standards

- **WAI-ARIA Breadcrumb pattern** (https://www.w3.org/WAI/ARIA/apg/patterns/breadcrumb/):
  breadcrumb is a `<nav>` **navigation landmark** with `aria-label` (e.g.
  "Breadcrumb"), structured as an ordered list; the current page has
  `aria-current="page"`; separators should be CSS-only so screen readers don't
  announce them (example: https://www.w3.org/WAI/ARIA/apg/patterns/breadcrumb/examples/breadcrumb/).
- **Location** is the WCAG criterion breadcrumbs satisfy: G65 is a sufficient
  technique for **2.4.8 Location** (https://www.w3.org/WAI/WCAG/Techniques/general/G65).
  The current page must be the last item and (per the tests) either non-linked with
  `aria-current`, or fully linked with `aria-current="page"`.
- **Landmarks** (https://www.w3.org/WAI/ARIA/apg/practices/landmark-regions/): if a
  page has multiple `<nav>`s (sidebar + breadcrumb), **each needs a unique
  `aria-label`**; don't include the word "navigation" in the label (avoids
  "navigation navigation"). The sidebar should be a labelled navigation landmark;
  multiple same-purpose landmarks can share a label.
- **Sidebar nav semantics:** the current item should be marked
  (`aria-current="page"` — shadcn's `isActive` prop is the visual half; wire the ARIA
  half too). Filter controls in a sidebar, by contrast, are form controls and should
  _not_ sit inside the navigation landmark — another structural argument for keeping
  them out of the nav region entirely.

## 5. Return to previous context (undo/back in catalogue apps)

- **Keep filters in the URL.** Linear encodes applied filters in the browser URL so
  any list is restorable and shareable (https://linear.app/docs/filters); the
  back-to-results pattern guidance is the same: "Keep list filters in the URL and have
  'Back to results' return to that URL" (https://envydesign.jp/patterns/en/breadcrumb-back-to-results/).
  OpenBingeBoard already does this (`?kind=`, `?providers=`) — the flaw is only that
  those URLs are surfaced as sidebar links.
- **Scroll restoration is a solved problem in React Router**:
  `<ScrollRestoration />` persists positions in sessionStorage keyed by
  `location.key` (browser-like) or by `location.pathname` (restore the list position
  no matter how you return), plus `preventScrollReset` on links:
  https://reactrouter.com/api/components/ScrollRestoration. Keying list routes by
  pathname while detail pages reset to top is exactly the catalogue behaviour.
- **Reorient, don't just relocate**: the strongest pattern marks the card you were
  viewing (outline + focus) after returning, so users don't re-scan the list
  (https://envydesign.jp/patterns/en/breadcrumb-back-to-results/).
- **Referrer-gating the control**: show "Back to results" only when the previous
  location was a list view with a query — direct arrivals (deep link, search engine)
  get no button, matching how e-commerce sites gate it
  (https://baymard.com/research-articles/ecommerce-breadcrumbs).

## Patterns that fit OpenBingeBoard

Ranked by expected impact:

1. **Purge filter links from the sidebar; move them into the results toolbar.**
   "Films", "Series", "Browse my services" become tabs/chips above the title grid
   (JustWatch's Watchbar + tabs, GitHub's list-level filter controls). The sidebar
   then contains only true destinations: Catalogue, Library, Saved views, Services
   (manage), About. Sources: §1 (JustWatch, GitHub, Linear).
2. **Adopt Linear's two-tier model for saved views.** Keep a "Saved views" group as
   the _only_ sidebar section whose items carry query state — each is a named,
   favouritable view with its URL-encoded filters (they already are). Use
   `SidebarMenuBadge` for result counts and a star/favourite mechanic if views
   proliferate. Sources: §1 (Linear, Notion).
3. **Make every group in the sidebar semantically pure** (shadcn `SidebarGroup` per
   kind of thing): _Discover_ (all titles), _Your library_ (watched / want), _Views_,
   and move "Manage services" into a settings/profile footer area — it's a
   configuration action, not peer navigation. Sources: §3 (shadcn sidebar docs).
4. **Add a referrer-aware "Back to results" chip on title pages, beside the
   breadcrumb and outside the `<nav>`.** Labelled with context ("Back to Series ·
   Netflix"), shown only when the user came from a filtered list, restoring that
   exact URL. This fixes the hardcoded-trail problem without history-soup.
   Sources: §2, §5.
5. **Make title-page breadcrumbs reflect the current query when available**:
   `Catalogue / Films / Inception` when arrived via `?kind=movie`, falling back to
   `Catalogue / Inception` on direct arrival — location-based, per W3C G65, and
   built from `BreadcrumbPage` (non-link last item) per shadcn docs. Sources: §2, §4.
6. **Wire scroll restoration keyed by pathname for list routes** so returning from a
   title (by any path) restores the grid position; detail pages still open at top.
   Optionally mark/focus the last-viewed card. Sources: §5.
7. **Fix sidebar ARIA semantics**: `aria-label` the sidebar and breadcrumb
   landmarks distinctly, add `aria-current="page"` wherever `isActive` is set, and
   keep any remaining filter controls outside the navigation landmark. Sources: §4.
8. **Follow Linear's 2026 chrome principle**: dim/de-emphasise the sidebar and let
   the active view's header (title + active filter chips) carry orientation — so the
   sidebar never has to double as a filter surface again. Sources: §1
   (linear.app/now/behind-the-latest-design-refresh).
