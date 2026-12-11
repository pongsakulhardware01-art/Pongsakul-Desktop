/**
 * Image clean-up before OCR (runs in the window, uses <canvas>).
 *  - Tesseract: grayscale, auto-contrast, scale so text is ~30 px high
 *    (small phone screenshots are enlarged ×2), PNG (lossless)
 *  - Typhoon: colour JPEG, longest side 1800 px (the size the model was trained on)
 */
function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("เปิดไฟล์ภาพไม่ได้ (รองรับ JPG, PNG, WEBP, BMP)"));
    img.src = src;
  });
}

export function fileToDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error("อ่านไฟล์ไม่ได้"));
    r.readAsDataURL(file);
  });
}

function canvasFor(img: HTMLImageElement, scale: number) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(img.naturalWidth * scale));
  c.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return { c, ctx };
}

/** Grayscale + stretch the darkest 1% to black and the lightest 1% to white. */
function grayscaleAutoContrast(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const hist = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 4) {
    const g = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000;
    d[i] = g;
    hist[g | 0]++;
  }
  const total = w * h;
  let lo = 0, hi = 255, acc = 0;
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc > total * 0.01) { lo = v; break; } }
  acc = 0;
  for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc > total * 0.01) { hi = v; break; } }
  const range = Math.max(1, hi - lo);
  for (let i = 0; i < d.length; i += 4) {
    const v = Math.max(0, Math.min(255, ((d[i] - lo) * 255) / range));
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  ctx.putImageData(img, 0, 0);
}

/**
 * Remove long straight lines (table borders, underlines). Table grid lines make
 * Tesseract skip whole tables; text strokes are much shorter than these runs.
 */
export function removeTableLines(d: Uint8ClampedArray, w: number, h: number, channels = 4) {
  const dark = 128;
  const minH = Math.max(60, Math.round(w * 0.12));
  const minV = Math.max(60, Math.round(h * 0.08));
  const kill = new Uint8Array(w * h);
  const px = (i: number) => d[i * channels];
  for (let y = 0; y < h; y++) {
    let run = 0;
    for (let x = 0; x <= w; x++) {
      if (x < w && px(y * w + x) < dark) run++;
      else { if (run >= minH) for (let k = x - run; k < x; k++) kill[y * w + k] = 1; run = 0; }
    }
  }
  for (let x = 0; x < w; x++) {
    let run = 0;
    for (let y = 0; y <= h; y++) {
      if (y < h && px(y * w + x) < dark) run++;
      else { if (run >= minV) for (let k = y - run; k < y; k++) kill[k * w + x] = 1; run = 0; }
    }
  }
  for (let i = 0; i < kill.length; i++) if (kill[i]) for (let c = 0; c < Math.min(3, channels); c++) d[i * channels + c] = 255;
}

export async function prepareForTesseract(dataUrl: string): Promise<Uint8Array> {
  const img = await loadImage(dataUrl);
  const longest = Math.max(img.naturalWidth, img.naturalHeight);
  let scale = 1;
  if (longest < 1400) scale = Math.min(2.5, 2000 / longest);
  else if (longest > 3200) scale = 3200 / longest;
  const { c, ctx } = canvasFor(img, scale);
  grayscaleAutoContrast(ctx, c.width, c.height);
  const px = ctx.getImageData(0, 0, c.width, c.height);
  removeTableLines(px.data, c.width, c.height, 4);
  ctx.putImageData(px, 0, 0);
  const blob: Blob = await new Promise((res) => c.toBlob((b) => res(b!), "image/png"));
  return new Uint8Array(await blob.arrayBuffer());
}

export async function prepareForTyphoon(dataUrl: string): Promise<string> {
  const img = await loadImage(dataUrl);
  const longest = Math.max(img.naturalWidth, img.naturalHeight);
  const scale = longest > 1800 ? 1800 / longest : 1;
  const { c } = canvasFor(img, scale);
  return c.toDataURL("image/jpeg", 0.92);
}
