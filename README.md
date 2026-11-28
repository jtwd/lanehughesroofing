# Lane Hughes Roofing Website

Website for Lane Hughes Roofing, a traditional roofing and leadwork specialist based in Devizes, serving the Wiltshire area.

## Gallery

The gallery is fed from an iCloud Photos shared album ("Lane Hughes Roofing - website").

- **To add a photo:** in Photos, open it, tap Share, then *Add to Shared Album* and pick the website album. Add a caption (swipe up on the photo, *Add a Caption*) to describe the job; it becomes the image's alt text.
- **To remove a photo:** delete it from the shared album.
- Only photos added by you or people you invited (who accepted) are published. Anything added by someone else through the public link is ignored.
- Changes go live overnight. To publish straight away, open the repo's **Actions** tab (works in the GitHub mobile app), choose *Sync gallery and deploy*, then *Run workflow*.

How it works: `.github/workflows/site.yml` runs `scripts/sync-gallery.mjs` nightly. It reads the album's public link (repo secret `ALBUM_URL`), makes AVIF/WebP sizes in `img/gallery/`, regenerates the markup between the `gallery:start`/`gallery:end` markers in `index.html`, commits the result and deploys to GitHub Pages. If iCloud can't be read, the gallery is left unchanged and the run is marked as failed.

Local run: `npm install`, then `ALBUM_URL="https://photos.icloud.com/shared/album/…" npm run sync-gallery`.
