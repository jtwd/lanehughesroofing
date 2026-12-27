# Lane Hughes Roofing website: project notes

A one-page static site for Lane Hughes Roofing, a traditional roofing and leadwork business in Devizes, Wiltshire. James (the developer) builds and runs it. Lane is the client: a roofer, not technical, on an iPhone. Anything Lane has to do must work from his phone with no technical steps.

This repo is **public**. Never commit the album link, the sheet URL, email addresses, or credentials.

## Stack

- `index.html`: the whole site, plus `css/style.css`, a self-hosted Vollkorn font, and AVIF/WebP images with srcset.
- `privacy/index.html` and `404.html`: plain text pages with their own copy of the header and footer, so change those in all three files. They use root-relative links (`/css/…`) because GitHub Pages serves `404.html` at any path. Update the privacy notice whenever the form, its provider, the hosting or any tracking changes.
- `js/enquiry.js`: sends the contact form to Formspree with fetch and shows a thank-you message, or the phone number if sending fails.
- `js/gallery.js`: the enlarged view (lightbox). It's a native `<dialog>` with prev/next buttons, arrow keys, swipe and Escape. It clones the thumbnail's `<picture>` with `sizes="100vw"`. Without JS, each thumbnail is a plain link to its largest image.
- `js/testimonials.js`: turns the testimonials below the featured one into a carousel, one at a time (native scroll snapping plus prev/next buttons, no autoplay). It works on the markup the sheet sync generates. Without JS, they're all listed.
- `js/analytics.js`: loads Cloudflare Web Analytics on all three pages, unless the visitor has opted out or their browser sends Global Privacy Control. It also adds the opt-out button to the privacy notice. The site is set up by hand in the Cloudflare dashboard, because the DNS isn't proxied. Cloudflare can't count clicks or form sends; Formspree shows enquiry numbers.
- No framework. `npm` is only used for `sharp`, which the gallery sync uses.
- Layout: content width `--wrap: 86.25rem` (1380px). The hero image bleeds to the edge above 1380px and stops growing at `--hero-cap: 105rem` (1680px).
- There's no sticky call bar on phones. James had it removed because it got in the way. The routes to a quote are the hero buttons, the button under the gallery and, from 60em up, the nav link.
- Gallery grid: photos are cropped to 4:3 in CSS, and the full photo shows in the lightbox. The `:has()` rules in `css/style.css` widen the first few photos so the last row is always full, however many photos Lane has in the album.

## Hosting and deploy

- **GitHub Pages**, from repo `jtwd/lanehughesroofing`. The default branch is **`master`**, not main.
- **Workflow:** `.github/workflows/site.yml` runs on push to master, nightly at 03:00 UTC, and on manual *Run workflow*. It:
  1. syncs the gallery, then the testimonials (both `continue-on-error`);
  2. commits changed content as github-actions[bot];
  3. runs `npm run build`, which copies the site into `_site/`;
  4. deploys to Pages.

  If either sync fails, the site still deploys with the existing content, and a final step marks the run as failed.
- **Pulling first:** the bot commits to master, so run `git pull` before working.
- **New top-level files:** add them to the list in `scripts/build-site.mjs`, or they won't be deployed.
- **Repo secrets:** `ALBUM_URL` (the iCloud shared album link) and `SHEET_CSV_URL` (the Google Sheet published as CSV).
- **Flaky deploys:** a deploy that fails with "No artifacts named github-pages" is a transient fault. Re-run it with `gh run rerun --failed <id>`.

## Domain, DNS and email

- **Domain:** `lanehughesroofing.com` is registered through GoDaddy (Wild West Domains), in James's account, and renews in October 2027. Moving the registration to Cloudflare is optional.
- **DNS:** hosted on **Cloudflare** (nameservers dion/olga.ns.cloudflare.com). Every record is **DNS only** (grey cloud), not proxied, because GitHub Pages issues its own certificate:
  - the apex has four A records (185.199.108–111.153) and four AAAA records (2606:50c0:8000–8003::153);
  - `www` is a CNAME to `jtwd.github.io` (Pages redirects www to the apex);
  - `_github-pages-challenge-jtwd` is a TXT record that verifies the domain with GitHub;
  - `_dmarc` is `v=DMARC1; p=none`.
- **HTTPS:** enforced in the Pages settings.
- **Email:** Cloudflare Email Routing forwards `lane@lanehughesroofing.com` to Lane's iCloud. No mailbox is hosted for the domain. Cloudflare adds its own MX/SPF/DKIM records when routing is enabled.
- **Old host:** hostinguk.net (old server 217.194.210.33). The site has moved off it, so the hosting plan can be cancelled.
- **Checking DNS from James's machine:** his network intercepts plain DNS on port 53, and answers can be stale or faked. Check with DNS over HTTPS instead, e.g. `curl -s 'https://dns.google/resolve?name=lanehughesroofing.com&type=A'` or `cloudflare-dns.com/dns-query` with `accept: application/dns-json`. To test the site, use `curl --resolve lanehughesroofing.com:443:185.199.108.153 https://lanehughesroofing.com/`. Don't trust `dig`, `getent` or the browser on that network.

## Contact form

- **Formspree** form `xaeozoaa`. `index.html` posts to `https://formspree.io/f/xaeozoaa` with `Accept: application/json`.
- **Fields:** name, phone, email (optional; Formspree uses it as the reply-to), location, job type, message, a hidden `_subject`, and the `_gotcha` honeypot.
- **Where enquiries go:** the recipient is set in the Formspree dashboard (form Settings → Target email). The address has to be added under Linked Emails first, and the owner of that address must confirm it.

## Gallery (Lane edits via an iCloud shared album)

- **Script:** `scripts/sync-gallery.mjs` reads the public shared album through iCloud's **undocumented** CloudKit endpoints, the ones the iCloud Photos website uses:
  1. `POST ckdatabasews.icloud.com/.../public/records/resolve` with the album's short GUID. This returns an `anonymousPublicAccess` token, the partition, the zone and the share participants.
  2. `.../shared/records/query` with recordType `CPLAssetAndMasterByAssetDateWithoutHiddenOrDeleted`, paged by continuationMarker.
  3. `.../shared/records/lookup` for the **`CPLPost`** records. Each one is named after the photo's `assetBatchId`. **Captions are stored on the post, not on the photo.**
- **Contributor filter:** the album's public link allows anyone to add photos. Only photos added by the owner or an invited member with ACCEPTED status are published. Never remove this filter.
- **Image source:** sharp can't decode HEIC, so the script picks the JPEG render (edited first, then full-res), then the original, then the medium-res render.
- **Padding:** some album photos were saved with plain bars down the sides. `scripts/trim-bars.mjs` cuts off matching bars and leaves other photos alone.
- **Output:**
  - `img/gallery/<slug>-{480,960,1600}.{avif,webp}`;
  - the manifest `gallery/gallery.json`;
  - the markup between `<!-- gallery:start -->` / `<!-- gallery:end -->`.

  Newest photos come first. The caption becomes the alt text, with "Roofing work by Lane Hughes" as the fallback.
- **Re-rendering:** a photo is re-rendered if it's new, its checksum changed, or its stored `v` differs from `RENDER_VERSION`. Bump `RENDER_VERSION` whenever the set of generated files changes.
- **Fail-safe:** if the album can't be read, is empty, or has no readable members, the script exits non-zero and changes nothing.
- **Local run:** `ALBUM_URL=... npm run sync-gallery`.

## Testimonials (Lane edits via a Google Sheet)

- **Script:** `scripts/sync-testimonials.mjs` reads the sheet's published CSV with an RFC 4180 parser and regenerates the markup between `<!-- testimonials:start -->` / `<!-- testimonials:end -->`. That covers the hero pull-quote and the testimonial list.
- **Columns:** Name, Testimonial, Headline, Show, Hero.
  - Header names are case-insensitive, and anything in brackets is ignored, so "Hero (1 only)" works.
  - These values all count as ticked: true, yes, y, x, 1, ✓ (and similar).
- **Choosing the hero:** the first row with Hero ticked, or else the first shown row. If the hero row has no Headline, its first sentence is used.
- **Fail-safe:** the step is skipped if `SHEET_CSV_URL` is unset. It also fails safe, changing nothing, if the response isn't CSV or no rows are shown.
- **Local run:** `SHEET_CSV_URL=... npm run sync-testimonials`.

## Content and SEO

- **Voice:** the copy is in the third person ("Lane …"). Keep it that way.
- **Metadata:** meta description, Open Graph/Twitter tags, and `RoofingContractor` JSON-LD in `index.html`.
- **Other files:** `sitemap.xml` and `robots.txt`.
- **Phone:** 01380 609380.

## Working rules agreed with James

- **Pushing:** push or deploy to master only when James says so.
- **Accounts:** James logs in to Cloudflare, GoDaddy, Formspree and Apple/Google himself. Walk him through those changes step by step, slowly, rather than asking for API tokens. If a token is ever needed, it goes in an environment variable, never in chat.
- **Lane-facing instructions:** keep them phone-friendly and jargon-free.
