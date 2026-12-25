---
name: restore-dev-db
description: Clean the local PostgreSQL `abeersuite_dev` database and restore the latest `.dump` backup from `C:\Users\User\Dropbox\Apps\smx-backups\` (including subfolders like `smx-backups-counter\`), then verify table and row counts. Use when the owner says "restore dev db", "restore latest backup", "reset dev db from backup", "do it again" (after a backup restore), or runs /restore-dev-db. Strictly local dev only — never touches production or remote databases.
---

# Restore Dev DB — load the latest backup into `abeersuite_dev`

Restores a PostgreSQL custom-format `.dump` backup into the **local** `abeersuite_dev` database cleanly from scratch.

## Ground rules

- **Local dev only.** Target is strictly `localhost:5432` database `abeersuite_dev`. Never run `DROP DATABASE` or `pg_restore` against Supabase, a pooled URL, or any remote host.
- **Confirm the dump file before dropping** `abeersuite_dev` if the owner did not name a specific file (show the newest matches and ask which one, recommending the latest).
- **One command per `DROP DATABASE` / `CREATE DATABASE`.** Postgres refuses `DROP DATABASE` inside a multi-statement transaction block.
- **Expected warning:** `pg_restore` normally exits with code `1` and one ignored error: `ERROR: schema "public" already exists`. Report any *other* errors clearly.

## Defaults

| Setting | Value |
| --- | --- |
| Backup root | `C:\Users\User\Dropbox\Apps\smx-backups` (search recursively) |
| Target host / port | `localhost:5432` |
| Target database | `abeersuite_dev` |
| Postgres user | `postgres` (default local password `postgres`, or use `$env:PGPASSWORD` if set) |
| Tool fallback path | `C:\Program Files\PostgreSQL\17\pgAdmin 4\runtime\` |

## The steps

### 1. Find the latest backup `.dump` file(s)

Search recursively so both root backups and `smx-backups-counter\` cron dumps are included:

```powershell
Get-ChildItem -Path "C:\Users\User\Dropbox\Apps\smx-backups" -Recurse -Filter "*.dump" |
  Sort-Object LastWriteTime -Descending |
  Select-Object -First 6 FullName, LastWriteTime, Length
```

- If the owner named a specific file (with or without `.dump`), locate that exact file.
- If the owner did not name a file, list the newest few matches and confirm which `.dump` file to restore before dropping `abeersuite_dev`.

### 2. Locate `psql` and `pg_restore`

Check `PATH` first, then fall back to the pgAdmin 4 runtime folder installed with PostgreSQL 17:

```powershell
$psql = (Get-Command psql -ErrorAction SilentlyContinue)?.Source
$pgRestore = (Get-Command pg_restore -ErrorAction SilentlyContinue)?.Source
if (-not $psql) { $psql = "C:\Program Files\PostgreSQL\17\pgAdmin 4\runtime\psql.exe" }
if (-not $pgRestore) { $pgRestore = "C:\Program Files\PostgreSQL\17\pgAdmin 4\runtime\pg_restore.exe" }
```

### 3. Drop, recreate, and restore `abeersuite_dev`

Run each SQL command as its own `-c` invocation:

```powershell
$env:PGPASSWORD = if ($env:PGPASSWORD) { $env:PGPASSWORD } else { "postgres" }
$dump = "<FULL_PATH_TO_DUMP>"

& $psql -h localhost -p 5432 -U postgres -d postgres -c "DROP DATABASE IF EXISTS abeersuite_dev WITH (FORCE);"
& $psql -h localhost -p 5432 -U postgres -d postgres -c "CREATE DATABASE abeersuite_dev;"
& $pgRestore -h localhost -p 5432 -U postgres -d abeersuite_dev --no-owner "$dump"
```

### 4. Verify the restore

```powershell
& $psql -h localhost -p 5432 -U postgres -d abeersuite_dev `
  -c "SELECT count(*) AS total_tables FROM information_schema.tables WHERE table_schema = 'public';" `
  -c 'SELECT ''User'' AS tbl, count(*) FROM "User" UNION ALL SELECT ''Branch'', count(*) FROM "Branch" UNION ALL SELECT ''InvProduct'', count(*) FROM "InvProduct";'
```

### 5. Report

Reply concisely with:
1. Database reset confirmation (`localhost:5432/abeersuite_dev`).
2. Exact backup file path restored (and whether only the expected `schema "public" already exists` warning occurred, or any real errors).
3. Table count in `public` and the sample row counts (`User`, `Branch`, `InvProduct`).
