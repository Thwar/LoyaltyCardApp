// Printable counter sign ("cartel"): a landscape letter sheet holding two
// half-letter signs side by side, with a dashed cut line between them.
// Drawn on a 300 dpi canvas in the browser and wrapped in a one-page PDF,
// so it needs no PDF library and prints at true size.

export type CounterSignInput = {
  businessName: string;
  logoSrc?: string | null; // business logo (shown in the top band instead of the name)
  cardColor: string;
  textColor?: string;
  totalSlots: number;
  reward: string;
  qrSrc: string; // data URL of the enrollment QR
  appleBadgeSrc: string;
  googleBadgeSrc: string;
  brandLogoSrc?: string | null; // "Tarjeta digital por SoyCasero" footer; omit to hide (white-label plans)
};

const DPI = 300;
const PAGE_W = 11 * DPI; // landscape letter
const PAGE_H = 8.5 * DPI;
const HALF_W = PAGE_W / 2;
const MARGIN = 0.3 * DPI; // inside each half: room for printer margins and cutting
const FONT = "Baloo, system-ui, sans-serif";

const loadImg = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("No se pudo cargar una imagen del cartel."));
    img.src = src;
  });

// Accent for text on white: the card color, unless it is too light to read.
function accentFor(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return "#2c3e50";
  const n = parseInt(m[1], 16);
  const lin = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const lum = 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return 1.05 / (lum + 0.05) < 3 ? "#2c3e50" : `#${m[1]}`;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number | number[]) {
  ctx.beginPath();
  // roundRect needs iOS 16+; older phones get square corners instead of an error.
  if (typeof ctx.roundRect === "function") ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

// Splits text into at most maxLines lines at the largest size (down to min) that fits maxW.
function fitLines(ctx: CanvasRenderingContext2D, text: string, weight: number, max: number, min: number, maxW: number, maxLines: number) {
  for (let size = max; ; size -= 2) {
    ctx.font = `${weight} ${size}px ${FONT}`;
    const lines: string[] = [];
    let line = "";
    for (const word of text.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (ctx.measureText(next).width <= maxW || !line) line = next;
      else (lines.push(line), (line = word));
    }
    if (line) lines.push(line);
    const fits = lines.length <= maxLines && lines.every((l) => ctx.measureText(l).width <= maxW);
    if (fits || size <= min) return { size, lines: lines.slice(0, maxLines) };
  }
}

type Block = { h: number; gapBefore: number; draw: (y: number) => void };

function drawSign(ctx: CanvasRenderingContext2D, ox: number, s: CounterSignInput, img: { logo?: HTMLImageElement; qr: HTMLImageElement; apple: HTMLImageElement; google: HTMLImageElement; brand?: HTMLImageElement }) {
  const x = ox + MARGIN, y0 = MARGIN, w = HALF_W - 2 * MARGIN, h = PAGE_H - 2 * MARGIN;
  const cx = x + w / 2, inner = w - 160;
  const band = /^[0-9a-f]{6}$/i.test(s.cardColor || "") ? `#${s.cardColor}` : s.cardColor || "#e53935", onBand = s.textColor || "#ffffff", accent = accentFor(band);

  // Card outline (also a cutting guide).
  roundRect(ctx, x, y0, w, h, 40);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#e3e6e9";
  ctx.stroke();

  // Top band: logo, or the business name.
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  let bandH: number;
  const name = fitLines(ctx, s.businessName || "", 800, 120, 72, inner, 2);
  if (img.logo) {
    const k = Math.min(1000 / img.logo.width, 230 / img.logo.height);
    const lw = img.logo.width * k, lh = img.logo.height * k;
    bandH = 80 + lh + 40 + 46 + 66;
    roundRect(ctx, x, y0, w, bandH, [40, 40, 90, 90]);
    ctx.fillStyle = band;
    ctx.fill();
    ctx.drawImage(img.logo, cx - lw / 2, y0 + 80, lw, lh);
  } else {
    const lineH = name.size * 1.08;
    bandH = 90 + lineH * name.lines.length + 30 + 46 + 66;
    roundRect(ctx, x, y0, w, bandH, [40, 40, 90, 90]);
    ctx.fillStyle = band;
    ctx.fill();
    ctx.fillStyle = onBand;
    ctx.font = `800 ${name.size}px ${FONT}`;
    name.lines.forEach((l, i) => ctx.fillText(l, cx, y0 + 90 + name.size * 0.82 + i * lineH));
  }
  ctx.fillStyle = onBand;
  ctx.globalAlpha = 0.85;
  ctx.font = `600 44px ${FONT}`;
  ctx.letterSpacing = "4px";
  ctx.fillText("TARJETA DE SELLOS", cx, y0 + bandH - 66);
  ctx.letterSpacing = "0px";
  ctx.globalAlpha = 1;

  // Body blocks, top to bottom; spare height is shared out between the gaps.
  const reward = fitLines(ctx, s.reward || "", 800, 92, 58, inner, 2);
  const slots = Math.max(1, Math.min(s.totalSlots || 10, 30));
  const dot = slots > 16 ? 52 : 64, dotGap = slots > 16 ? 14 : 20;
  const perRow = Math.min(slots, Math.floor((inner + dotGap) / (dot + dotGap)));
  const rows = Math.ceil(slots / perRow);
  const qrBox = 600;
  const badgeH = 92;
  const ab = { w: (img.apple.width / img.apple.height) * badgeH }, gb = { w: (img.google.width / img.google.height) * badgeH };

  const blocks: Block[] = [
    {
      h: 92,
      gapBefore: 50,
      draw: (y) => {
        ctx.font = `700 46px ${FONT}`;
        const t = "🎁 ¡Tu primer sello es de regalo!";
        const pw = ctx.measureText(t).width + 100;
        roundRect(ctx, cx - pw / 2, y, pw, 92, 46);
        ctx.fillStyle = `${accent}14`;
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = `${accent}40`;
        ctx.stroke();
        ctx.fillStyle = accent;
        ctx.fillText(t, cx, y + 62);
      },
    },
    {
      h: 60 + reward.size * 1.1 * reward.lines.length,
      gapBefore: 34,
      draw: (y) => {
        ctx.font = `400 56px ${FONT}`;
        ctx.fillStyle = "#555555";
        ctx.fillText(`Junta ${slots} sellos y…`, cx, y + 46);
        ctx.font = `800 ${reward.size}px ${FONT}`;
        ctx.fillStyle = accent;
        reward.lines.forEach((l, i) => ctx.fillText(l, cx, y + 60 + reward.size * 0.9 + i * reward.size * 1.1));
      },
    },
    {
      h: rows * dot + (rows - 1) * dotGap,
      gapBefore: 30,
      draw: (y) => {
        for (let i = 0; i < slots; i++) {
          const r = Math.floor(i / perRow), inRow = Math.min(perRow, slots - r * perRow);
          const rowW = inRow * dot + (inRow - 1) * dotGap;
          const dx = cx - rowW / 2 + (i % perRow) * (dot + dotGap) + dot / 2, dy = y + r * (dot + dotGap) + dot / 2;
          ctx.beginPath();
          ctx.arc(dx, dy, dot / 2 - 3, 0, Math.PI * 2);
          ctx.lineWidth = 6;
          if (i === 0) {
            ctx.fillStyle = accent;
            ctx.fill();
            ctx.strokeStyle = accent;
            ctx.stroke();
            ctx.fillStyle = "#ffffff";
            ctx.font = `800 ${dot * 0.6}px ${FONT}`;
            ctx.fillText("✓", dx, dy + dot * 0.2);
          } else {
            ctx.strokeStyle = `${accent}59`;
            ctx.stroke();
          }
        }
      },
    },
    {
      h: qrBox,
      gapBefore: 50,
      draw: (y) => {
        roundRect(ctx, cx - qrBox / 2, y, qrBox, qrBox, 60);
        ctx.fillStyle = "#ffffff";
        ctx.fill();
        ctx.lineWidth = 12;
        ctx.strokeStyle = accent;
        ctx.stroke();
        const q = qrBox - 80;
        ctx.imageSmoothingEnabled = false; // keep QR modules sharp
        ctx.drawImage(img.qr, cx - q / 2, y + 40, q, q);
        ctx.imageSmoothingEnabled = true;
      },
    },
    {
      h: 120,
      gapBefore: 36,
      draw: (y) => {
        ctx.font = `800 64px ${FONT}`;
        ctx.fillStyle = "#2c3e50";
        ctx.fillText("📷 Escanéame con la cámara", cx, y + 56);
        ctx.font = `400 44px ${FONT}`;
        ctx.fillStyle = "#666666";
        ctx.fillText("No es otra app: se guarda en tu celular.", cx, y + 112);
      },
    },
    {
      h: badgeH,
      gapBefore: 34,
      draw: (y) => {
        const total = ab.w + 30 + gb.w;
        ctx.drawImage(img.apple, cx - total / 2, y, ab.w, badgeH);
        ctx.drawImage(img.google, cx - total / 2 + ab.w + 30, y, gb.w, badgeH);
      },
    },
  ];

  const footerH = img.brand ? 150 : 60;
  const top = y0 + bandH, avail = h - bandH - footerH;
  const used = blocks.reduce((a, b) => a + b.h + b.gapBefore, 0);
  const extra = Math.max(0, avail - used) / blocks.length;
  let y = top;
  for (const b of blocks) {
    y += b.gapBefore + extra;
    b.draw(y);
    y += b.h;
  }

  if (img.brand) {
    const lh = 54, lw = (img.brand.width / img.brand.height) * lh;
    ctx.font = `400 36px ${FONT}`;
    ctx.fillStyle = "#999999";
    const label = "Tarjeta digital por ";
    const tw = ctx.measureText(label).width;
    const fy = y0 + h - 64;
    ctx.textAlign = "left";
    ctx.fillText(label, cx - (tw + lw) / 2, fy);
    ctx.drawImage(img.brand, cx - (tw + lw) / 2 + tw, fy - lh + 12, lw, lh);
    ctx.textAlign = "center";
  }
}

async function renderCanvas(s: CounterSignInput): Promise<HTMLCanvasElement> {
  await Promise.all([400, 600, 700, 800].map((wt) => document.fonts.load(`${wt} 40px Baloo`)));
  const [qr, apple, google, logo, brand] = await Promise.all([
    loadImg(s.qrSrc),
    loadImg(s.appleBadgeSrc),
    loadImg(s.googleBadgeSrc),
    s.logoSrc ? loadImg(s.logoSrc).catch(() => undefined) : undefined,
    s.brandLogoSrc ? loadImg(s.brandLogoSrc).catch(() => undefined) : undefined,
  ]);
  const canvas = document.createElement("canvas");
  canvas.width = PAGE_W;
  canvas.height = PAGE_H;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);

  const imgs = { qr, apple, google, logo, brand };
  drawSign(ctx, 0, s, imgs);
  drawSign(ctx, HALF_W, s, imgs);

  // Cut line down the middle.
  ctx.setLineDash([30, 22]);
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#b8bec4";
  ctx.beginPath();
  ctx.moveTo(HALF_W, 40);
  ctx.lineTo(HALF_W, PAGE_H - 40);
  ctx.stroke();
  ctx.setLineDash([]);
  return canvas;
}

// One-page PDF (landscape letter) holding the canvas as a JPEG.
async function canvasToPdf(canvas: HTMLCanvasElement): Promise<Blob> {
  const jpeg = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("No se pudo crear el cartel."))), "image/jpeg", 0.92));
  const img = new Uint8Array(await jpeg.arrayBuffer());
  const enc = new TextEncoder();
  const content = "q 792 0 0 612 0 0 cm /Im0 Do Q";
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let len = 0;
  const push = (p: string | Uint8Array) => {
    const b = typeof p === "string" ? enc.encode(p) : p;
    parts.push(b);
    len += b.length;
  };
  const obj = (n: number, body: string | (() => void)) => {
    offsets[n] = len;
    push(`${n} 0 obj\n`);
    if (typeof body === "string") push(body);
    else body();
    push("\nendobj\n");
  };
  push("%PDF-1.4\n");
  obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  obj(2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  obj(3, "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 792 612] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>");
  obj(4, () => {
    push(`<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.length} >>\nstream\n`);
    push(img);
    push("\nendstream");
  });
  obj(5, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  const xref = len;
  push(`xref\n0 6\n0000000000 65535 f \n${[1, 2, 3, 4, 5].map((n) => `${String(offsets[n]).padStart(10, "0")} 00000 n \n`).join("")}`);
  push(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts as BlobPart[], { type: "application/pdf" });
}

export async function buildCounterSignPdf(s: CounterSignInput): Promise<Blob> {
  return canvasToPdf(await renderCanvas(s));
}
