import "server-only";
import { backupWorkflowFile, triggerWorkflow } from "@/shared/lib/backup/githubDispatch";
import { makeBackupFileName } from "@/shared/lib/backup/dropbox";
import { projectRefFromDbUrl } from "@/shared/lib/backup/dbUrl";
import { primaryAndStandbys } from "@/shared/lib/db/dbPrimary";
import { markCopyFinished, markCopyStarted } from "@/shared/lib/db/dbSwitch.server";
import type { DbId } from "@/shared/lib/db/dbTargets";

/**
 * Dispatch one backup run that dumps the primary to Dropbox and restores that dump into
 * every standby, or only into `into` (backup.yml `standby_db`, "DB2,DB3"). Shared by the
 * nightly cron and the "Copy into … now" button, so both start a copy the same way:
 * "copy started" on the primary's `_db_switch` row first, "failed" if the dispatch
 * itself fails. The run reports the finish to /api/cron/db-copied.
 *
 * Addresses never leave: the workflow gets LABELS (DB1 / DB2 / DB3) and picks its own secret,
 * and refuses to copy into a database that is not read-only.
 */
export async function dispatchBackupWithCopy(opts: {
    source: "cron" | "manual";
    domain: string;
    into?: DbId;
}): Promise<{ fileName: string; copyInto: DbId[] }> {
    const { primary, standbys } = primaryAndStandbys();
    const copyInto = standbys.map((t) => t.id).filter((id) => !opts.into || id === opts.into);
    const fileName = makeBackupFileName({
        domain: opts.domain,
        projectRef: projectRefFromDbUrl(primary.direct),
        source: opts.source,
    });
    const inputs: Record<string, string> = {
        source: opts.source,
        domain: opts.domain,
        source_db: primary.id,
        file_name: fileName,
    };

    if (copyInto.length > 0) {
        inputs.standby_db = copyInto.join(",");
        await markCopyStarted(copyInto, fileName);
    }

    try {
        await triggerWorkflow(await backupWorkflowFile(), inputs);
    } catch (err) {
        for (const id of copyInto) await markCopyFinished(id, false).catch(() => {});
        throw err;
    }
    return { fileName, copyInto };
}
