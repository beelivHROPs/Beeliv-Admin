"use client";

/**
 * Lists & Rules on phone (Stage 3, sheet PA_Lists). Three pages on one route, each its own page (no drawers):
 *   index ............ one card of rows, a row per list (icon, name, count · summary, arrow) + Job templates
 *   ?view=<list> ..... that list: summary, rows (name, grey details, Inactive badge right, arrow), Add pill at the end
 *   ?view=<list>&item=<id|new> ... the same add/edit form as desktop (ItemSheet inline), then Deactivate / move
 * Desktop keeps ListsBody's nav + table.
 */
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Can } from "@/components/admin/Can";
import { confirmAction } from "@/components/applicant/ConfirmDialog";
import { Pause } from "@/components/applicant/icons";
import { PaArrow } from "@/components/admin/phone/PaList";
import { StatusChip } from "@/components/client/StatusChip";
import { teamAccessMode } from "@/lib/admin/team-access/mode";
import { createListItem, deleteListItem, editListItem, reorderListItem, toggleListItem } from "@/lib/admin/lists/hooks";
import { nameOf, usageOf, useListsData } from "@/lib/admin/lists/store";
import type { DraftOf, ItemByKey, ListKey, SaveResult } from "@/lib/admin/lists/types";
import { ItemSheet, type AnyDraft } from "./ItemSheet";
import { ruleTitle, SECTIONS, type SectionDef } from "./sections";
import "@/components/admin/phone/pa.css";

type Item = ItemByKey[ListKey];
const idOf = (it: Item) => (it as { id: string }).id;
const isActive = (it: Item) => (it as { active: boolean }).active;

function Tile({ def }: { def: SectionDef }) {
  return (
    <span className="pa-tile-ic" aria-hidden="true">
      <def.icon className="size-[18px]" />
    </span>
  );
}


export function PhoneLists() {
  const params = useSearchParams();
  const view = params.get("view");
  const itemId = params.get("item");
  const def = SECTIONS.find((s) => s.key === view);
  if (def && itemId) return <PhoneItem def={def} itemId={itemId} />;
  if (def) return <PhoneSection def={def} />;
  return <PhoneIndex />;
}

function PhoneIndex() {
  const d = useListsData();
  const pathname = usePathname();
  return (
    <div className="pa pa-body" style={{ gap: 12 }}>
      <p className="pa-sub m-0 whitespace-normal!">{teamAccessMode() === "live" ? "Add the lists Beeliv uses. They start empty." : "These start as samples. Edit them to match how Beeliv works."}</p>
      <div className="pa-card overflow-hidden">
        {SECTIONS.map((s) => {
          const n = (d[s.key] as { active: boolean }[]).filter((x) => x.active).length;
          return (
            <Link key={s.key} href={`${pathname}?view=${s.key}`} className="pa-row">
              <Tile def={s} />
              <span className="min-w-0 flex-1">
                <span className="pa-nm block truncate">{s.nav}</span>
                <span className="pa-sub block truncate">{n} active · {s.summary}</span>
              </span>
              <PaArrow />
            </Link>
          );
        })}
      </div>
      <Can cap="journeyTemplates.manage">
        <div className="pa-card overflow-hidden">
          <Link href="/admin/lists/job-templates" className="pa-row">
            <span className="min-w-0 flex-1">
              <span className="pa-nm block truncate">Job templates</span>
              <span className="pa-sub block truncate">Reusable journeys, documents and screening questions</span>
            </span>
            <PaArrow />
          </Link>
        </div>
      </Can>
    </div>
  );
}

function PhoneSection({ def }: { def: SectionDef }) {
  const d = useListsData();
  const pathname = usePathname();
  const items = d[def.key] as Item[];
  const note = d.history[def.key];
  const base = `${pathname}?view=${def.key}`;
  return (
    <div className="pa pa-body" style={{ gap: 12 }}>
      <p className="pa-sub m-0 whitespace-normal!">{def.summary}</p>
      {items.length === 0 ? (
        <div className="pa-card"><p className="pa-empty">No {def.noun}s yet. Add the first one and it shows up wherever this list is used.</p></div>
      ) : (
        <div className="pa-card overflow-hidden">
          {items.map((it, i) => {
            const name = def.key === "requiredDocuments" ? ruleTitle(it as ItemByKey["requiredDocuments"]) : nameOf(def.key, it, d);
            const used = usageOf(def.key, idOf(it), d);
            const details = [
              ...def.cols.map((c) => <span key={c.label}>{c.cell(it, d)}</span>),
              def.key === "requiredDocuments" ? null : <span key="used">{used > 0 ? `Used in ${used}` : "Not used yet"}</span>,
            ].filter(Boolean).flatMap((n, j) => (j ? [" · ", n] : [n]));
            return (
              <Link key={idOf(it)} href={`${base}&item=${encodeURIComponent(idOf(it))}`} className={`pa-row ${isActive(it) ? "" : "opacity-70"}`}>
                <span className="min-w-0 flex-1">
                  <span className="pa-nm block truncate">{def.ordered ? `${i + 1}. ` : ""}{name}</span>
                  <span className="pa-sub block truncate [&_*]:inline! [&_br]:hidden! [&_span_span]:ml-1">{details}</span>
                </span>
                {isActive(it) ? null : <StatusChip tone="mute">Inactive</StatusChip>}
                <PaArrow />
              </Link>
            );
          })}
        </div>
      )}
      <p className="pa-sub m-0 whitespace-normal!">{note ? `Last changed by ${note.by}.` : "Not changed yet. These are the starting samples."}</p>
      <Link href={`${base}&item=new`} className="pa-pbtn flex w-full items-center justify-center">Add {def.noun}</Link>
    </div>
  );
}

function PhoneItem({ def, itemId }: { def: SectionDef; itemId: string }) {
  const d = useListsData();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const items = d[def.key] as Item[];
  const index = items.findIndex((x) => idOf(x) === itemId);
  const item = itemId === "new" ? null : (items[index] ?? null);
  if (itemId !== "new" && !item) return <div className="pa pa-body"><div className="pa-card"><p className="pa-empty">This {def.noun} could not be found.</p></div></div>;
  const back = () => router.back();

  async function save(draft: AnyDraft): Promise<SaveResult> {
    const r = item ? await editListItem(def.key, idOf(item), draft as DraftOf<ListKey>) : await createListItem(def.key, draft as DraftOf<ListKey>);
    if (r.ok) back();
    return r;
  }
  async function remove(): Promise<SaveResult> {
    const r = await deleteListItem(def.key, itemId);
    if (r.ok) back();
    return r;
  }
  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    await fn();
    setBusy(false);
  }

  async function toggle(it: Item) {
    if (isActive(it)) {
      const used = usageOf(def.key, itemId, d);
      const name = def.key === "requiredDocuments" ? ruleTitle(it as ItemByKey["requiredDocuments"]) : nameOf(def.key, it, d);
      const ok = await confirmAction({
        tone: "caution",
        icon: Pause,
        title: `Deactivate ${name}?`,
        description: used > 0 ? `It is used in ${used} ${used === 1 ? "place" : "places"}. Those records keep it, but it can no longer be picked for new ones.` : "It can no longer be picked for new records. You can reactivate it any time.",
        confirmLabel: "Deactivate",
        cancelLabel: "Keep it",
      });
      if (!ok) return;
    }
    await run(() => toggleListItem(def.key, itemId, !isActive(it)));
  }

  return (
    <div className="pa pa-body" style={{ gap: 12 }}>
      <ItemSheet inline key={`${def.key}-${itemId}`} target={{ key: def.key, noun: def.noun, item }} onClose={back} onSave={save} onRemove={remove} />
      {item ? (
        <div className="pa-card overflow-hidden">
          {def.ordered ? (
            <>
              <button type="button" className="pa-kv w-full text-left disabled:opacity-40" disabled={busy || index === 0} onClick={() => void run(() => reorderListItem(def.key, itemId, -1))}><span>Move up</span><b>{index + 1} of {items.length}</b></button>
              <button type="button" className="pa-kv w-full text-left disabled:opacity-40" disabled={busy || index === items.length - 1} onClick={() => void run(() => reorderListItem(def.key, itemId, 1))}><span>Move down</span><b /></button>
            </>
          ) : null}
          <button type="button" className="pa-kv w-full text-left" disabled={busy} onClick={() => void toggle(item)}>
            <span className={isActive(item) ? "text-(--ap-rose)!" : ""}>{isActive(item) ? "Deactivate" : "Reactivate"}</span>
            <PaArrow />
          </button>
        </div>
      ) : null}
    </div>
  );
}
