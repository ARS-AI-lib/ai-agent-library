// Shrink a picked image to fit inline in an announcement doc (2026-12-02).
// Longest side <= 1280 px, re-encoded to JPEG (WebP when the browser can) at falling quality until it
// fits IMAGE_MAX_CHARS. Animated GIFs become their first frame. Returns a data: URL or throws.
import { IMAGE_MAX_CHARS } from './inbox';

const MAX_SIDE = 1280;
const loadImage = (file) => new Promise((resolve, reject) => {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
  img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('อ่านไฟล์รูปไม่ได้')); };
  img.src = url;
});

export async function shrinkImage(file) {
  if (!/^image\/(png|jpeg|webp|gif)$/.test(file?.type || '')) throw new Error('รองรับเฉพาะรูป png, jpg, webp หรือ gif');
  const img = await loadImage(file);
  let scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';   // transparent PNG -> white, since JPEG has no alpha
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    for (const q of [0.85, 0.72, 0.6, 0.48]) {
      let url = canvas.toDataURL('image/webp', q);
      if (!url.startsWith('data:image/webp')) url = canvas.toDataURL('image/jpeg', q);
      if (url.length <= IMAGE_MAX_CHARS) return url;
    }
    scale *= 0.7;
  }
  throw new Error('รูปใหญ่เกินไปแม้ย่อแล้ว — ลองใช้รูปที่เล็กลง');
}
