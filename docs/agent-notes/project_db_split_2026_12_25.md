---
name: project_db_split_2026_12_25
description: On 2026-12-25 DB1 and DB2 both took saves for a while (old Vercel deployment with a wrong primary); DB1 is the true copy, DB3 is to become primary.
type: project
---

2026-12-25: the owner moved Vercel accounts (limit hit) and an old deployment with a wrong
`.env` named DB2 primary, so its migrate step made DB2 writable. Row compare that day: DB1
is complete (newest migrations, 3D tables, stock-check run); only DB2 had one person's
attendance (about 4:37 pm IST) and a few time stamps. No voucher differed. The office was
back on DB1 the same evening.

**Why:** any deployment, on any Vercel account, opens the database it names as primary.
**How to apply:** two databases showing "writable" on the Databases card = stop, compare
rows before any copy. The owner is adding DB3 to make it primary; check
`NEXT_PUBLIC_DB_PRIMARY` in `.env` before running a script, it can lag behind Vercel.
