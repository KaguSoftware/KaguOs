#!/usr/bin/env node
/**
 * Generates the app's icon assets from the brand source.
 *
 *   node scripts/make-icons.cjs
 *
 * Source: ../brand/kagu-logo-source.png (white/grey bird on pure black).
 * Uses the web app's copy of sharp (../node_modules/sharp) so the mobile
 * package doesn't need its own.
 *
 * Outputs (in assets/):
 *   icon.png               1024², black background, NO alpha (App Store rejects alpha)
 *   adaptive-icon.png      1024², transparent, mark inside the ~66% Android safe zone
 *   splash-icon.png        the mark on transparent (sized by the splash plugin)
 *   notification-icon.png  96², white silhouette on transparent (Android needs monochrome)
 */
const path = require("path");
const sharp = require(path.resolve(__dirname, "../../node_modules/sharp"));

const SRC = path.resolve(__dirname, "../../brand/kagu-logo-source.png");
const OUT = path.resolve(__dirname, "../assets");

/**
 * The mark, cropped to its bounding box, with black keyed out to transparency.
 * Alpha comes from luminance (anything at or above GREY_FLOOR is fully opaque),
 * and colour is un-premultiplied so antialiased edges keep the right tone.
 * `silhouette` makes every visible pixel white (for the notification icon).
 */
async function keyedMark({ silhouette = false } = {}) {
  const trimmed = await sharp(SRC).trim({ background: "#000000", threshold: 20 }).toBuffer();
  const { data, info } = await sharp(trimmed).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const GREY_FLOOR = silhouette ? 90 : 150; // the grey wing is ~153
  const out = Buffer.alloc(info.width * info.height * 4);
  for (let i = 0, j = 0; i < data.length; i += 3, j += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const lum = Math.max(r, g, b);
    const a = Math.min(1, lum / GREY_FLOOR);
    if (silhouette) {
      out[j] = out[j + 1] = out[j + 2] = 255;
    } else {
      out[j] = a ? Math.min(255, Math.round(r / a)) : 0;
      out[j + 1] = a ? Math.min(255, Math.round(g / a)) : 0;
      out[j + 2] = a ? Math.min(255, Math.round(b / a)) : 0;
    }
    out[j + 3] = Math.round(a * 255);
  }
  return sharp(out, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer();
}

/** Centre `mark` on a size² canvas, scaled so its longest side is `fraction` of the canvas. */
async function place(mark, size, fraction, background) {
  const inner = Math.round(size * fraction);
  const resized = await sharp(mark).resize(inner, inner, { fit: "inside" }).toBuffer();
  return sharp({ create: { width: size, height: size, channels: 4, background } })
    .composite([{ input: resized, gravity: "center" }]);
}

const CLEAR = { r: 0, g: 0, b: 0, alpha: 0 };
const BLACK = { r: 0, g: 0, b: 0, alpha: 1 };

(async () => {
  const mark = await keyedMark();
  const white = await keyedMark({ silhouette: true });

  // iOS icon: opaque black square, mark at ~70% width. Flatten + removeAlpha = no alpha channel.
  await (await place(mark, 1024, 0.7, BLACK)).flatten({ background: "#000000" }).removeAlpha()
    .png().toFile(path.join(OUT, "icon.png"));

  // Android adaptive foreground: the launcher masks to a circle/squircle showing the
  // inner circle (66dp of 108dp ≈ 61% diameter). The wide mark's far corners sit at
  // ~0.56× its width from centre, so 52% keeps them inside that circle.
  await (await place(mark, 1024, 0.52, CLEAR)).png().toFile(path.join(OUT, "adaptive-icon.png"));

  // Splash: the mark alone, with a little padding.
  await (await place(mark, 1024, 0.9, CLEAR)).png().toFile(path.join(OUT, "splash-icon.png"));

  // Notification: monochrome white, small padding so it doesn't touch the status bar edges.
  await (await place(white, 96, 0.85, CLEAR)).png().toFile(path.join(OUT, "notification-icon.png"));

  console.log("Icons written to", OUT);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
