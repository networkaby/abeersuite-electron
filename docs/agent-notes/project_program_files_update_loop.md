---
name: Program Files counters need an admin to update
description: all-users installs loop on the same version silently; since 2026-12-13 the app asks for an admin and new installs are per-user only
type: project
---

Counter 21 (installed in C:\Program Files\AbeerSuite, Windows user without write rights) downloaded 1.20.1, ran the silent installer, came back on the old version and repeated it (seen 2026-12-13). The silent installer needs a UAC prompt nobody answers, and the staged swap fails with EPERM.

Fix (2026-12-13): updateManager sets `needsAdmin` when the program folder is not writable. Then nothing installs by itself, no countdown, and UpdatePrompt shows "needs an administrator" with a visible-installer button. build/installer.nsh `customInstallMode` forces "only for me" on fresh installs; an existing all-users copy still updates in place. main.ts keeps the previous run's log as `main.prev.log`.

**Why:** without these, an all-users counter loops forever and the log of the failed attempt is wiped by the restart.

**How to apply:** to move a Program Files counter to per-user, uninstall and reinstall it with a build from after this fix. Check `main.prev.log` when diagnosing anything that happened before a restart.
