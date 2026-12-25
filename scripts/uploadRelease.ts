/**
 * Puts one finished build on one GitHub repo. The release stays a draft until all its
 * files are there, so a counter never sees half of one, and every try continues that
 * draft - a dropped connection costs one upload, not a new build.
 */
export interface UploadJob {
    /** Runs `gh` against the target repo and returns its output. Throws when gh fails. */
    gh: (...args: string[]) => string;
    tagName: string;
    title: string;
    notesFile: string;
    files: string[];
    prerelease: boolean;
    /** A retry leaves a repo that already has the release alone; a first run must not find one. */
    skipPublished: boolean;
    wait: (ms: number) => void;
    log: (message: string) => void;
}

/** Waits before the 2nd, 3rd and 4th try. */
const WAITS_MS = [5_000, 15_000, 30_000];

export function uploadRelease(job: UploadJob): "published" | "already" {
    const { gh, tagName } = job;
    for (let tries = 0; ; tries++) {
        let published = false;
        try {
            const list = JSON.parse(gh("release", "list", "--limit", "100", "--json", "tagName,isDraft")) as { tagName: string; isDraft: boolean }[];
            const existing = list.find((r) => r.tagName === tagName);
            published = !!existing && !existing.isDraft;
            if (!published) {
                if (!existing) {
                    gh("release", "create", tagName, "--verify-tag", "--draft", "--title", job.title, "--notes-file", job.notesFile,
                        ...(job.prerelease ? ["--prerelease"] : []));
                }
                gh("release", "upload", tagName, ...job.files, "--clobber");
                gh("release", "edit", tagName, "--draft=false");
                return "published";
            }
        } catch (e) {
            const pause = WAITS_MS[tries];
            if (pause === undefined) throw e;
            job.log(`Try ${tries + 1} failed: ${(e as Error).message.split("\n")[0]} - trying again in ${pause / 1000} s.`);
            job.wait(pause);
            continue;
        }
        // Published after a failed try: our last step went through and only its answer was lost.
        if (tries > 0) return "published";
        if (job.skipPublished) return "already";
        throw new Error(`${tagName} is already published there.`);
    }
}
