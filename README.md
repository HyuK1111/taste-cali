# Taste Cali

The public December 2026 agenda, in English.

## Preparing an approved update

The published site remains a single agenda. `agenda-data.json` is the approved public extract. Keep private editorial sheets, participant details and coordination notes out of this repository.

After an approved data or presentation change, run these commands from the repository root:

```sh
npm ci --ignore-scripts
npm run build:seo
npm run test:seo
git diff --check
```

Commit the regenerated `index.html` and `sitemap.xml` with the approved change. The build uses the app's existing eligibility, concrete class dates, expiry, chronology and action functions. Each Calendar link belongs to its own occurrence. The browser still refreshes the public extract and removes ended activities while it is open. Initial static HTML reflects the last build; regenerate it for every publication.

For a local review, `npm run preview:seo` generates a deliberately `noindex` version. Run the production build again before committing a publication candidate. Release tests reject a review build.

`seo.config.json` holds the approved English search/share copy and the current final URL. `tastecali.com` presently redirects to GitHub Pages, so the canonical and the single sitemap URL use that destination. Direct custom-domain hosting needs a separate coordinated domain change; this build does not change DNS or Pages settings. A project-level `robots.txt` is not added because crawlers read it at the host root.

The structured data describe the site and its agenda. This release does not create individual event pages or claim eligibility for Google's single-event rich results. Search Console verification/submission is separate.

Push a work branch and open a pull request. José performs the merge to `main` manually.
