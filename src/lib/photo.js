/* =========================================================
   Profile photos: whatever the student picks (a phone photo,
   a screenshot, their Chalkpad photo) becomes a 256 px square
   JPEG as a data: URL, about 20 KB, small enough to live on the
   profile itself (server/collections.js keeps it in
   profiles.avatar_photo). The middle of the picture is kept.
   ========================================================= */

const SIDE = 256;

/* Decoded by hand: the site's Content-Security-Policy doesn't let
   fetch() read data: URLs. */
function dataUrlToBlob(url) {
  const m = /^data:([^;,]+);base64,(.*)$/.exec(url);
  if (!m) throw new Error("That picture couldn't be opened. Try a JPG or PNG.");
  const bin = atob(m[2]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: m[1] });
}

/* A File, Blob or data: URL → "data:image/jpeg;base64,…" */
export async function squarePhoto(source) {
  const blob = typeof source === "string" ? dataUrlToBlob(source) : source;
  let bitmap;
  try {
    bitmap = await createImageBitmap(blob);
  } catch {
    throw new Error("That picture couldn't be opened. Try a JPG or PNG.");
  }
  const side = Math.min(bitmap.width, bitmap.height);
  /* Portraits keep the top of the head: the square starts a little above centre. */
  const sx = (bitmap.width - side) / 2;
  const sy = bitmap.height > bitmap.width ? Math.max(0, (bitmap.height - side) * 0.3) : (bitmap.height - side) / 2;
  const canvas = document.createElement("canvas");
  canvas.width = SIDE;
  canvas.height = SIDE;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, SIDE, SIDE);
  ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, SIDE, SIDE);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.85);
}
