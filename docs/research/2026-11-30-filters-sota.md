# Filter UX state of the art, with year filters

Research for the OpenBingeBoard filter redesign. Scope: year filtering, progressive disclosure, active state, and mobile. Sources are vendor documentation and live product surfaces, plus NN/g and Baymard usability research. Research date: 30 November 2026.

"None" in the table means the vendor's documented browse or search surface has no release-year filter. It does not prove that a hidden URL parameter is absent.

## 1. Year filtering across products

| Product           | Year control                                                            | Where it lives                                                               | Prominence                                                                                                                                                                                                                                                |
| ----------------- | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| JustWatch         | Two-bound range, `release_year_from` and `release_year_until`           | "Release year" chip in the top Watchbar, opens a panel                       | High. It is the first facet after the Filters control. [Source](https://www.justwatch.com/us/movies), [range URL](https://www.justwatch.com/us/movies?release_year_from=2010&release_year_until=2019)                                                     |
| Letterboxd        | Decade list, then exact-year pages. No from/to.                         | Decade navigation in Browse Films, year pages one level down                 | High for decade, one extra step for a year. [Decade](https://letterboxd.com/films/decade/2010s/), [year](https://letterboxd.com/films/year/2015/)                                                                                                         |
| IMDb              | Exact release-date range with a calendar, plus user-rating range        | Advanced Title Search page                                                   | Low from main search, high once inside. [Help](https://help.imdb.com/article/imdb/new-features-updates/advanced-search-redesign/G73SLJ6K33AA6NB5), [search URL](https://www.imdb.com/search/title/?release_date=2010-01-01,2019-12-31&user_rating=7.0,10) |
| Prime Video       | Decade facet with three values: 2020 and newer, 2010-2019, 2000-2009    | Left rail of Amazon search results, not the Prime Video app's browse surface | Low, search-only. [Source](https://www.amazon.com/Prime-Video-Documentary-Movies-TV/s?page=3&rh=n%3A2858778011%2Cp_n_theme_browse-bin%3A2650367011)                                                                                                       |
| Apple TV app      | None. Category or genre in the Library sidebar.                         | Library and search                                                           | None. [Source](https://support.apple.com/guide/tv/view-movies-and-tv-shows-in-your-library-atvba6a2c11c/tvos)                                                                                                                                             |
| Disney+           | None. Brand, Movies or Series, and collections.                         | Home, Movies, Series, All Collections                                        | None. [Navigation](https://help.disneyplus.com/article/disneyplus-navigate-app), [collections](https://www.disneyplus.com/browse/page-bceb41c9-cfa9-41e3-b6d7-d547362ea1cd)                                                                               |
| Netflix           | None. Rows, genre shortcuts, and search.                                | Home and browse                                                              | None. [Source](https://help.netflix.com/en/node/47765)                                                                                                                                                                                                    |
| Trakt             | One `years` field accepts a year or a range. Ratings use a 0-100 range. | Advanced filters, separate from default browse                               | Low, power user. [Source](https://developer.trakt.tv/docs/filters)                                                                                                                                                                                        |
| Reelgood          | Year and decade landing pages, plus release year in the Filter panel    | Filter button above the list, year and decade pages                          | Medium. [Filter](https://reelgood.com/us/movies), [year](https://reelgood.com/movies/year/1989), [decade](https://reelgood.com/movies/year/1970s/on-imdb_tv)                                                                                              |
| Plex              | Year as one condition in a custom filter builder                        | Library filter menu, Custom filter                                           | Low, advanced. [Source](https://support.plex.tv/articles/200392126-using-the-library-view/)                                                                                                                                                               |
| MUBI              | Era buckets: 2020+, 2010-2019, 2000-2009, down to 1870-1879             | "All years" filter on the film database                                      | Medium on the database, absent from curated streaming browse. [Source](https://mubi.com/en/films?view_format=list)                                                                                                                                        |
| Criterion Channel | Decade filter, plus sort by year                                        | All Films filter panel                                                       | Medium. [Source](https://films.criterionchannel.com/?decade=1970s)                                                                                                                                                                                        |
| TMDb              | Release-date from/to range, plus user-score range                       | Movies filter panel and Discover API                                         | Medium. [API](https://developer.themoviedb.org/reference/discover-movie), [staff example](https://www.themoviedb.org/talk/5f885a75238513003736e0e1)                                                                                                       |

Two control types cover the reviewed products. Decade buckets are fast and coarse: Prime uses 3 buckets, MUBI uses 16, Criterion uses one per decade. Ranges are precise but slower: JustWatch, IMDb, Trakt, TMDb, and Plex. Letterboxd and Reelgood also use drill-down pages, where a decade is a place and a year is a place. That is good for browsing and landing pages but awkward to combine with other filters.

Placement follows catalogue breadth in this sample. Cross-service catalogues promote year (JustWatch, Reelgood). Single-service apps omit it and rely on rows, collections, genres, and search instead (Netflix, Disney+, Apple TV). Prime Video keeps a coarse decade facet only inside Amazon search. A cross-service catalogue should treat year as a primary axis, not an advanced setting.

## 2. Simple by default, advanced on request

- Progressive disclosure means showing the few important options first and deferring specialized ones. NN/g found it improves learnability, efficiency, and error rate, and that users understand a system better when the first screen prioritizes features. [NN/g](https://www.nngroup.com/articles/progressive-disclosure/)
- Order filter categories from general to specific. General filters at the top get attention. Specific ones stay available lower down. A year range and a rating threshold are general. Country and runtime are specific. [NN/g](https://www.nngroup.com/articles/filter-categories-values/)
- Horizontal filter bars break down past 6-8 filter types. Each option is hidden behind its own button, so users lose the overview of what the catalogue contains. 24% of benchmarked sites still use them. Keep 3-4 controls inline and put the rest behind one surface. [Baymard](https://baymard.com/research-articles/horizontal-filtering-sorting-design)
- On mobile, a tray overlay that keeps results and a pinned result count visible beats a separate filter screen. Use words such as "Filter" or "Refine", not a cryptic icon. [NN/g](https://www.nngroup.com/articles/mobile-faceted-search/)
- Batch filtering fits users who plan to set several criteria. Live filtering fits one fast criterion. Pick per surface, and do not refresh after every change when the user is still composing a query. [NN/g](https://www.nngroup.com/articles/applying-filters/)
- Always show an overview of applied filters. 28% of sites in Baymard's benchmark do not show one, and the mobile figure is 66%. That removes confirmation, slows removal, and loses context. [Baymard](https://baymard.com/research-articles/how-to-design-applied-filters), [mobile](https://baymard.com/research-articles/mobile-ux-ecommerce)
- A count badge alone is not an overview. "Filter (3)" forces users back into the panel to learn what the three are and to remove them. [Baymard](https://baymard.com/research-articles/how-to-design-applied-filters)
- Promote one to three high-value filters as shortcuts outside the panel. 61% of sites do not, and promoted filters help most on mobile, where every trip into the filter screen costs a step. [Baymard](https://baymard.com/research-articles/promoting-product-filters)
- Facet counts prevent dead ends. Baymard criticizes Amazon's rating filter because it shows no match counts, so users cannot predict the impact of a choice. Dynamic facets should prevent zero-result combinations. [Baymard](https://baymard.com/research-articles/5-essential-filters), [NN/g course outline](https://www.nngroup.com/contents/self-paced-courses/filters-and-sorting-the-complete-design-guide/)

## 3. Decade or range, not both

No reviewed product exposes decade and from/to as independent controls on the same surface. Each picks one model.

- Buckets only: Prime Video, MUBI, Criterion, and Letterboxd's decade pages.
- Range only: JustWatch, IMDb, TMDb, Plex. Trakt is the cleanest example because one `years` parameter accepts either `2016` or `2010-2019`. One dimension, one state. [Trakt](https://developer.trakt.tv/docs/filters)
- Drill-down only: Letterboxd and Reelgood make decade the parent and year the child. Navigating to a year replaces the decade scope, so the two never combine.

Combined bounds only make sense inside a range. A decade is a preset for `[start, start + 9]`. OpenBingeBoard currently ANDs `decade` and `yearFrom` in `app/server/queries.server.ts`. "2010s plus from 2015" silently becomes 2015-2019. "2010s plus from 2020" returns nothing. The user sees two chips for one idea, and one combination has no explainable meaning.

One model is enough if the control offers decade presets and custom bounds. Decade-only cannot express "the last five years" or "1995 to 2005". Range-only adds friction to the common decade query. Presets plus custom covers both.

## 4. Rating and score filters

- Consumer products use preset thresholds: Amazon "4 Stars & Up", JustWatch's Rating chip (IMDb scores), OpenBingeBoard's 9+/8+/7+/6+. Baymard's testing supports "and up" tiers because they let users isolate top-rated items while keeping enough choice. [Baymard](https://baymard.com/research-articles/5-essential-filters)
- Power tools use ranges or sliders: IMDb user-rating min/max, Trakt's 0-100 rating slider, TMDb `vote_average.gte/lte`, Plex critic and audience ranges. [IMDb](https://www.imdb.com/search/title/?user_rating=7.0,10), [Trakt roadmap](https://roadmap.trakt.tv/p/per-source-rating-sliders-in-smart-list-filter), [TMDb](https://developer.themoviedb.org/reference/discover-movie)
- Sliders live in power surfaces, not consumer browse bars. Trakt's advanced filter has a rating slider. JustWatch and Amazon use threshold controls. Baymard says dual-handle sliders work for price when paired with text inputs. A four-tier IMDb filter does not need that complexity. [Baymard](https://baymard.com/blog/ecommerce-filter-ui)
- Show rating next to year. JustWatch puts Release year and Rating in the same chip bar. Amazon stacks Customer Reviews and Decade in the same rail. Trakt groups both in advanced filters. Do not put one inline and the other three levels deep.
- Use one scale and name it. If the source is IMDb, the label is "IMDb", not "Rating". A second scale needs a second label.

## 5. Active filter visibility

- Chips should name the dimension when the value is ambiguous: "Released 2010-2019", "IMDb 8+", "Stream", "Genre: Drama". Baymard recommends "Price: $100-$200" style labels for exactly this reason. [Baymard](https://baymard.com/research-articles/how-to-design-applied-filters)
- Count dimensions, not bounds. One year range is one filter, not two.
- Put Clear all at the end of the chip row, and a Reset inside the panel. Do not add a second Clear in the toolbar.
- Keep sort out of filters. Filtering narrows the set, sorting reorders it. A sort change should not create a chip or inflate the count. [Baymard](https://baymard.com/blog/ecommerce-filter-ui)
- Keep search out of the filter count. Search has its own clear control in the input.
- Collapse access, genre, rating, and the full provider checklist. Keep kind, the Services summary, year, and search visible. For a catalogue that spans a century, year is a primary dimension.

## 6. Mobile

- Use a labeled "Filters" button with a count, not a bare funnel icon. NN/g's tray study found words beat cryptic symbols. [NN/g](https://www.nngroup.com/articles/mobile-faceted-search/)
- Use a bottom sheet or tray, not a desktop popover anchored to a wrapping toolbar. The popover can overflow and it covers the results the user is filtering.
- Keep the result count visible while the sheet is open. NN/g's tray pattern keeps results and counts in view, which avoids pogo-sticking between filters and results.
- Use a sticky header with "Filters" and Clear all, and a sticky footer with "Show N results". The footer is both the commit point and the feedback.
- Batch edits inside the sheet. Update a draft and a live count, then apply on the footer button. Inline one-tap controls can apply live. [NN/g](https://www.nngroup.com/articles/applying-filters/)
- Keep sort in the sheet on mobile, but label it as sort and place it after the filters.

## Design implications for OpenBingeBoard

1. Replace Decade and From year with one Released range. Highest impact. State is `{ from, to }`. Presets set both bounds. "Custom range" reveals two year inputs. This removes impossible combinations and gives one chip and one count. The collapsed state is one readable line, "Released: Any year" or "Released: 2010-2019". That is simpler than two selects with overlapping meanings. It follows Trakt's single years field, JustWatch's from/until range, and the decade presets used by MUBI and Prime. [Trakt](https://developer.trakt.tv/docs/filters), [JustWatch](https://www.justwatch.com/us/movies?release_year_from=2010&release_year_until=2019), [MUBI](https://mubi.com/en/films?view_format=list)
2. Promote Released into the toolbar and collapse genre, access, and rating into Filters. Toolbar: search, kind, Services, Released, Filters (n), sort, Save. This keeps six controls after search and makes the one dimension that matters for a century-deep catalogue visible. Baymard's 6-8 control limit supports this, and a cross-service catalogue should expose year where Netflix, Disney+, and Apple TV can rely on curation. [Baymard](https://baymard.com/research-articles/horizontal-filtering-sorting-design), [Netflix](https://help.netflix.com/en/node/47765)
3. Merge "My services" and "All services" into one Services control. Put My services as a pinned shortcut at the top of the provider panel. This removes a duplicate control and follows Polaris shortcut filters and Baymard's promoted-filter guidance. [Polaris](https://polaris.shopify.com/components/filters), [Baymard](https://baymard.com/research-articles/promoting-product-filters)
4. Keep rating as four preset tiers in the same group as Released. No slider. Put it directly below Released in the Filters panel. Amazon's "4 Stars & Up" and Baymard's research both support thresholds over ranges for a consumer catalogue. [Amazon](https://www.amazon.com/Prime-Video-Documentary-Movies-TV/s?page=3&rh=n%3A2858778011%2Cp_n_theme_browse-bin%3A2650367011), [Baymard](https://baymard.com/research-articles/5-essential-filters)
5. Make the mobile filter a bottom sheet (`side="bottom"`) with a sticky "Show N results" footer. The repo already has `app/components/ui/sheet.tsx`. Label the trigger "Filters" and show the count. Batch edits inside. Apply live only for inline controls. [NN/g tray](https://www.nngroup.com/articles/mobile-faceted-search/), [NN/g batch](https://www.nngroup.com/articles/applying-filters/)
6. Show labeled chips for every applied filter, with Clear all at the end. Count dimensions only. Remove the toolbar X or Clear when the chip row is visible. Exclude sort and search from the filter count. Call the surface Filters everywhere. The current trigger says Filters and the panel title says Refine. [Baymard](https://baymard.com/research-articles/how-to-design-applied-filters)
7. Separate sort from filters in state and UI. Sort is a view preference. It should not appear in `hasActiveFilters`, `activeFilterCount`, or the chip row. The current code counts it in `activeFilterCount` and `hasActiveFilters` but not in `advancedCount`, so the badge and the Clear control disagree. [Baymard](https://baymard.com/blog/ecommerce-filter-ui)
8. Show total matches in the filter panel and on year presets when the query cost is low. `result.total` already exists in `app/routes/home.tsx`. If per-preset counts are too costly, show the total in the sheet footer and warn on ranges that return zero. [Baymard counts](https://baymard.com/research-articles/5-essential-filters)
9. Fix the clear semantics. "Clear filters" clears genre, year, access, rating, and providers. It preserves `q`, `kind`, and `sort`. Search keeps its own X. "Reset all" inside the panel can clear everything. This follows the applied-filter overview pattern and keeps a search from being destroyed by a filter reset. [Baymard](https://baymard.com/research-articles/how-to-design-applied-filters)

### Year model recommendation

Use one dimension and one state:

```ts
type YearRange = { from: number | null; to: number | null };
```

- Presets: Any year, 2020s, 2010s, 2000s, 1990s, 1980s, 1970s, 1960s, Before 1960, Custom range. A preset writes both bounds. The 2020s preset writes `[2020, 2029]`. A past decade writes `[2010, 2019]`.
- Custom range: two numeric inputs, inclusive. Validate `from <= to`. Swap on blur or show an inline error. Do not navigate while the range is invalid.
- Query: `t.year >= from` and `t.year <= to` in `app/server/queries.server.ts`. This composes with every other filter and keeps the SQL simple.
- URL: `from` and `to`. Parse a legacy `decade` into `[decade, decade + 9]` once. If a legacy URL has both `decade` and `from`, intersect them once and emit one range. Drop the separate `decade` parameter after migration.
- Chip: "Released 2010-2019", "Released 2015-now", "Released before 1970". One chip, one count.
- Why not decade only: it cannot express "the last five years" or "1995 to 2005".
- Why not from-only: it cannot express "90s only", which is a common era query. The current control fails that case.
- Why not two controls: they produce contradictory state and duplicate chips. The current code already does this.
- Why not a slider: a slider spans 100+ years, needs fine-grained selection, and is imprecise on mobile. Presets plus numeric inputs are faster and more predictable. Baymard's slider guidance pairs a slider with text inputs because a slider alone is imprecise. A year picker has the same precision problem with 100+ values. [Baymard](https://baymard.com/blog/ecommerce-filter-ui)
