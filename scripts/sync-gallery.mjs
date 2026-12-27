// Syncs the website gallery with an iCloud Photos shared album.
//
// Usage: ALBUM_URL="https://photos.icloud.com/shared/album/<id>" node scripts/sync-gallery.mjs
//
// - Photos added to the album are downloaded once and turned into AVIF/WebP sizes in img/gallery/.
// - Photos removed from the album have their files deleted.
// - A photo's caption (typed when posting it to the shared album) becomes its alt text.
// - Only photos added by the album owner or invited members who accepted are published.
// - The gallery markup in index.html between the gallery:start/end markers is regenerated.
// - gallery/gallery.json records what is published, so unchanged photos are never re-downloaded.
//
// Safety: if the album can't be read, or comes back empty, nothing is changed and the script exits
// non-zero, so a broken Apple endpoint can never wipe the live gallery.
//
// The iCloud endpoints used here are the ones the iCloud Photos website uses for public shared albums.
// They are not a documented Apple API and may change.

import { readFile, writeFile, mkdir, rm, readdir } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { trimBars } from "./trim-bars.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const IMG_DIR = path.join(ROOT, "img/gallery");
const MANIFEST = path.join(ROOT, "gallery/gallery.json");
const INDEX = path.join(ROOT, "index.html");
const WIDTHS = [480, 960, 1600]; // 1600 is for the enlarged (lightbox) view
// Bump when the set of generated files changes, so existing photos are re-rendered once.
const RENDER_VERSION = 3;
const DEFAULT_ALT = "Roofing work by Lane Hughes";
const START = "<!-- gallery:start -->";
const END = "<!-- gallery:end -->";
const CK = "https://ckdatabasews.icloud.com/database/1/com.apple.photos.cloud/production";
const HEADERS = { "content-type": "text/plain", origin: "https://photos.icloud.com" };

function albumIdFromUrl(url) {
  const m = /\/shared\/album\/([A-Za-z0-9_-]+)/.exec(url ?? "");
  if (!m) throw new Error("ALBUM_URL must look like https://photos.icloud.com/shared/album/<id>");
  return m[1];
}

async function postJson(url, body) {
  const res = await fetch(url, { method: "POST", headers: HEADERS, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} from ${new URL(url).pathname}`);
  return res.json();
}

async function fetchAlbum(albumId) {
  const resolved = await postJson(`${CK}/public/records/resolve?remapEnums=true`, {
    shortGUIDs: [{ value: albumId }],
  });
  const r = resolved.results?.[0];
  if (!r?.anonymousPublicAccess) {
    throw new Error(`Album not found or not public (${r?.serverErrorCode ?? "no result"}). Check "Public Website" is on and the link is current.`);
  }
  // Only publish photos added by the album owner or people who accepted an invite. The public link
  // may allow anyone to add photos, and those must never reach the website.
  const contributors = new Set(
    [r.share?.owner, ...(r.share?.participants ?? [])]
      .filter((p) => p && (p.type === "OWNER" || p.acceptanceStatus === "ACCEPTED"))
      .map((p) => p.userIdentity?.userRecordName)
      .filter(Boolean),
  );
  if (contributors.size === 0) throw new Error("Could not read the album's members; refusing to publish unvetted photos.");

  const { token, databasePartition } = r.anonymousPublicAccess;
  const qs = new URLSearchParams({ remapEnums: "true", publicAccessAuthToken: token });
  const base = `${databasePartition}/database/1/com.apple.photos.cloud/production/shared/records`;
  const url = `${base}/query?${qs}`;

  const records = [];
  let continuationMarker;
  do {
    const page = await postJson(url, {
      query: {
        recordType: "CPLAssetAndMasterByAssetDateWithoutHiddenOrDeleted",
        filterBy: [{ fieldName: "direction", comparator: "EQUALS", fieldValue: { value: "ASCENDING", type: "STRING" } }],
      },
      zoneID: r.zoneID,
      resultsLimit: 200,
      ...(continuationMarker ? { continuationMarker } : {}),
    });
    records.push(...(page.records ?? []));
    continuationMarker = page.continuationMarker;
  } while (continuationMarker);

  const masters = new Map(records.filter((x) => x.recordType === "CPLMaster").map((x) => [x.recordName, x]));
  const photos = [];
  for (const asset of records.filter((x) => x.recordType === "CPLAsset")) {
    const master = masters.get(asset.fields.masterRef?.value?.recordName);
    if (!master) continue;
    const addedBy = asset.created?.userRecordName;
    if (!contributors.has(addedBy)) {
      console.warn(`Skipping ${asset.recordName}: added by someone who isn't an album member (${addedBy ?? "unknown"})`);
      continue;
    }
    const source = pickSource(asset, master);
    if (!source) {
      console.warn(`Skipping ${asset.recordName}: video, or no format this script can read`);
      continue;
    }
    photos.push({
      id: asset.recordName,
      batch: asset.fields.assetBatchId?.value,
      added: asset.fields.addedDate?.value ?? asset.fields.assetDate?.value ?? 0,
      caption: decodeCaption(asset.fields),
      ...source,
    });
  }

  // In shared albums, the caption typed when posting is stored on a separate "post" record, whose
  // name is the photo's assetBatchId. Photos posted together share one post, and so one caption.
  const captions = await fetchPostCaptions(`${base}/lookup?${qs}`, r.zoneID, photos.map((p) => p.batch));
  for (const p of photos) p.caption = captions.get(p.batch) || p.caption;
  // Newest additions first.
  return photos.sort((a, b) => b.added - a.added);
}

async function fetchPostCaptions(url, zoneID, batchIds) {
  const ids = [...new Set(batchIds.filter(Boolean))];
  const captions = new Map();
  try {
    for (let i = 0; i < ids.length; i += 200) {
      const res = await postJson(url, { records: ids.slice(i, i + 200).map((recordName) => ({ recordName })), zoneID });
      for (const rec of res.records ?? []) {
        const caption = rec.recordType === "CPLPost" ? rec.fields?.caption?.value?.trim() : "";
        if (caption) captions.set(rec.recordName, caption);
      }
    }
  } catch (err) {
    // Captions are nice to have: keep syncing photos (with their previous alt text) if this fails.
    console.warn(`Couldn't read captions: ${err.message}`);
  }
  return captions;
}

// Prefer the edited render (so crops and edits in Photos carry through), then a full-size JPEG,
// then the original if it's a format sharp can decode. iPhone HEIC originals always have a JPEG render.
function pickSource(asset, master) {
  const readable = /jpeg|jpg|png|webp|avif|tiff/i;
  const candidates = [
    [asset.fields, "resJPEGFullRes", "resJPEGFullFileType"],
    [master.fields, "resJPEGFullRes", "resJPEGFullFileType"],
    [master.fields, "resOriginalRes", "resOriginalFileType"],
    [master.fields, "resJPEGMedRes", "resJPEGMedFileType"],
  ];
  if (/movie|mpeg|video/i.test(master.fields.itemType?.value ?? "")) return null;
  for (const [fields, res, type] of candidates) {
    const v = fields[res]?.value;
    const t = fields[type]?.value ?? "public.jpeg";
    if (v?.downloadURL && readable.test(t)) {
      return { downloadURL: v.downloadURL.replace("${f}", "photo"), checksum: v.fileChecksum };
    }
  }
  return null;
}

// Captions arrive base64-encoded. Newer libraries wrap them in a binary plist; pull out the readable text.
function decodeCaption(fields) {
  const raw = fields.captionEnc?.value ?? fields.extendedDescEnc?.value;
  if (!raw) return "";
  const text = Buffer.from(raw, "base64").toString("utf8");
  const clean = text.startsWith("bplist")
    ? (text.match(/[\p{L}\p{N}][\p{L}\p{N}\p{P}\p{Zs}]{2,}/gu) ?? []).filter((s) => !/^(bplist|NS|\$)/.test(s)).join(" ")
    : text;
  return clean.replace(/\s+/g, " ").trim();
}

async function render(photo) {
  const res = await fetch(photo.downloadURL);
  if (!res.ok) throw new Error(`Download failed for ${photo.id}: ${res.status}`);
  const upright = await sharp(Buffer.from(await res.arrayBuffer())).rotate().toBuffer(); // apply EXIF orientation
  const input = sharp(await trimBars(upright));
  const { width, height } = await input.metadata();

  const slug = photo.id.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 12);
  const widths = [...new Set(WIDTHS.map((w) => Math.min(w, width)))];
  const files = [];
  for (const w of widths) {
    const resized = input.clone().resize({ width: w, withoutEnlargement: true });
    for (const [ext, opts] of [["avif", { quality: 55 }], ["webp", { quality: 78 }]]) {
      const name = `${slug}-${w}.${ext}`;
      await resized.clone()[ext](opts).toFile(path.join(IMG_DIR, name));
      files.push(name);
    }
  }
  const largest = widths.at(-1);
  return { v: RENDER_VERSION, slug, widths, width: largest, height: Math.round((height * largest) / width), files };
}

const esc = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

function galleryHtml(entries) {
  const sizes = "46vw"; // the widest a tile gets on desktop, and its usual width on phones
  const set = (e, ext) => e.widths.map((w) => `img/gallery/${e.slug}-${w}.${ext} ${w}w`).join(", ");
  // Each photo links to its largest size, so it can be opened on its own without JavaScript;
  // js/gallery.js turns these links into an enlarged view with previous/next.
  const items = entries.map((e) => {
    const big = e.widths.at(-1);
    return `        <li><a class="gallery__link" href="img/gallery/${e.slug}-${big}.webp"><picture><source type="image/avif" srcset="${set(e, "avif")}" sizes="${sizes}"><img src="img/gallery/${e.slug}-${big}.webp" srcset="${set(e, "webp")}" sizes="${sizes}" width="${e.width}" height="${e.height}" alt="${esc(e.alt)}" loading="lazy" decoding="async"></picture></a></li>`;
  });
  return `${START}\n      <ul class="gallery">\n${items.join("\n")}\n      </ul>\n      ${END}`;
}

async function main() {
  const albumId = albumIdFromUrl(process.env.ALBUM_URL);
  const photos = await fetchAlbum(albumId);
  if (photos.length === 0) throw new Error("Album returned no photos; leaving the gallery as it is.");

  await mkdir(IMG_DIR, { recursive: true });
  await mkdir(path.dirname(MANIFEST), { recursive: true });
  const old = JSON.parse(await readFile(MANIFEST, "utf8").catch(() => "[]"));
  const byId = new Map(old.map((e) => [e.id, e]));

  const entries = [];
  let added = 0;
  for (const p of photos) {
    let e = byId.get(p.id);
    if (!e || e.checksum !== p.checksum || e.v !== RENDER_VERSION) {
      console.log(`${e ? "Updating" : "Adding"} ${p.id}${p.caption ? ` — "${p.caption}"` : ""}`);
      e = { id: p.id, checksum: p.checksum, ...(await render(p)), alt: e?.alt }; // keep the old alt text in case there's no caption
      added++;
    }
    e.alt = p.caption || e.alt || DEFAULT_ALT;
    entries.push(e);
  }

  // Remove files for photos no longer in the album.
  const keep = new Set(entries.flatMap((e) => e.files));
  let removed = 0;
  for (const f of await readdir(IMG_DIR)) {
    if (!keep.has(f)) { await rm(path.join(IMG_DIR, f)); removed++; }
  }

  const html = await readFile(INDEX, "utf8");
  const a = html.indexOf(START), b = html.indexOf(END);
  if (a < 0 || b < 0) throw new Error(`index.html is missing the ${START} / ${END} markers`);
  await writeFile(INDEX, html.slice(0, a) + galleryHtml(entries) + html.slice(b + END.length));
  await writeFile(MANIFEST, JSON.stringify(entries, null, 2) + "\n");

  console.log(`Gallery: ${entries.length} photos (${added} new or changed, ${removed} old files removed).`);
}

main().catch((err) => {
  console.error(`Gallery sync failed: ${err.message}`);
  process.exit(1);
});
