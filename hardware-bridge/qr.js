// QR display driver (DQ11 320×480 RGB565 over USB serial @ 921600).
//
// Driven over the Electron IPC channel, not HTTP. It used to run an Express app on
// cfg.relayPort (9192) — a shape inherited from the standalone qr-display relay, back
// when the app ran in a plain browser and HTTP was the only way to reach a local
// process. Inside Electron that port bought nothing and cost real exposure: unauthed
// endpoints that could paint the customer-facing display. Commands now arrive as
// `{ mod: "qr", cmd, payload, id? }` messages — see COMMANDS in start().
//
// `cfg.relayPort` is still read by thermal.js for its own port, and survives in saved
// configs; it is simply unused here now.

const fs       = require("fs");
const path     = require("path");
const os       = require("os");
const sharp    = require("sharp");
const QRCode   = require("qrcode");

// ── DQ11 constants ────────────────────────────────────────────────────────────

const WIDTH  = 320;
const HEIGHT = 480;

/** How often the idle slideshow tries again while the display cannot be reached. */
const IDLE_RETRY_MS = 60_000;

const fmt = (n) =>
    Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Whole rupees without ".00" — for prices on a card, where every pixel counts. */
const fmtPrice = (n) =>
    Number.isInteger(Number(n)) ? Number(n).toLocaleString("en-IN") : fmt(n);

const escapeXml = (s) =>
    String(s).replace(/[<>&"']/g, (c) => ({ "<":"&lt;", ">":"&gt;", "&":"&amp;", '"':"&quot;", "'":"&apos;" }[c]));

// ── RGB888 → DQ11 RGB565 big-endian, vertical flip ────────────────────────────

function rgb888BufferToDq11Bytes(rgb) {
    const out = Buffer.alloc(WIDTH * HEIGHT * 2);
    let o = 0;
    for (let y = HEIGHT - 1; y >= 0; y--) {
        for (let x = 0; x < WIDTH; x++) {
            const i = (y * WIDTH + x) * 3;
            const r = rgb[i], g = rgb[i + 1], b = rgb[i + 2];
            const rgb565 = ((r & 0xF8) << 8) | ((g & 0xFC) << 3) | (b >> 3);
            out[o++] = (rgb565 >> 8) & 0xFF;
            out[o++] = rgb565 & 0xFF;
        }
    }
    return out;
}

// ── Rendering helpers (sharp) ─────────────────────────────────────────────────

async function svgToRgb(svgString) {
    const png = await sharp(Buffer.from(svgString)).png().toBuffer();
    return canvasToRgb(png);
}

async function canvasToRgb(pngBuffer) {
    const { data } = await sharp(pngBuffer)
        .resize(WIDTH, HEIGHT, { fit: "contain", background: { r: 255, g: 255, b: 255 } })
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
    return data;
}

async function fileToRgb(filePath) {
    const { data } = await sharp(filePath)
        .resize(WIDTH, HEIGHT, { fit: "cover", position: "center" })
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
    return data;
}

// ── POS screens ───────────────────────────────────────────────────────────────

// Shades per level, light → dark. Named periods take a fixed shade (newest
// lightest); any other period name picks one from its letters, so it is stable.
const LEVEL_SHADES = {
    Platinum: ["#8b5cf6", "#7c3aed", "#6d28d9", "#5b21b6", "#4c1d95"],
    Gold:     ["#f59e0b", "#d97706", "#ca8a04", "#a16207", "#8a6a00"],
    Silver:   ["#94a3b8", "#64748b", "#475569", "#334155", "#1e293b"],
    Bronze:   ["#c2410c", "#9a3412", "#92400e", "#7c2d12", "#6b2a0e"],
};
const PERIOD_SHADE = { current: 0, season: 1, chapter: 2, voyage: 3, heritage: 4 };

function titleColor(tier, period) {
    const shades = LEVEL_SHADES[tier];
    if (!shades) return "#1976d2";
    const key = period.toLowerCase();
    const i = key in PERIOD_SHADE
        ? PERIOD_SHADE[key]
        : [...key].reduce((n, c) => n + c.charCodeAt(0), 0) % shades.length;
    return shades[i];
}

async function renderCustomer({ name, level, loyaltyPoints, lastVisitAt, discountPct, balanceDue }) {
    // level is the customer's title, "<period> <level>" ("Chapter Gold"): the
    // last word is the level (colour family + MEMBER), the rest the period, set
    // small. Each period takes its own shade, so every title has its own colour.
    const words  = String(level || "").trim().split(/\s+/).filter(Boolean);
    const tier   = words.pop() || "";
    const period = words.join(" ");
    const color  = titleColor(tier, period);
    const points = Number(loyaltyPoints || 0);
    const disc   = Number(discountPct  || 0);
    const due    = Number(balanceDue   || 0);
    const lastVisit = lastVisitAt
        ? new Date(lastVisitAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
        : null;

    const svg = `
      <svg width="${WIDTH}" height="${HEIGHT}" xmlns="http://www.w3.org/2000/svg">
        <rect width="100%" height="100%" fill="white"/>
        <rect x="0" y="0" width="${WIDTH}" height="70" fill="${color}"/>
        <text x="160" y="44" font-family="sans-serif" font-size="22" font-weight="bold" fill="#fff" text-anchor="middle">Welcome back!</text>

        <text x="160" y="135" font-family="sans-serif" font-size="24" font-weight="bold" fill="#000" text-anchor="middle">${escapeXml(String(name || "Guest"))}</text>

        ${level ? `
          <rect x="30" y="154" width="260" height="48" rx="24" fill="${color}"/>
          <path d="M58 186 L56 172 L63 178 L68 168 L73 178 L80 172 L78 186 Z" fill="#fde68a"/>
          ${period ? `<text x="172" y="173" font-family="sans-serif" font-size="11" fill="#fff" text-anchor="middle">${escapeXml(period)}</text>` : ""}
          <text x="172" y="${period ? 192 : 184}" font-family="sans-serif" font-size="14" font-weight="bold" fill="#fff" text-anchor="middle">${escapeXml(tier.toUpperCase())} MEMBER</text>
        ` : ""}

        ${points > 0 ? `
          <text x="160" y="245" font-family="sans-serif" font-size="13" fill="#666" text-anchor="middle">Loyalty Points</text>
          <text x="160" y="282" font-family="sans-serif" font-size="32" font-weight="bold" fill="#0a7e3d" text-anchor="middle">${points.toLocaleString("en-IN")}</text>
        ` : ""}

        ${disc > 0 ? `
          <rect x="40" y="320" width="240" height="46" rx="8" fill="#fef3c7" stroke="#f59e0b" stroke-width="1"/>
          <text x="160" y="349" font-family="sans-serif" font-size="15" font-weight="bold" fill="#92400e" text-anchor="middle">${disc}% loyalty discount today!</text>
        ` : ""}

        ${due > 0 ? `
          <text x="160" y="405" font-family="sans-serif" font-size="13" fill="#c00" text-anchor="middle">Outstanding balance: ₹${fmt(due)}</text>
        ` : ""}

        ${lastVisit ? `<text x="160" y="450" font-family="sans-serif" font-size="12" fill="#888" text-anchor="middle">Last visit: ${escapeXml(lastVisit)}</text>` : ""}
      </svg>`;
    return svgToRgb(svg);
}

async function renderCart({ items = [], subtotal = 0, discount = 0, total = 0, title = "YOUR ORDER", discounts = [], charges = [], gst = 0, savings = null }) {
    // Ladder mode: customer-facing "Counter discount" pool + "You saved" hero.
    // Falls back to the legacy Subtotal/Discount block when POS sends no rows.
    const ladderRows = (Array.isArray(discounts) ? discounts : []).filter((d) => d && d.amount > 0);
    const chargeRows = (Array.isArray(charges) ? charges : []).filter((c) => c && Math.abs(c.amount) > 0.005);
    const ladderMode = ladderRows.length > 0;
    const heroOn     = ladderMode && savings && savings.amount > 0;
    const gstOn      = ladderMode && Number(gst) > 0.005;

    const headerH  = 50;
    const rowH     = 22;
    const mrpH     = 13;   // extra height for a struck-MRP sub-line
    // Bottom totals block: divider + (Gross + N discount rows + charge rows + GST | Subtotal + maybe discount) + hero + 56px TOTAL bar.
    const blockLines = ladderMode ? (1 + ladderRows.length + chargeRows.length + (gstOn ? 1 : 0)) : (1 + (discount > 0 ? 1 : 0));
    const heroH    = heroOn ? 26 : 0;
    const totalBarY = HEIGHT - 56;
    // Totals block top — computed FIRST so items can never overlap it.
    const ty       = totalBarY - heroH - blockLines * 24 - 6;

    // Gross = Σ tag totals over ALL items (not just the visible ones).
    const lineOf  = (it) => { const q = Number(it.qty) || 0; return ladderMode && it.barcode != null ? it.barcode * q : q * (Number(it.price) || 0); };
    const hasMrp  = (it, ln) => ladderMode && it.mrp != null && it.mrp * (Number(it.qty) || 0) > ln;
    const heightOf = (it) => rowH + (hasMrp(it, lineOf(it)) ? mrpH : 0);
    const grossCalc = items.reduce((s, it) => s + lineOf(it), 0);

    // Fit the most-recent items into the space above the totals block by ACTUAL
    // height (incl. MRP sub-lines), reserving room for a "+N more" line.
    const itemTop   = headerH + 6;
    const itemAvail = ty - itemTop - 8;
    let used = 0;
    const visible = [];
    for (let i = items.length - 1; i >= 0; i--) {
        const h = heightOf(items[i]);
        if (visible.length && used + h > itemAvail) break;
        used += h; visible.unshift(items[i]);
    }
    let overflow = items.length - visible.length;
    if (overflow > 0 && visible.length > 1 && itemAvail - used < 18) { used -= heightOf(visible[0]); visible.shift(); overflow = items.length - visible.length; }

    let rowsSvg = "";
    let y = itemTop + 16;
    for (const it of visible) {
        const name = escapeXml(String(it.name || "").slice(0, 20));
        const qty  = Number(it.qty) || 0;
        const line = lineOf(it);
        rowsSvg += `
          <text x="10"  y="${y}" font-family="sans-serif" font-size="14" fill="#000">${name}</text>
          <text x="195" y="${y}" font-family="sans-serif" font-size="14" fill="#444" text-anchor="middle">×${escapeXml(String(it.qty || 1))}</text>
          <text x="310" y="${y}" font-family="sans-serif" font-size="14" fill="#000" text-anchor="end">${fmt(line)}</text>`;
        // Struck MRP (SVG supports line-through, unlike the thermal printer).
        if (hasMrp(it, line)) {
            rowsSvg += `
          <text x="310" y="${y + mrpH}" font-family="sans-serif" font-size="11" fill="#999" text-anchor="end" text-decoration="line-through">MRP ${fmt(it.mrp * qty)}</text>`;
            y += mrpH;
        }
        y += rowH;
    }
    if (overflow > 0) {
        rowsSvg += `<text x="160" y="${Math.min(y, ty - 6)}" font-family="sans-serif" font-size="12" fill="#666" text-anchor="middle">… +${overflow} more</text>`;
    }

    let totalsSvg = `<line x1="10" y1="${ty}" x2="310" y2="${ty}" stroke="#000"/>`;
    let ly = ty + 22;
    if (ladderMode) {
        totalsSvg += `
          <text x="10"  y="${ly}" font-family="sans-serif" font-size="15" fill="#000">Gross</text>
          <text x="310" y="${ly}" font-family="sans-serif" font-size="15" fill="#000" text-anchor="end">${fmt(grossCalc)}</text>`;
        for (const d of ladderRows) {
            ly += 24;
            totalsSvg += `
          <text x="10"  y="${ly}" font-family="sans-serif" font-size="15" fill="#c00">${escapeXml(String(d.label || "Discount").slice(0, 22))}</text>
          <text x="310" y="${ly}" font-family="sans-serif" font-size="15" fill="#c00" text-anchor="end">−${fmt(d.amount)}</text>`;
        }
        for (const c of chargeRows) {
            ly += 24;
            const neg = c.amount < 0;
            totalsSvg += `
          <text x="10"  y="${ly}" font-family="sans-serif" font-size="15" fill="${neg ? "#c00" : "#333"}">${escapeXml(String(c.label || "Charge").slice(0, 22))}</text>
          <text x="310" y="${ly}" font-family="sans-serif" font-size="15" fill="${neg ? "#c00" : "#333"}" text-anchor="end">${neg ? "−" : "+"}${fmt(Math.abs(c.amount))}</text>`;
        }
    } else {
        totalsSvg += `
          <text x="10"  y="${ly}" font-family="sans-serif" font-size="16" fill="#000">Subtotal</text>
          <text x="310" y="${ly}" font-family="sans-serif" font-size="16" fill="#000" text-anchor="end">${fmt(subtotal)}</text>`;
        if (discount > 0) {
            ly += 24;
            totalsSvg += `
          <text x="10"  y="${ly}" font-family="sans-serif" font-size="16" fill="#c00">Discount</text>
          <text x="310" y="${ly}" font-family="sans-serif" font-size="16" fill="#c00" text-anchor="end">−${fmt(discount)}</text>`;
        }
    }
    if (heroOn) {
        ly += 24;
        totalsSvg += `
          <text x="310" y="${ly}" font-family="sans-serif" font-size="15" font-weight="bold" fill="#0a7d2c" text-anchor="end">You saved ₹${fmt(savings.amount)} (${savings.pct}%)</text>`;
    }
    // GST is INCLUDED in the inclusive amounts above — a note above the TOTAL bar,
    // not an additive row (so the column reads correctly).
    if (gstOn) {
        ly += 22;
        totalsSvg += `
          <text x="310" y="${ly}" font-family="sans-serif" font-size="12" fill="#666" text-anchor="end">incl. GST (CGST+SGST) ₹${fmt(gst)}</text>`;
    }
    totalsSvg += `
      <rect x="0" y="${totalBarY}" width="${WIDTH}" height="56" fill="#000"/>
      <text x="10"  y="${totalBarY + 38}" font-family="sans-serif" font-size="22" font-weight="bold" fill="#fff">TOTAL</text>
      <text x="310" y="${totalBarY + 38}" font-family="sans-serif" font-size="26" font-weight="bold" fill="#fff" text-anchor="end">₹${fmt(total)}</text>`;

    const svg = `
      <svg width="${WIDTH}" height="${HEIGHT}" xmlns="http://www.w3.org/2000/svg">
        <rect width="100%" height="100%" fill="white"/>
        <rect x="0" y="0" width="${WIDTH}" height="${headerH}" fill="#1976d2"/>
        <text x="160" y="32" font-family="sans-serif" font-size="20" font-weight="bold" fill="#fff" text-anchor="middle">${escapeXml(title)}</text>
        ${rowsSvg}
        ${totalsSvg}
      </svg>`;
    return svgToRgb(svg);
}

async function renderPayment({ total = 0, cashPaid = 0, balance = 0 }) {
    const svg = `
      <svg width="${WIDTH}" height="${HEIGHT}" xmlns="http://www.w3.org/2000/svg">
        <rect width="100%" height="100%" fill="white"/>
        <rect x="0" y="0" width="${WIDTH}" height="60" fill="#1976d2"/>
        <text x="160" y="40" font-family="sans-serif" font-size="22" font-weight="bold" fill="#fff" text-anchor="middle">PAYMENT</text>

        <text x="20"  y="130" font-family="sans-serif" font-size="18" fill="#444">Total</text>
        <text x="300" y="130" font-family="sans-serif" font-size="22" font-weight="bold" fill="#000" text-anchor="end">₹${fmt(total)}</text>

        <text x="20"  y="180" font-family="sans-serif" font-size="18" fill="#444">Cash Paid</text>
        <text x="300" y="180" font-family="sans-serif" font-size="22" font-weight="bold" fill="#0a0" text-anchor="end">₹${fmt(cashPaid)}</text>

        <line x1="20" y1="210" x2="300" y2="210" stroke="#000"/>

        <rect x="0" y="280" width="${WIDTH}" height="120" fill="#c00"/>
        <text x="160" y="320" font-family="sans-serif" font-size="20" font-weight="bold" fill="#fff" text-anchor="middle">BALANCE DUE</text>
        <text x="160" y="375" font-family="sans-serif" font-size="44" font-weight="bold" fill="#fff" text-anchor="middle">₹${fmt(balance)}</text>
      </svg>`;
    return svgToRgb(svg);
}

async function renderUpi({ vpa, amount, payeeName, caption, payeeNameDefault }) {
    if (!vpa) throw new Error("vpa required");
    const amt = Number(amount || 0);
    const pn  = encodeURIComponent(payeeName || payeeNameDefault || "Merchant");
    const pa  = encodeURIComponent(vpa);
    const upiUrl = `upi://pay?pa=${pa}&pn=${pn}&am=${amt.toFixed(2)}&cu=INR`;

    const qrPng = await QRCode.toBuffer(upiUrl, {
        type: "png",
        width: 320,
        margin: 1,
        errorCorrectionLevel: "M",
        color: { dark: "#000000", light: "#ffffff" },
    });

    const captionText = caption || `Pay ₹${fmt(amt)} to ${payeeName || payeeNameDefault || "Merchant"}`;
    const captionSvg = `
      <svg width="${WIDTH}" height="${HEIGHT - 320}" xmlns="http://www.w3.org/2000/svg">
        <rect width="100%" height="100%" fill="white"/>
        <text x="160" y="65" font-family="sans-serif" font-size="18" font-weight="bold" fill="#000" text-anchor="middle">${escapeXml(captionText)}</text>
        <text x="160" y="105" font-family="sans-serif" font-size="14" fill="#666" text-anchor="middle">Scan with any UPI app</text>
      </svg>`;
    const captionPng = await sharp(Buffer.from(captionSvg)).png().toBuffer();

    const composed = await sharp({
        create: { width: WIDTH, height: HEIGHT, channels: 3, background: { r: 255, g: 255, b: 255 } },
    })
        .composite([
            { input: qrPng,      top: 0,   left: 0 },
            { input: captionPng, top: 320, left: 0 },
        ])
        .png()
        .toBuffer();

    return canvasToRgb(composed);
}

// ── Product preview (single item, not on the bill yet) ────────────────────────
// POS Product Explorer hover — the customer sees the actual item (photo, name,
// price) so a cashier can show it "without the real product in hand" before
// adding it. Distinct screen from renderCart (which is the running bill).

async function fetchImageBuffer(url) {
    if (!url) return null;
    try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        const res = await fetch(url, { signal: controller.signal });
        clearTimeout(timer);
        if (!res.ok) return null;
        return Buffer.from(await res.arrayBuffer());
    } catch {
        return null; // no photo, slow shop link, bad URL — fall back to text-only
    }
}

/** Word-wrap into at most `maxLines` lines of `width` characters; "…" when it runs over. */
function wrapLines(text, width, maxLines) {
    const words = String(text || "").trim().split(/\s+/).filter(Boolean);
    const lines = [];
    let cur = "";
    for (let i = 0; i < words.length; i++) {
        const w = words[i].length > width ? words[i].slice(0, width - 1) + "…" : words[i];
        const next = cur ? `${cur} ${w}` : w;
        if (next.length <= width) { cur = next; continue; }
        lines.push(cur);
        cur = w;
        if (lines.length === maxLines) {
            const last = lines[maxLines - 1];
            lines[maxLines - 1] = (last.length > width - 1 ? last.slice(0, width - 1) : last) + "…";
            return lines;
        }
    }
    if (cur) lines.push(cur);
    return lines.length ? lines : [""];
}

async function renderProduct(payload) {
    const { png } = await renderProductPng(payload);
    return canvasToRgb(png);
}

/**
 * The product card as a full-screen PNG, plus whether the photo made it in. The
 * hover preview sends it straight away; the idle slideshow keeps it on disk
 * (`tagline` there is the saving or the shop badge, not "Ask us to add it!").
 */
async function renderProductPng({ name, price = 0, mrp, image, tagline = "Ask us to add it!", offer = "" }) {
    const showMrp = mrp != null && mrp > price;

    // Text rows top-down; the card is as tall as they need and the photo takes the rest.
    const rows = [];
    let y = 8;
    for (const line of wrapLines(name, 28, 2)) {
        y += 22;
        rows.push(`<text x="10" y="${y}" font-family="sans-serif" font-size="17" font-weight="bold" fill="#000">${escapeXml(line)}</text>`);
    }
    if (showMrp) {
        y += 24;
        rows.push(`<text x="10" y="${y}" font-family="sans-serif" font-size="13" fill="#999" text-decoration="line-through">MRP ₹${fmtPrice(mrp)}</text>`);
    }
    if (offer) {
        y += 26;
        rows.push(`<text x="10" y="${y}" font-family="sans-serif" font-size="16" font-weight="bold" fill="#0a7e3d">${escapeXml(String(offer).slice(0, 34))}</text>`);
    }
    const barH   = 60;
    const cardH  = y + 14 + barH;
    const photoH = HEIGHT - cardH;

    const cardSvg = `
      <svg width="${WIDTH}" height="${cardH}" xmlns="http://www.w3.org/2000/svg">
        <rect width="100%" height="100%" fill="#fff"/>
        <line x1="0" y1="0" x2="${WIDTH}" y2="0" stroke="#eee"/>
        ${rows.join("\n        ")}
        <rect x="0" y="${cardH - barH}" width="${WIDTH}" height="${barH}" fill="#7c3aed"/>
        <text x="10" y="${cardH - 20}" font-family="sans-serif" font-size="26" font-weight="bold" fill="#fff">₹${fmtPrice(price)}</text>
        <text x="${WIDTH - 10}" y="${cardH - 22}" font-family="sans-serif" font-size="12" fill="#e9d5ff" text-anchor="end">${escapeXml(String(tagline || "").slice(0, 24))}</text>
      </svg>`;
    const cardPng = await sharp(Buffer.from(cardSvg)).png().toBuffer();

    const imgBuf = await fetchImageBuffer(image);
    let photoPng = null;
    if (imgBuf) {
        try {
            photoPng = await sharp(imgBuf)
                .resize(WIDTH, photoH, { fit: "contain", background: { r: 255, g: 255, b: 255 } })
                .png()
                .toBuffer();
        } catch {
            photoPng = null; // corrupt/unsupported image — text-only card below
        }
    }

    const composite = photoPng
        ? [{ input: photoPng, top: 0, left: 0 }, { input: cardPng, top: photoH, left: 0 }]
        // No photo — centre the card vertically rather than pin it under an empty gap.
        : [{ input: cardPng, top: Math.round((HEIGHT - cardH) / 2), left: 0 }];

    const composed = await sharp({
        create: { width: WIDTH, height: HEIGHT, channels: 3, background: { r: 255, g: 255, b: 255 } },
    })
        .composite(composite)
        .png()
        .toBuffer();

    return { png: composed, hasPhoto: !!photoPng };
}

async function renderThankyou({ amount, message }) {
    const amt = Number(amount || 0);
    const svg = `
      <svg width="${WIDTH}" height="${HEIGHT}" xmlns="http://www.w3.org/2000/svg">
        <rect width="100%" height="100%" fill="#0a7e3d"/>
        <text x="160" y="170" font-family="sans-serif" font-size="44" font-weight="bold" fill="#fff" text-anchor="middle">Thank You</text>
        ${amt > 0 ? `<text x="160" y="240" font-family="sans-serif" font-size="22" fill="#fff" text-anchor="middle">Paid ₹${fmt(amt)}</text>` : ""}
        <text x="160" y="320" font-family="sans-serif" font-size="18" fill="#fff" text-anchor="middle">${escapeXml(message || "Visit again!")}</text>
      </svg>`;
    return svgToRgb(svg);
}

async function renderBlank() {
    return Buffer.alloc(WIDTH * HEIGHT * 3, 0);
}

async function renderWelcomeFallback(companyName) {
    const svg = `
      <svg width="${WIDTH}" height="${HEIGHT}" xmlns="http://www.w3.org/2000/svg">
        <rect width="100%" height="100%" fill="#1976d2"/>
        <text x="160" y="220" font-family="sans-serif" font-size="32" font-weight="bold" fill="#fff" text-anchor="middle">Welcome</text>
        <text x="160" y="270" font-family="sans-serif" font-size="18" fill="#fff" text-anchor="middle">${escapeXml(companyName || "")}</text>
      </svg>`;
    return svgToRgb(svg);
}

// ── Serial send (one picture per open; the pipeline in start() serialises) ────

// Longest we wait for Windows to hand the COM port back after a picture.
const CLOSE_WAIT_MS = 2000;

function sendToDq11Once(comPort, baud, bytes) {
    return new Promise((resolve, reject) => {
        try {
            const { SerialPort } = require("serialport");
            const port = new SerialPort({ path: comPort, baudRate: baud });
            let settled = false;
            // Settle only once the port has really closed. The next picture opens the
            // same COM port straight away, and Windows refuses a port still held open.
            const finish = (err) => {
                if (settled) return;
                settled = true;
                let done = false;
                const settle = () => { if (done) return; done = true; err ? reject(err) : resolve(); };
                if (!port.isOpen) return settle();
                setTimeout(settle, CLOSE_WAIT_MS);
                try { port.close(settle); } catch { settle(); }
            };
            port.on("open", () => {
                port.write(bytes, (err) => {
                    if (err) return finish(err);
                    port.drain((dErr) => finish(dErr));
                });
            });
            port.on("error", finish);
        } catch {
            reject(new Error("serialport not available. Run: pnpm install"));
        }
    });
}

/** COM ports, from `serialport` — a packaged dependency, so it is the only source
 *  (not `wmic`, which newer Windows 11 builds no longer ship). A failure is logged
 *  with its reason and read as "none found". */
function listComPorts() {
    return new Promise((resolve) => {
        try {
            const { SerialPort } = require("serialport");
            SerialPort.list()
                .then((ports) => resolve(ports.map((p) => ({ path: p.path, description: p.manufacturer || p.friendlyName || "" }))))
                .catch((err) => {
                    console.error("[qr] could not list COM ports:", err.message);
                    resolve([]);
                });
        } catch (err) {
            console.error("[qr] serialport is missing from this install:", err.message);
            resolve([]);
        }
    });
}

// ── start() — boots the QR display Express app ───────────────────────────────

function start({ getConfig, setConfig, dataDir = __dirname }) {
    // ── Display pipeline ──────────────────────────────────────────────────────
    //
    // One picture takes ~3.3 s to go out (307,200 bytes at 921,600 baud), so a cashier
    // typing a UPI amount asks for pictures faster than the display can take them.
    // Latest wins: while one picture is going out only the newest waiting one is kept,
    // and each one it replaces settles `false` without ever being sent.
    //
    // A POS screen (`repeat`) goes out a second time once nothing newer is waiting. On
    // the counter the last picture of a burst did not show until another was sent after
    // it — a ₹32 QR stayed on ₹3 until the next digit — so the repeat is what lands it.
    // The idle slideshow skips it: a late advert is invisible.

    let waiting = null;   // { bytes, repeat, resolve, reject } — the newest unsent picture
    let sending = false;

    /** Resolves true once the picture has gone out, false if a newer one replaced it. */
    async function display(rgbBuffer, { repeat = false } = {}) {
        const cfg = getConfig();
        if (!cfg.comPort) throw new Error("No COM port set — choose one in Settings → QR Display.");
        const bytes = rgb888BufferToDq11Bytes(rgbBuffer);
        return new Promise((resolve, reject) => {
            if (waiting) waiting.resolve(false);
            waiting = { bytes, repeat, resolve, reject };
            if (!sending) void pump();
        });
    }

    async function pump() {
        sending = true;
        while (waiting) {
            const job = waiting;
            waiting = null;
            const cfg = getConfig();
            try {
                await sendToDq11Once(cfg.comPort, cfg.baudRate || 921600, job.bytes);
            } catch (e) {
                job.reject(e);
                continue;
            }
            noteDisplayBack();
            job.resolve(true);
            if (job.repeat && !waiting) {
                waiting = {
                    bytes: job.bytes, repeat: false,
                    resolve: () => {},
                    reject: (e) => console.error("[qr] repeat send failed:", e.message),
                };
            }
        }
        sending = false;
    }

    // ── Idle slideshow ────────────────────────────────────────────────────────
    //
    // A display that is not there (unplugged, wrong COM port, a PC that never had one)
    // used to log one line per picture, every 5 s, for as long as the app ran. Now the
    // first failure is logged, the slideshow then retries quietly once a minute, and the
    // log says so again only when the error changes or the display comes back. No COM
    // port set at all = no slideshow; saving one in settings starts it.

    /** The error the display last failed with, or null while it is taking pictures. */
    let displayDown = null;
    /** Pictures that would not render — skipped, and named once. */
    const badFiles  = new Set();

    function noteDisplayDown(e) {
        if (displayDown === e.message) return;
        displayDown = e.message;
        console.error(`[qr:idle] display not reachable — ${e.message}. Retrying every ${IDLE_RETRY_MS / 1000} s without logging.`);
    }

    function noteDisplayBack() {
        if (displayDown == null) return;
        displayDown = null;
        console.log(`[qr:idle] display back on ${getConfig().comPort}`);
    }

    let idleTimer   = null;
    let idleIndex   = 0;
    let idleFiles   = [];
    let resumeTimer = null;
    // Bumped by every start/stop. A tick still sending when a POS screen arrived must not
    // schedule the next advert — that painted the slideshow over a cart or UPI QR.
    let idleRun     = 0;

    // True from startIdle until a POS screen (or Clear) takes the display.
    let idleActive  = false;

    function loadFolderPhotos() {
        const folder = resolveIdleFolder(getConfig());
        if (!fs.existsSync(folder)) return [];
        try {
            return fs.readdirSync(folder)
                .filter((f) => /\.(png|jpe?g|jfif|bmp|gif|webp)$/i.test(f))
                .sort()
                .map((f) => path.join(folder, f));
        } catch {
            return [];
        }
    }

    /** Folder photos and product slides, taking turns: photo, product, photo, … */
    function loadIdleFiles() {
        const photos   = loadFolderPhotos();
        const products = productSlideFiles();
        const out = [];
        for (let i = 0; i < Math.max(photos.length, products.length); i++) {
            if (i < photos.length)   out.push(photos[i]);
            if (i < products.length) out.push(products[i]);
        }
        return out;
    }

    /** New slides reach a running slideshow without interrupting it. */
    function refreshIdleFiles() {
        if (!idleActive) return;
        const wasEmpty = idleFiles.length === 0;
        // A slide redrawn at the same path deserves a fresh try.
        badFiles.clear();
        idleFiles = loadIdleFiles();
        // An empty slideshow showed the welcome card once and stopped — start it again.
        if (wasEmpty && idleFiles.length > 0) startIdle();
    }

    // ── Product slides ───────────────────────────────────────────────────────
    //
    // The counter app hands over the shop's offer products (`idle/products`, from
    // /api/pos/display-slides) a few times a day. Each is drawn once into
    // <dataDir>/qr-slides/p-<id>.png and redrawn only when its name, price, MRP,
    // badge or photo link changes — or when its photo could not be fetched last
    // time. The list is kept in manifest.json, so the slides keep playing after a
    // restart with the internet down or the POS screen closed. Settings:
    // idleProducts (on unless false) and idleProductsMax (default 20).

    const slidesDir    = path.join(dataDir, "qr-slides");
    const manifestPath = path.join(slidesDir, "manifest.json");

    function readManifest() {
        try {
            const m = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
            return { products: Array.isArray(m.products) ? m.products : [], drawn: m.drawn || {} };
        } catch {
            return { products: [], drawn: {} };
        }
    }

    function writeManifest(m) {
        fs.mkdirSync(slidesDir, { recursive: true });
        fs.writeFileSync(manifestPath, JSON.stringify(m), "utf8");
    }

    function wantedProducts(products) {
        const cfg = getConfig();
        if (cfg.idleProducts === false) return [];
        const max = Math.max(0, Math.min(50, Number(cfg.idleProductsMax) || 20));
        return products.slice(0, max);
    }

    /** The drawn slide files for the products the settings allow, in list order. */
    function productSlideFiles() {
        const m = readManifest();
        return wantedProducts(m.products)
            .map((p) => m.drawn[p.id] && path.join(slidesDir, m.drawn[p.id].file))
            .filter((f) => f && fs.existsSync(f));
    }

    const slideSig = (p) => JSON.stringify([p.name, p.price, p.mrp, p.badge, p.image]);

    function slideTagline(p) {
        if (p.mrp != null && p.mrp > p.price) {
            const pct = Math.round(((p.mrp - p.price) / p.mrp) * 100);
            return pct >= 1 ? `Save ₹${fmtPrice(p.mrp - p.price)} (${pct}% off)` : `Save ₹${fmtPrice(p.mrp - p.price)}`;
        }
        return p.badge || "Available here";
    }

    let slidesSyncing = null;
    let slidesAgain   = false;

    /** Draw what is missing or changed, delete what is no longer wanted. One run at a time. */
    function syncProductSlides() {
        if (slidesSyncing) { slidesAgain = true; return slidesSyncing; }
        slidesSyncing = (async () => {
            do {
                slidesAgain = false;
                const m = readManifest();
                const wanted = wantedProducts(m.products);
                let drawn = 0;
                for (const p of wanted) {
                    const sig  = slideSig(p);
                    const prev = m.drawn[p.id];
                    if (prev && prev.sig === sig && prev.hasPhoto && fs.existsSync(path.join(slidesDir, prev.file))) continue;
                    try {
                        const { png, hasPhoto } = await renderProductPng({ ...p, offer: slideTagline(p), tagline: "Ask at the counter" });
                        const file = `p-${p.id}.png`;
                        fs.mkdirSync(slidesDir, { recursive: true });
                        fs.writeFileSync(path.join(slidesDir, file), png);
                        m.drawn[p.id] = { sig, file, hasPhoto };
                        drawn++;
                    } catch (e) {
                        console.error(`[qr:slides] could not draw product ${p.id}:`, e.message);
                    }
                }
                // Products that dropped off the list (or past the max) lose their file.
                const keep = new Set(wanted.map((p) => String(p.id)));
                for (const id of Object.keys(m.drawn)) {
                    if (keep.has(id)) continue;
                    try { fs.rmSync(path.join(slidesDir, m.drawn[id].file), { force: true }); } catch { /* next run */ }
                    delete m.drawn[id];
                }
                // Re-read the list: a newer one may have landed while this run drew.
                writeManifest({ products: readManifest().products, drawn: m.drawn });
                if (drawn > 0) console.log(`[qr:slides] drew ${drawn} product slide(s); ${wanted.length} in the slideshow`);
                refreshIdleFiles();
            } while (slidesAgain);
        })()
            .catch((e) => console.error("[qr:slides]", e.message))
            .finally(() => { slidesSyncing = null; });
        return slidesSyncing;
    }

    function setProducts(products) {
        const clean = (Array.isArray(products) ? products : [])
            .filter((p) => p && Number.isInteger(p.id) && p.name && Number(p.price) > 0)
            .slice(0, 50)
            .map((p) => ({
                id:    p.id,
                name:  String(p.name),
                price: Number(p.price),
                mrp:   p.mrp != null ? Number(p.mrp) : null,
                badge: p.badge ? String(p.badge) : null,
                image: typeof p.image === "string" ? p.image : null,
            }));
        const m = readManifest();
        m.products = clean;
        writeManifest(m);
        return syncProductSlides();
    }

    function stopIdle() {
        idleActive = false;
        idleRun++;
        if (idleTimer)   { clearTimeout(idleTimer);   idleTimer   = null; }
        if (resumeTimer) { clearTimeout(resumeTimer); resumeTimer = null; }
    }

    async function tickIdle(run) {
        if (run !== idleRun) return;
        const cfg = getConfig();
        const interval = Math.max(1000, Number(cfg.idleIntervalMs) || 5000);

        const usable = idleFiles.filter((f) => !badFiles.has(f));
        if (usable.length === 0) {
            // One welcome card, then the display is left alone — unless it never got there.
            try {
                await display(await renderWelcomeFallback(cfg.companyName));
                return;
            } catch (e) {
                noteDisplayDown(e);
            }
            if (run !== idleRun) return;
            idleTimer = setTimeout(() => tickIdle(run), IDLE_RETRY_MS);
            return;
        }

        const file = usable[idleIndex % usable.length];
        idleIndex++;
        let rgb = null;
        try {
            rgb = await fileToRgb(file);
        } catch (e) {
            badFiles.add(file);
            console.error("[qr:idle] skipping", path.basename(file), "— cannot read it as a picture:", e.message);
        }
        if (rgb) {
            try {
                await display(rgb);
            } catch (e) {
                noteDisplayDown(e);
            }
        }
        if (run !== idleRun) return;
        idleTimer = setTimeout(() => tickIdle(run), displayDown ? IDLE_RETRY_MS : interval);
    }

    function startIdle() {
        stopIdle();
        if (!getConfig().comPort) {
            console.log("[qr:idle] no COM port set — slideshow off");
            return;
        }
        idleActive = true;
        idleFiles = loadIdleFiles();
        idleIndex = 0;
        badFiles.clear();
        tickIdle(idleRun);
    }

    function scheduleResumeIdle(ms) {
        if (resumeTimer) clearTimeout(resumeTimer);
        resumeTimer = setTimeout(() => { resumeTimer = null; startIdle(); }, ms);
    }

    async function showActive(rgbBuffer, { resumeIdleInMs } = {}) {
        stopIdle();
        const shown = await display(rgbBuffer, { repeat: true });
        // A thank-you replaced by the next customer's cart must not bring the slideshow back.
        if (shown && resumeIdleInMs && resumeIdleInMs > 0) scheduleResumeIdle(resumeIdleInMs);
    }

    // ── Commands ─────────────────────────────────────────────────────────────
    //
    // Replaces the old Express app on :9192. The renderer reaches these through
    // Electron IPC (preload `electronAPI.qr` → main → this child's message channel),
    // so there is no listening socket and nothing on the shop LAN — or in any website
    // the cashier happens to browse — can drive the customer-facing display.
    //
    // Names deliberately match the old HTTP paths so logs and greps still line up.
    // The two /config verbs are the one place that could not stay identical.

    const COMMANDS = {
        "health": async () => {
            const cfg = getConfig();
            return {
                ok:       true,
                comPort:  cfg.comPort,
                baudRate: cfg.baudRate || 921600,
                idle:     { running: !!idleTimer, files: idleFiles.length, products: productSlideFiles().length },
            };
        },

        "config:get": async () => getConfig(),

        "config:set": async (payload) => {
            const before = getConfig();
            const updated = setConfig(payload || {});
            console.log("[qr:config] updated:", payload);
            // A new port, folder or speed takes effect now, not at the next restart —
            // and a display that was down gets a fresh first attempt (and log line).
            if (["comPort", "baudRate", "idleFolder", "idleIntervalMs"].some((k) => updated[k] !== before[k])) {
                displayDown = null;
                startIdle();
            }
            if (["idleProducts", "idleProductsMax"].some((k) => updated[k] !== before[k])) void syncProductSlides();
            return { ok: true, config: updated };
        },

        "ports": async () => listComPorts(),

        // Is the configured display actually there? Answers without drawing anything, so
        // the settings page can show it on load and after every save. A serial display
        // cannot be asked "are you alive?", so presence of its COM port is the honest
        // check. Never throws: not-found is an answer, not a fault.
        "display:probe": async () => {
            const cfg = getConfig();
            if (!cfg.comPort) return { connected: false, target: "", detail: "No COM port set." };
            // listComPorts here returns { path, description } objects, unlike thermal's,
            // which returns plain strings. Compare on path.
            const paths = (await listComPorts()).map((p) => p.path);
            const ok = paths.includes(cfg.comPort);
            return {
                connected: ok,
                target: cfg.comPort,
                detail: ok
                    ? `Port present at ${cfg.baudRate || 921600} baud.`
                    : `Port not found. Available: ${paths.join(", ") || "none"}.`,
            };
        },

        "pos/customer": async (payload) => {
            await showActive(await renderCustomer(payload || {}));
            return { ok: true };
        },

        "pos/cart": async (payload) => {
            await showActive(await renderCart(payload || {}));
            return { ok: true };
        },

        "pos/payment": async (payload) => {
            await showActive(await renderPayment(payload || {}));
            return { ok: true };
        },

        "pos/upi": async (payload) => {
            const cfg = getConfig();
            const full = {
                ...payload,
                vpa:              payload?.vpa       || cfg.upiPayeeVpa,
                payeeName:        payload?.payeeName || cfg.upiPayeeName,
                payeeNameDefault: cfg.upiPayeeName,
            };
            if (!full.vpa) throw new Error("vpa missing (set upiPayeeVpa in config or pass in payload)");
            await showActive(await renderUpi(full));
            return { ok: true };
        },

        "pos/product": async (payload) => {
            await showActive(await renderProduct(payload || {}));
            return { ok: true };
        },

        "pos/thankyou": async (payload) => {
            const cfg = getConfig();
            await showActive(await renderThankyou(payload || {}),
                { resumeIdleInMs: Number(cfg.thankyouDurationMs) || 4000 });
            return { ok: true };
        },

        // The shop's offer products, from the counter app. Answers at once; drawing
        // happens in the background and joins the slideshow when each run finishes.
        "idle/products": async (payload) => {
            void setProducts(payload?.products);
            return { ok: true };
        },

        "idle/start": async () => {
            startIdle();
            return { ok: true, files: idleFiles.length };
        },

        "clear": async () => {
            stopIdle();
            await display(await renderBlank(), { repeat: true });
            return { ok: true };
        },
    };

    // A message carrying no `id` is fire-and-forget — the eight POS screen commands are
    // best-effort by contract (see qrDisplay.ts: never surface a failure to the cashier),
    // so they get no reply and only log on failure. `id` is present only for the four
    // settings-page calls that actually need an answer.
    process.on("message", async (msg) => {
        if (!msg || msg.mod !== "qr" || !msg.cmd) return;

        const reply = (body) => {
            if (msg.id && process.send) process.send({ mod: "qr", id: msg.id, ...body });
        };

        const fn = COMMANDS[msg.cmd];
        if (!fn) {
            console.error(`[qr] unknown command: ${msg.cmd}`);
            return reply({ error: `unknown command: ${msg.cmd}` });
        }

        try {
            reply({ result: await fn(msg.payload) });
        } catch (err) {
            console.error(`[qr:${msg.cmd}]`, err.message);
            reply({ error: err.message });
        }
    });

    // ── Start ────────────────────────────────────────────────────────────────

    const cfg = getConfig();
    if (process.send) {
        // Announce readiness. Loading sharp + serialport takes a second or two, and a
        // message that arrives before the handler above is registered is dropped on the
        // floor by Node (no listener, no queue) — so main buffers until it sees this.
        process.send({ mod: "qr", ready: true });
        console.log("[qr] ready on the Electron IPC channel (no HTTP port)");
    } else {
        // Standalone `node index.js` with no IPC channel. The display cannot be driven
        // at all in that mode, so say why rather than idling silently forever.
        console.error("[qr] no IPC channel — start the bridge from Electron (hardwareBridgeManager).");
    }
    console.log(`[qr] COM port: ${cfg.comPort}  baud: ${cfg.baudRate || 921600}`);

    // Create the default folder and write it into the config, so the settings page shows
    // a real path from the first run rather than an empty box the shopkeeper has to guess
    // at. From here on it is an ordinary configured folder: Browse changes it to anywhere
    // else on the PC, and nothing overwrites their choice.
    if (!(cfg.idleFolder && cfg.idleFolder.trim()) && ensureDefaultIdleFolder()) {
        const folder = defaultIdleFolder();
        setConfig({ idleFolder: folder });
        console.log(`[qr] idle folder defaulted to ${folder}`);
    }
    console.log(`[qr] idle folder: ${resolveIdleFolder(getConfig())}`);
    startIdle();
    // Slides from the last list: missing ones redrawn, the rest need no network.
    void syncProductSlides();
}

/**
 * Where the idle slideshow reads its photos from.
 *
 * A configured folder always wins — startup writes `Pictures\shop-ads` into the config
 * on a fresh counter, so this is normally set. The bundled `assets/idle` is the last
 * resort, for the case where that folder could not be created at all.
 */
function resolveIdleFolder(cfg) {
    if (cfg.idleFolder && cfg.idleFolder.trim()) return cfg.idleFolder.trim();
    return path.join(__dirname, "assets", "idle");
}

/** The shop PC's own `Pictures\shop-ads` — where staff drop adverts from Explorer. */
function defaultIdleFolder() {
    return path.join(os.homedir(), "Pictures", "shop-ads");
}

/**
 * Make the default folder on startup so staff find it waiting in Explorer rather than
 * having to create it themselves. Best-effort: a read-only or redirected Pictures folder
 * is not a reason to fail the display, and resolveIdleFolder falls back to the bundled
 * photos anyway.
 */
function ensureDefaultIdleFolder() {
    const folder = defaultIdleFolder();
    try {
        if (!fs.existsSync(folder)) {
            fs.mkdirSync(folder, { recursive: true });
            console.log(`[qr] created idle folder: ${folder}`);
        }
        return true;
    } catch (e) {
        console.warn(`[qr] could not create ${folder}: ${e.message}`);
        return false;
    }
}

module.exports = { start };
