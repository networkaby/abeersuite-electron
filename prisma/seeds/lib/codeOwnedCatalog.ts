// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// CODE-OWNED CATALOG — the seed data that belongs to the CODE, not to any
// client's configuration. Used by:
//
//   • bootstrap-seed.ts   (`pnpm seed:generic`, fresh install) — the permission
//     list, the XOR checks and the portal-profile columns.
//   • sync-permissions.ts (`pnpm prisma db seed`) — the permission list.
//
// This module owns:
//   1. The Permission catalog re-export (definitions — grants live in the DB)
//   2. The Phone/Email XOR CHECK constraints (raw DDL, not data)
//   3. The portal-profile columns backfill
// Add new permissions in src/shared/lib/auth/permissionCatalog.ts (single source), never inline in either seed.
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

import type { Pool } from "pg";
// The catalog itself lives in src/shared so the app can create rows on first use
// (see ensurePermissions.ts). Re-exported here so both seeds keep importing from
// this file.
export { PERMISSION_CATALOG, type PermissionSeed } from "../../../src/shared/lib/auth/permissionCatalog";

// ── XOR CHECK constraints (raw DDL) ─────────────────────────────────────────
export async function ensureXorCheck(pool: Pool, table: "Phone" | "Email", constraintName: string) {
    const { rows } = await pool.query(
        `SELECT conname FROM pg_constraint WHERE conname = $1`,
        [constraintName],
    );
    if (rows.length > 0) return;
    await pool.query(
        `ALTER TABLE "${table}" ADD CONSTRAINT "${constraintName}"
         CHECK (("personId" IS NULL) <> ("companyId" IS NULL))`,
    );
}

/**
 * Portal profile columns (2026-09-07) — the data-move half of a schema change.
 *
 * Adds `Person.avatarUrl` and `Phone/Email.verifiedAt` and backfills
 * `verifiedAt` — every contact that exists today was typed in by staff who met
 * the customer, so all of them count as verified. Idempotent: every step is
 * IF NOT EXISTS / WHERE NULL. (The one-time copy of the old social photo onto
 * the Person went with the Social tables, 2026-12-04.)
 */
export async function ensurePortalProfileColumns(pool: Pool) {
    await pool.query(`ALTER TABLE "Person" ADD COLUMN IF NOT EXISTS "avatarUrl" TEXT`);
    await pool.query(`ALTER TABLE "Phone"  ADD COLUMN IF NOT EXISTS "verifiedAt" TIMESTAMP(3)`);
    await pool.query(`ALTER TABLE "Email"  ADD COLUMN IF NOT EXISTS "verifiedAt" TIMESTAMP(3)`);

    // Rows created before the column existed pre-date the portal's self-service
    // add, so they are staff-entered → verified as of when they were created.
    await pool.query(`UPDATE "Phone" SET "verifiedAt" = "createdAt" WHERE "verifiedAt" IS NULL`);
    await pool.query(`UPDATE "Email" SET "verifiedAt" = "createdAt" WHERE "verifiedAt" IS NULL`);
}
