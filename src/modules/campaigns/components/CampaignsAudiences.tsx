"use client";

import { useEffect, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { Pencil, Plus, Trash2, UsersRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { extractApiError } from "@/shared/lib/api/extractApiError";
import { confirmAction } from "@/shared/lib/ui/confirmStore";
import {
  EMPTY_RULES,
  type AudienceRules,
  type FilterKind,
} from "../lib/audience";
import CampaignsHeader from "./CampaignsHeader";
import CustomerFilterEditor, {
  type FilterDraft,
  type FilterOptions,
  type FilterPreview,
} from "./CustomerFilterEditor";

type Segment = {
  key: string;
  family: string;
  label: string;
  hint: string;
  count: number;
  id?: number;
  rules?: AudienceRules;
};
type Aud = {
  id: number;
  name: string;
  rules: AudienceRules;
  summary: string;
  count: number;
};
type Data = FilterOptions & { audiences: Aud[]; canEdit: boolean };

/**
 * Campaigns → Audiences. Segments tab: automatic segments plus "My segments"
 * staff save, each with a live count — a report of the customer base.
 * Audiences tab: saved audiences, built from segments and filters; Broadcast
 * picks one. Segments and audiences share one filter screen.
 */
export default function CampaignsAudiences() {
  const [tab, setTab] = useState<"audiences" | "segments">("segments");
  const [data, setData] = useState<Data | null>(null);
  const [segments, setSegments] = useState<Segment[] | null>(null);
  const [reload, setReload] = useState(0);
  const [draft, setDraft] = useState<FilterDraft | null>(null);
  const [preview, setPreview] = useState<FilterPreview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    axios
      .get<Data>("/api/campaigns/audiences")
      .then((r) => {
        setData(r.data);
        setLoadError(null);
      })
      .catch((e) =>
        setLoadError(extractApiError(e, "Could not load audiences")),
      );
    axios
      .get<{ segments: Segment[] }>("/api/campaigns/segments")
      .then((r) => setSegments(r.data.segments))
      .catch((e) => toast.error(extractApiError(e, "Could not load segments")));
  }, [reload]);

  const open = (
    kind: FilterKind,
    id: number | null = null,
    name = "",
    rules: AudienceRules = EMPTY_RULES,
  ) => {
    setPreview(null);
    setDraft({ kind, id, name, rules });
  };

  function saved() {
    setDraft(null);
    setPreview(null);
    setReload((n) => n + 1);
  }

  async function remove(kind: FilterKind, id: number, name: string) {
    const word = kind === "SEGMENT" ? "segment" : "audience";
    const ok = await confirmAction({
      title: `Delete "${name}"?`,
      body:
        kind === "SEGMENT"
          ? "Only the saved filters go; no customer is changed. An audience that picked it then matches nobody for that part."
          : "Only the saved filters go; no customer is changed.",
      confirmLabel: "Delete",
    });
    if (!ok) return;
    try {
      await axios.delete(`/api/campaigns/audiences/${id}`);
      toast.success(`Deleted the ${word}`);
      if (draft?.id === id) setDraft(null);
      setReload((n) => n + 1);
    } catch (e) {
      toast.error(extractApiError(e, `Could not delete the ${word}`));
    }
  }

  const canEdit = data?.canEdit ?? false;
  const families = [...new Set((segments ?? []).map((s) => s.family))];

  return (
    <ScrollArea className="h-full" type="always">
      <div className="space-y-3 p-4">
        <CampaignsHeader
          icon={UsersRound}
          title="Audiences"
          description="Segments sort every customer — automatic ones and your own. Build an audience from segments and filters when you need to send; Broadcast picks one. People who said no on a channel are left out when sending."
          actions={
            canEdit && (
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  onClick={() => {
                    setTab("segments");
                    open("SEGMENT");
                  }}
                >
                  <Plus className="size-4" /> Add segment
                </Button>
                <Button
                  onClick={() => {
                    setTab("audiences");
                    open("AUDIENCE");
                  }}
                >
                  <Plus className="size-4" /> New audience
                </Button>
              </div>
            )
          }
        />

        <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
          <TabsList>
            <TabsTrigger value="segments">Segments</TabsTrigger>
            <TabsTrigger value="audiences">Audiences</TabsTrigger>
          </TabsList>
        </Tabs>

        <div className={draft ? "grid gap-4 lg:grid-cols-[1fr_30rem]" : ""}>
          <div className="min-w-0 space-y-4">
            {tab === "segments" ? (
              !segments ? (
                <p className="text-sm text-muted-foreground">
                  Counting customers…
                </p>
              ) : (
                families.map((fam) => (
                  <div key={fam} className="space-y-1.5">
                    <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      {fam}
                    </h2>
                    <div
                      className={`grid gap-1.5 sm:grid-cols-2 ${draft ? "xl:grid-cols-3" : "md:grid-cols-3 xl:grid-cols-5 2xl:grid-cols-6"}`}
                    >
                      {segments
                        .filter((s) => s.family === fam)
                        .map((s) => (
                          <div
                            key={s.key}
                            className={`flex flex-col gap-0.5 rounded-md border bg-background/60 px-2.5 py-1.5 ${draft?.id != null && draft.id === s.id ? "bg-muted/50" : ""}`}
                          >
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="truncate text-sm font-medium">
                                {s.label}
                              </span>
                              <span className="tabular-nums font-semibold">
                                {s.count.toLocaleString("en-IN")}
                              </span>
                            </div>
                            <span
                              className="truncate text-[11px] text-muted-foreground"
                              title={s.hint}
                            >
                              {s.hint}
                            </span>
                            {canEdit && (
                              <div className="mt-auto flex h-6 items-center gap-1">
                                <Button
                                  variant="link"
                                  size="sm"
                                  className="h-auto p-0 text-xs"
                                  onClick={() => {
                                    setTab("audiences");
                                    open("AUDIENCE", null, s.label, {
                                      ...EMPTY_RULES,
                                      segments: [s.key],
                                    });
                                  }}
                                >
                                  Make an audience from this
                                </Button>
                                {s.id != null && s.rules && (
                                  <>
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="ml-auto size-6"
                                      aria-label={`Edit ${s.label}`}
                                      onClick={() =>
                                        open(
                                          "SEGMENT",
                                          s.id!,
                                          s.label,
                                          s.rules!,
                                        )
                                      }
                                    >
                                      <Pencil className="size-3.5" />
                                    </Button>
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="size-6"
                                      aria-label={`Delete ${s.label}`}
                                      onClick={() =>
                                        remove("SEGMENT", s.id!, s.label)
                                      }
                                    >
                                      <Trash2 className="size-3.5" />
                                    </Button>
                                  </>
                                )}
                              </div>
                            )}
                          </div>
                        ))}
                    </div>
                  </div>
                ))
              )
            ) : (
              <div className="rounded-lg border">
                {loadError && !data ? (
                  <p className="p-4 text-sm text-destructive">{loadError}</p>
                ) : !data ? (
                  <p className="p-4 text-sm text-muted-foreground">Loading…</p>
                ) : data.audiences.length === 0 ? (
                  <p className="p-4 text-sm text-muted-foreground">
                    No audiences yet. Press New audience, or start from a
                    segment.
                  </p>
                ) : (
                  <ul className="divide-y">
                    {data.audiences.map((a) => (
                      <li
                        key={a.id}
                        className={`flex items-center gap-3 p-3 ${draft?.id === a.id ? "bg-muted/50" : ""}`}
                      >
                        <button
                          type="button"
                          className="min-w-0 flex-1 text-left"
                          disabled={!canEdit}
                          onClick={() =>
                            open("AUDIENCE", a.id, a.name, a.rules)
                          }
                        >
                          <div className="font-medium">{a.name}</div>
                          <div className="truncate text-xs text-muted-foreground">
                            {a.summary}
                          </div>
                        </button>
                        <span className="shrink-0 tabular-nums text-sm font-semibold">
                          {a.count.toLocaleString("en-IN")}
                        </span>
                        {canEdit && (
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Delete ${a.name}`}
                            onClick={() => remove("AUDIENCE", a.id, a.name)}
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {draft && preview && preview.sample.length > 0 && (
              <div className="rounded-lg border">
                <div className="border-b px-3 py-2 text-sm font-medium">
                  Who is in it — latest {preview.sample.length} of{" "}
                  {preview.count.toLocaleString("en-IN")}
                </div>
                <ul className="divide-y text-sm">
                  {preview.sample.map((p) => (
                    <li
                      key={p.id}
                      className="flex justify-between gap-2 px-3 py-1.5"
                    >
                      <span className="truncate">{p.name}</span>
                      <span className="tabular-nums text-muted-foreground">
                        {p.phones[0]?.phone ?? ""}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {draft && data && (
            <CustomerFilterEditor
              key={`${draft.kind}:${draft.id ?? "new"}:${draft.name}`}
              draft={draft}
              options={data}
              onPreview={setPreview}
              onSaved={saved}
              onCancel={() => {
                setDraft(null);
                setPreview(null);
              }}
            />
          )}
        </div>
      </div>
    </ScrollArea>
  );
}
