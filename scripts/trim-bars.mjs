// Some photos in the album were saved with plain bars down both sides (or top and bottom) to pad them
// to a landscape shape. This cuts matching bars off, and leaves every other photo untouched.
import sharp from "sharp";

const MIN_BAR = 0.05; // ignore anything narrower than 5% of the photo
const MAX_UNEVEN = 0.02; // padding is centred, so both bars must match to within 2%. A pale sky won't.
const EDGE = 2; // also shave the soft pixels where the photo meets the bar

const isPadding = (a, b, size) => Math.min(a, b) > size * MIN_BAR && Math.abs(a - b) <= size * MAX_UNEVEN;

export async function trimBars(buffer) {
  const { width, height } = await sharp(buffer).metadata();
  const { info } = await sharp(buffer).trim({ threshold: 12 }).toBuffer({ resolveWithObject: true });
  const left = -(info.trimOffsetLeft ?? 0), top = -(info.trimOffsetTop ?? 0);
  const right = width - info.width - left, bottom = height - info.height - top;

  if (isPadding(left, right, width)) {
    return sharp(buffer).extract({ left: left + EDGE, top: 0, width: info.width - 2 * EDGE, height }).toBuffer();
  }
  if (isPadding(top, bottom, height)) {
    return sharp(buffer).extract({ left: 0, top: top + EDGE, width, height: info.height - 2 * EDGE }).toBuffer();
  }
  return buffer;
}
