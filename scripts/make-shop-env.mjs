// Makes .env.shop_vercel from .env.office_vercel, keeping only the keys the shop
// site (APP_MODE=public) really uses. Run in the project folder:  node scripts/make-shop-env.mjs
import fs from "node:fs";

const SRC = ".env.office_vercel";
const OUT = ".env.shop_vercel";

const KEEP = [
    "APP_MODE", "NEXT_PUBLIC_SITE_URL",
    "NEXT_PUBLIC_DB_PRIMARY", "DATABASE_URL_1", "DIRECT_URL_1", "DATABASE_URL_2", "DIRECT_URL_2", "DATABASE_URL_3", "DIRECT_URL_3",
    "NEXT_PUBLIC_SUPABASE_URL_1", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY_1",
    "NEXT_PUBLIC_SUPABASE_URL_2", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY_2",
    "NEXT_PUBLIC_SUPABASE_URL_3", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY_3",
    "AUTH_SECRET", "SCRAMBLE_KEY_SECRET",
    "META_WA_ACCESS_TOKEN", "META_WA_PHONE_NUMBER_ID", "META_WA_BUSINESS_ACCOUNT_ID",
    "WA_OTP_TEMPLATE", "WA_OTP_LANG", "WA_OTP_BUTTON",
    "HANU_OTP_TEMPLATE_ID", "HANU_OTP_API_KEY", "MINIMOTH_API_KEY",
    "FIREBASE_SERVICE_ACCOUNT_JSON", "NEXT_PUBLIC_FIREBASE_API_KEY", "NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN",
    "NEXT_PUBLIC_FIREBASE_PROJECT_ID", "NEXT_PUBLIC_FIREBASE_APP_ID",
    "NEXT_PUBLIC_VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT",
    "RESEND_API_KEY", "EMAIL_FROM",
    "RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET",
    "PAYU_MERCHANT_KEY", "PAYU_MERCHANT_SALT", "CASHFREE_APP_ID", "CASHFREE_SECRET_KEY",
    "SHIPROCKET_EMAIL", "SHIPROCKET_PASSWORD", "SHIPROCKET_WEBHOOK_TOKEN",
    "SHIPWAY_USERNAME", "SHIPWAY_LICENSE",
    "CLOUDFLARE_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY",
    "NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET", "SHOP_3D_URL",
    "NEXT_PUBLIC_SENTRY_DSN", "SENTRY_AUTH_TOKEN",
];

if (!fs.existsSync(SRC)) { console.error(`${SRC} not found in this folder.`); process.exit(1); }
if (fs.existsSync(OUT)) { console.error(`${OUT} already exists — rename or delete it first.`); process.exit(1); }

// Parse KEY=value lines; a value in quotes may run over several lines (FIREBASE JSON).
const text = fs.readFileSync(SRC, "utf8").replace(/\r\n/g, "\n");
const found = new Map();
const re = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*("(?:[^"\\]|\\.)*"|'[^']*'|[^\n]*)/gm;
for (const m of text.matchAll(re)) found.set(m[1], m[2]);

const lines = ["# Shop site (shop.networkservice.in) — made from .env.office_vercel by make-shop-env.mjs", ""];
const missing = [];
for (const k of KEEP) {
    if (k === "APP_MODE") { lines.push("APP_MODE=public"); continue; }
    if (found.has(k)) lines.push(`${k}=${found.get(k)}`); else missing.push(k);
}
fs.writeFileSync(OUT, lines.join("\n") + "\n");

const dropped = [...found.keys()].filter((k) => !KEEP.includes(k));
console.log(`Wrote ${OUT} with ${lines.length - 2} keys.`);
console.log(`\nLeft out (office only, ${dropped.length}):\n  ${dropped.join("\n  ") || "-"}`);
console.log(`\nNot in office file — add by hand if the shop needs it (${missing.length}):\n  ${missing.join("\n  ") || "-"}`);
console.log(`\nCHECK: NEXT_PUBLIC_SITE_URL must be the SHOP address, not the office one.`);
