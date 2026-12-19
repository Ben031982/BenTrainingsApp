// Progress photos: open a picked file, line it up in a 3:4 frame, make the small copy, convert for the photo backup.
export const PHOTO_W = 1200;
export const PHOTO_H = 1600;
const QUALITY = 0.82;
/** Longest side of the working copy: sharp enough for the result, light enough to move with the finger. */
const WORK_MAX = 2400;
/** Where shoulders and waistband belong, as a part of the frame's height. */
export const LINES = { shoulders: 0.26, waistband: 0.62 };
export const ZOOM = { min: 0.5, max: 3 };

function canvasOf(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.round(w);
  c.height = Math.round(h);
  return c;
}

/** Reads a picked photo into a canvas; the browser applies the camera's rotation. */
export async function openImage(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    // not img.decode(): it waits for the page to be drawn and hangs while the app is in the background
    await new Promise((ok, fail) => {
      img.onload = ok;
      img.onerror = () => fail(new Error('Bildformat nicht lesbar'));
      img.src = url;
    });
    const s = Math.min(1, WORK_MAX / Math.max(img.naturalWidth, img.naturalHeight));
    const c = canvasOf(img.naturalWidth * s, img.naturalHeight * s);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Draws src into the frame. t: offset of its centre as a part of the frame (x, y) and zoom (1 = fills the frame). */
export function paint(ctx, w, h, src, t) {
  const s = Math.max(w / src.width, h / src.height) * t.z;
  ctx.fillStyle = '#131518';
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, w / 2 + t.x * w - (src.width * s) / 2, h / 2 + t.y * h - (src.height * s) / 2, src.width * s, src.height * s);
}

/** Moves the photo, but never completely out of the frame. */
export function moved(t, dx, dy) {
  const lim = (v) => Math.max(-t.z * 0.7, Math.min(t.z * 0.7, v));
  return { ...t, x: lim(t.x + dx), y: lim(t.y + dy) };
}
/** Zooms to z; the point (mx, my), measured from the middle of the frame, stays where it is. */
export function zoomed(t, z, mx = 0, my = 0) {
  const to = Math.max(ZOOM.min, Math.min(ZOOM.max, z));
  const k = to / t.z;
  return moved({ x: mx + (t.x - mx) * k, y: my + (t.y - my) * k, z: to }, 0, 0);
}

/** The lined-up photo as a small JPEG (ArrayBuffer). */
export async function makeCopy(src, t) {
  const c = canvasOf(PHOTO_W, PHOTO_H);
  paint(c.getContext('2d'), PHOTO_W, PHOTO_H, src, t);
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', QUALITY));
  if (!blob) throw new Error('Foto konnte nicht verkleinert werden');
  return blob.arrayBuffer();
}

/** Day a JPEG was taken (EXIF DateTimeOriginal) as YYYY-MM-DD, or null when the file does not say. */
export function exifDate(buf) {
  try {
    const v = new DataView(buf);
    if (v.getUint16(0) !== 0xffd8) return null;
    for (let p = 2; p + 4 < v.byteLength;) {
      const marker = v.getUint16(p);
      if ((marker & 0xff00) !== 0xff00 || marker === 0xffda) return null;
      if (marker === 0xffe1 && v.getUint32(p + 4) === 0x45786966) return tiffDate(v, p + 10);
      p += 2 + v.getUint16(p + 2);
    }
  } catch { /* damaged header: no date */ }
  return null;
}
function tiffDate(v, at) {
  const le = v.getUint16(at) === 0x4949;
  const find = (dir, tag) => {
    const n = v.getUint16(dir, le);
    for (let i = 0; i < n; i++) if (v.getUint16(dir + 2 + i * 12, le) === tag) return v.getUint32(dir + 10 + i * 12, le);
    return null;
  };
  const sub = find(at + v.getUint32(at + 4, le), 0x8769);
  const pos = sub == null ? null : find(at + sub, 0x9003);
  if (pos == null) return null;
  let s = '';
  for (let i = 0; i < 10; i++) s += String.fromCharCode(v.getUint8(at + pos + i));
  return /^\d{4}:\d{2}:\d{2}$/.test(s) ? s.replaceAll(':', '-') : null;
}

const PREFIX = 'data:image/jpeg;base64,';
export function toDataUrl(buf) {
  const b = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return PREFIX + btoa(s);
}
export function fromDataUrl(url) {
  const s = atob(url.slice(PREFIX.length));
  const b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  return b.buffer;
}
