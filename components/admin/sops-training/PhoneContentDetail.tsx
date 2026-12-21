"use client";

/**
 * Stage 3 phone page for one SOP / training course / agreement. Same data and actions as the desktop page
 * (useContent + useContentActions); only the phone layout is new. Built in the approved PhoneJob pattern:
 *   header card ..... kind tile, title, "SOP · category · version", status badge on the right
 *   3 tiles ......... tracking counts; each opens the Tracking sub-page
 *   Details ......... the desktop Overview facts
 *   open rows ....... Content, PDF and video, Tracking, Versions, Activity, How staff see this, Edit: each its own
 *                     sub-page (?view=), the top bar carries the heading (lead 2026-12-21: one back arrow, heading, bell)
 *   "..." ........... every other allowed action (unpublish, archive, delete permanently)
 *   end pill ........ Publish / Restore as draft, at the END of the page (never floating)
 */
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ActionsMenu } from "@/components/admin/applicants/ActionsMenu";
import { useUrlParams } from "@/components/admin/applicants/url";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { COVER_ROUND, TopbarMenu } from "@/components/admin/PhoneDetail";
import { PA_ICON, PaArrow, PaEmpty, PaPills, PaTile } from "@/components/admin/phone/PaList";
import "@/components/admin/phone/pa.css";
import { useIsPhone } from "@/components/admin/phone/useIsPhone";
import { confirmAction } from "@/components/applicant/ConfirmDialog";
import { StatusChip, type ChipTone } from "@/components/client/StatusChip";
import { contentIsLive, deleteContentForever } from "@/lib/admin/sops-training/service";
import { useContent, useContentConfig } from "@/lib/admin/sops-training/hooks";
import type { ContentAction, ContentDetail, ContentStatus, TrackStatus } from "@/lib/admin/sops-training/types";
import { useContentActions } from "./actions";
import { ContentDetailView } from "./ContentDetailView";
import { ACTION_LABEL, contentEditHref, DONE_LABEL, formatIso, formatSize, formatYmd, KIND_ONE, listHref, staffHref, STATUS_LABEL, TRACK_FILTERS, TRACK_LABEL, TRACK_TONE } from "./meta";
import { ActivityTimeline, CompletionBar } from "./parts";
import { StaffContentPreview } from "./StaffContentPreview";

const PRIMARY: ContentAction[] = ["publish", "restore"];
const STATUS_TONE: Record<ContentStatus, ChipTone> = { published: "ok", draft: "warn", archived: "mute" };
const SAVED_TEXT: Record<string, string> = {
  draft: "Saved as a draft.",
  updated: "Your changes were saved.",
  version: "Saved as a new draft version. Staff keep seeing the published version until you publish this one.",
  published: "Published. Staff in the audience can now open it.",
  created: "Saved as a draft.",
};
// Short phone badges so a long one never squeezes the name (lead rule: badge on the right, name on one line).
const PHONE_TRACK: Partial<Record<TrackStatus, string>> = { reaccept: "Accept again", pending: "Not yet" };
const TYPE_LABEL = { course: "Course", video: "Video", document: "Document", practical: "Practical" } as const;

type View = "content" | "files" | "tracking" | "versions" | "activity" | "preview";
export const CONTENT_VIEWS: Record<View, string> = { content: "Content", files: "PDF and video", tracking: "Tracking", versions: "Versions", activity: "Activity", preview: "How staff see this" };

const Ic = ({ d }: { d: ReactNode }) => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const ICONS = {
  list: <Ic d={<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" />} />,
  clip: <Ic d={<path d="M21 12.5l-8.5 8.5a5 5 0 0 1-7-7L14 5.5a3.5 3.5 0 0 1 5 5L10.5 19a2 2 0 0 1-3-3L15 8.5" />} />,
  people: <Ic d={<><circle cx="9" cy="8" r="4" /><path d="M2 21c1-4 4-6 7-6s6 2 7 6M17 11a3 3 0 1 0 0-6M22 21c-.5-3-2-4.5-4-5" /></>} />,
  layers: <Ic d={<path d="M12 3l9 5-9 5-9-5zM3 13l9 5 9-5" />} />,
  clock: <Ic d={<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>} />,
  eye: <Ic d={<><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>} />,
  pen: <Ic d={<path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4" />} />,
};

function OpenRow({ href, icon, title, sub }: { href: string; icon: ReactNode; title: string; sub?: string }) {
  return (
    <Link href={href} className="pa-row" style={{ minHeight: 64 }} scroll>
      <span className="flex size-9 flex-none items-center justify-center rounded-xl bg-[#f3f0f5] text-[#4a434c]">{icon}</span>
      <span className="min-w-0 flex-1"><span className="pa-nm">{title}</span>{sub ? <span className="pa-sub">{sub}</span> : null}</span>
      <PaArrow />
    </Link>
  );
}

function Kv({ rows }: { rows: [string, ReactNode][] }) {
  return <div className="pa-card">{rows.map(([k, v]) => <div key={k} className="pa-kv"><span>{k}</span><b className="text-right break-words">{v}</b></div>)}</div>;
}

const Cap = ({ children }: { children: ReactNode }) => <p className="pa-cap" style={{ margin: "4px 0 -4px" }}>{children}</p>;

function tiles(d: ContentDetail): [string, number][] {
  const c = d.counts;
  const n = (s: TrackStatus) => d.assignees.filter((a) => a.status === s).length;
  return d.kind === "agreement" ? [["Must accept", c.assigned], ["Accepted", c.done], ["Not yet", n("pending")]] : [["Assigned", c.assigned], [DONE_LABEL[d.kind], c.done], ["Overdue", c.overdue]];
}

export function PhoneContentDetail({ id }: { id: string }) {
  const live = useContent(id);
  const url = useUrlParams();
  const router = useRouter();
  const view = (Object.keys(CONTENT_VIEWS) as View[]).find((k) => k === url.get("view")) ?? null;
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(() => {
    const t = SAVED_TEXT[url.get("saved")];
    return t ? { kind: "ok", text: t } : null;
  });
  const actions = useContentActions({
    onDone: (d, text) => { live.setData(d); setNotice({ kind: "ok", text }); },
    onError: (text) => setNotice({ kind: "error", text }),
  });

  if (live.status === "error") return <div className="pa pa-body"><div className="pa-card"><p className="pa-empty">We could not load this item. Check your connection and try again.</p><div className="px-3.5 pb-3.5"><button type="button" className="pa-gbtn" onClick={live.retry}>Try again</button></div></div></div>;
  if (live.status === "restricted") return <div className="pa pa-body"><div className="pa-card"><p className="pa-empty">Your role cannot open this item.</p></div></div>;
  if (live.status === "empty") return <div className="pa pa-body"><div className="pa-card"><p className="pa-empty">We can&apos;t find that item. It may not exist, or it is outside your scope.</p></div></div>;
  const d = live.data;
  if (!d) return <div className="pa pa-body" role="status" aria-label="Loading"><div className="ap-shimmer h-20 rounded-2xl" /><div className="ap-shimmer h-20 rounded-2xl" /><div className="ap-shimmer h-60 rounded-2xl" /></div>;

  if (view) return <SubPage d={d} view={view} />;

  const base = `/admin/sops-training/${d.id}`;
  const primary = d.allowedActions.find((a) => PRIMARY.includes(a)) ?? null;
  const secondary = d.allowedActions.filter((a) => a !== primary);
  async function deleteForever() {
    if (!d) return;
    await confirmAction({
      tone: "danger",
      title: `Delete ${d.title} permanently?`,
      description: "It is removed for good, with its versions, history and any uploaded PDF. This cannot be undone.",
      points: ["No staff member has confirmed reading it, so nothing staff signed is lost.", "To keep it for your records instead, choose Archive."],
      confirmLabel: "Delete permanently",
      onConfirm: async () => {
        try {
          await deleteContentForever(d.id);
          router.push(listHref(d.kind));
        } catch (e) {
          setNotice({ kind: "error", text: e instanceof Error && e.message && e.message !== "not_live" ? e.message : `We could not delete ${d.title}. Nothing was changed. Please try again.` });
        }
      },
    });
  }
  const menu = [
    ...secondary.map((a) => ({ label: ACTION_LABEL[a], tone: a === "archive" ? ("danger" as const) : ("default" as const), onSelect: () => void actions.start(d, a) })),
    ...(d.canDelete ? [{ label: "Delete permanently", tone: "danger" as const, onSelect: () => void deleteForever() }] : []),
  ];
  const liveSop = d.kind === "sop" && contentIsLive();
  const files = [d.pdf ? "PDF" : null, d.video ? "video" : null].filter(Boolean).join(" and ");

  return (
    <div className="pa pa-body" style={{ gap: 12, paddingBottom: 24 }}>
      {menu.length > 0 ? (
        <TopbarMenu>
          <ActionsMenu quiet alignEnd label={`More actions for ${d.title}`} disabled={actions.busy} triggerClassName={COVER_ROUND} items={menu} />
        </TopbarMenu>
      ) : null}

      <div className="pa-card flex items-center gap-3 p-3.5">
        <PaTile d={d.kind === "training" ? PA_ICON.play : d.kind === "agreement" ? PA_ICON.doc : PA_ICON.book} />
        <span className="min-w-0 flex-1">
          <span className="pa-nm block text-[17px]! leading-tight whitespace-normal! line-clamp-2">{d.title}</span>
          <span className="pa-sub mt-0.5 block">{KIND_ONE[d.kind]} · {d.category} · {d.version}</span>
        </span>
        <span className="flex-none"><StatusChip tone={STATUS_TONE[d.status]}>{STATUS_LABEL[d.status]}</StatusChip></span>
      </div>
      {d.liveVersion ? <p className="m-0 text-[13.5px] text-[#625a64]">Staff still see {d.liveVersion}. {d.version} is a draft until you publish it.</p> : null}
      {d.status === "draft" && !d.liveVersion ? <p className="m-0 text-[13.5px] text-[#625a64]">Staff cannot see this yet.</p> : null}

      {notice ? (
        <div role={notice.kind === "error" ? "alert" : "status"} className="pa-card flex items-center gap-3 p-3.5">
          <p className={`m-0 min-w-0 flex-1 text-[14px] font-semibold ${notice.kind === "error" ? "text-[#b4233c]" : ""}`}>{notice.text}</p>
          <button type="button" aria-label="Dismiss message" onClick={() => setNotice(null)} className="flex size-9 items-center justify-center text-[#625a64]"><Ic d={<path d="M6 6l12 12M18 6L6 18" />} /></button>
        </div>
      ) : null}

      {d.assignees.length > 0 ? (
        <div className="grid grid-cols-3 gap-2">
          {tiles(d).map(([label, n]) => (
            <Link key={label} href={`${base}?view=tracking`} className="pa-card p-3 text-center text-[#1f1a20]" scroll>
              <b className="block text-[22px] leading-tight">{n}</b>
              <span className="pa-sub" style={{ whiteSpace: "normal" }}>{label}</span>
            </Link>
          ))}
        </div>
      ) : null}

      <Cap>Details</Cap>
      <Details d={d} />

      <div className="pa-card overflow-hidden [&>a:first-child]:border-t-0">
        {liveSop ? null : <OpenRow href={`${base}?view=content`} icon={ICONS.list} title={d.kind === "agreement" ? "Agreement wording" : "Sections"} sub={`${d.sections.length} ${d.sections.length === 1 ? "section" : "sections"}`} />}
        <OpenRow href={`${base}?view=files`} icon={ICONS.clip} title={liveSop ? "PDF and video" : "Attachments"} sub={files ? `${files[0].toUpperCase()}${files.slice(1)} added` : "Nothing added"} />
        <OpenRow href={`${base}?view=tracking`} icon={ICONS.people} title="Tracking" sub={d.assignees.length ? `${d.counts.done} of ${d.counts.assigned} ${DONE_LABEL[d.kind].toLowerCase()}` : "No one assigned yet"} />
        <OpenRow href={`${base}?view=versions`} icon={ICONS.layers} title="Versions" sub={`${d.versions.length} ${d.versions.length === 1 ? "version" : "versions"}`} />
        <OpenRow href={`${base}?view=activity`} icon={ICONS.clock} title="Activity" sub={d.activity[0]?.action} />
        <OpenRow href={`${base}?view=preview`} icon={ICONS.eye} title="How staff see this" />
        {d.canEdit && primary ? <OpenRow href={contentEditHref(d.id)} icon={ICONS.pen} title={d.status === "published" ? "Edit (new version)" : "Edit"} /> : null}
      </div>

      {primary ? (
        <button type="button" className="pa-pbtn" disabled={actions.busy} onClick={() => void actions.start(d, primary)}>{ACTION_LABEL[primary]}</button>
      ) : d.canEdit ? (
        <Link href={contentEditHref(d.id)} className="pa-pbtn flex items-center justify-center text-white">{d.status === "published" ? "Edit (new version)" : "Edit"}</Link>
      ) : null}
    </div>
  );
}

function Details({ d }: { d: ContentDetail }) {
  const config = useContentConfig();
  const dept = config.data?.departments.find((x) => x.id === d.departmentId)?.name;
  const dateKey = d.kind === "training" ? d.dueDate : d.effectiveDate;
  return (
    <>
      {d.summary ? <div className="pa-card p-3.5 text-[14.5px] leading-snug break-words">{d.summary}</div> : null}
      <Kv
        rows={[
          ["Audience", d.audienceLabel],
          [d.kind === "training" ? "Due date" : "Effective date", dateKey ? formatYmd(dateKey) : "Not set"],
          ...(d.kind === "sop" ? [["Due date", d.dueDate ? formatYmd(d.dueDate) : "Not set"] as [string, ReactNode]] : []),
          [d.kind === "agreement" ? "Acceptance" : d.kind === "sop" ? "Acknowledgement" : "Requirement", d.required ? "Required" : "Optional"],
          ...(d.kind === "sop" ? [["Department", dept ?? "Not set"] as [string, ReactNode]] : []),
          ...(d.kind === "training" ? [["Format", `${TYPE_LABEL[d.trainingType]}${d.durationMinutes ? `, ${d.durationMinutes} min` : ""}`] as [string, ReactNode]] : []),
          ["Version", d.liveVersion ? `${d.version} (draft)` : d.version],
          ["Last updated", formatIso(d.updatedAt)],
        ]}
      />
    </>
  );
}

/** One section of the item on its own screen. The top bar carries the heading and the back arrow. */
function SubPage({ d, view }: { d: ContentDetail; view: View }) {
  return (
    <div className="pa pa-body" style={{ gap: 12 }}>
      {view === "content" ? (
        <div className="pa-card">
          {d.sections.length === 0 ? <PaEmpty>No sections yet.</PaEmpty> : d.sections.map((s, i) => (
            <div key={s.id} className="border-t border-[#f1eef3] px-3.5 py-3 first:border-t-0">
              <p className="m-0 text-[15px] font-semibold break-words">{i + 1}. {s.title}</p>
              <p className="m-0 mt-1 text-[14px] leading-snug break-words whitespace-pre-line text-[#4a434c]">{s.body}</p>
            </div>
          ))}
        </div>
      ) : view === "files" ? (
        <Files d={d} />
      ) : view === "tracking" ? (
        <Tracking d={d} />
      ) : view === "versions" ? (
        <>
          <div className="pa-card">
            {d.versions.map((v) => (
              <div key={v.version} className="border-t border-[#f1eef3] px-3.5 py-3 first:border-t-0">
                <div className="flex items-center gap-3">
                  <b className="min-w-0 flex-1 text-[15px]">{v.version}</b>
                  <StatusChip tone={v.state === "live" ? "ok" : v.state === "draft" ? "warn" : "mute"}>{v.state === "live" ? "Live" : v.state === "draft" ? "Draft" : "Replaced"}</StatusChip>
                </div>
                {v.note ? <p className="m-0 mt-1 text-[14px] break-words">{v.note}</p> : null}
                <p className="m-0 mt-0.5 text-[13px] text-[#625a64]">{v.by} · {formatIso(v.at)}</p>
              </div>
            ))}
          </div>
          <p className="m-0 text-[13px] text-[#625a64]">
            {d.kind === "agreement"
              ? "Publishing a new version of an agreement asks everyone who accepted the earlier version to accept again. Earlier versions are kept."
              : "Editing a published item saves a new draft version. Staff keep seeing the live version until you publish the new one. Earlier versions are kept."}
          </p>
        </>
      ) : view === "activity" ? (
        <div className="pa-card p-3.5"><ActivityTimeline items={d.activity} /></div>
      ) : (
        <StaffContentPreview d={d} />
      )}
    </div>
  );
}

function Files({ d }: { d: ContentDetail }) {
  const row = (icon: string, title: string, sub: ReactNode, href?: string) => {
    const inner = <><PaTile d={icon} /><span className="min-w-0 flex-1"><span className="pa-nm block">{title}</span><span className="pa-sub block break-all whitespace-normal!">{sub}</span></span>{href ? <PaArrow /> : null}</>;
    return href ? <a href={href} target="_blank" rel="noopener noreferrer" className="pa-row">{inner}</a> : <div className="pa-row">{inner}</div>;
  };
  return (
    <div className="pa-card overflow-hidden">
      {d.pdf ? row(PA_ICON.doc, "PDF", d.pdf.openUrl ? d.pdf.fileName : (d.pdf.url ?? d.pdf.fileName), d.pdf.openUrl ?? undefined) : row(PA_ICON.doc, "PDF", "No PDF attached.")}
      {d.video ? row(PA_ICON.play, "Video", d.video.mode === "link" ? d.video.url : `${d.video.fileName} (${formatSize(d.video.sizeBytes)})`, d.video.mode === "link" ? d.video.url : undefined) : row(PA_ICON.play, "Video", "No video added.")}
    </div>
  );
}

function Tracking({ d }: { d: ContentDetail }) {
  const [filter, setFilter] = useState<"all" | TrackStatus>("all");
  if (d.assignees.length === 0) {
    return <div className="pa-card"><PaEmpty>{d.status === "draft" ? "No one is assigned yet. People are assigned when you publish." : "No staff match the audience."}</PaEmpty></div>;
  }
  const count = (s: TrackStatus) => d.assignees.filter((a) => a.status === s).length;
  const rows = d.assignees.filter((a) => filter === "all" || a.status === filter);
  const done = (a: (typeof rows)[number]) => (a.doneAt ? `${DONE_LABEL[d.kind]} ${formatIso(a.doneAt)}` : d.kind !== "agreement" && a.dueDate ? `Due ${formatYmd(a.dueDate)}` : a.role);
  return (
    <>
      <div className="grid grid-cols-3 gap-2">
        {tiles(d).map(([label, n]) => (
          <div key={label} className="pa-card p-3 text-center">
            <b className="block text-[22px] leading-tight">{n}</b>
            <span className="pa-sub" style={{ whiteSpace: "normal" }}>{label}</span>
          </div>
        ))}
      </div>
      <CompletionBar done={d.counts.done} total={d.counts.assigned} label={DONE_LABEL[d.kind]} />
      <PaPills label="Filter people by status" value={filter} onChange={setFilter} options={[["all", "All", d.assignees.length], ...TRACK_FILTERS[d.kind].map((s) => [s, PHONE_TRACK[s] ?? TRACK_LABEL[s], count(s)] as ["all" | TrackStatus, string, number])]} />
      <div className="pa-card overflow-hidden">
        {rows.length === 0 ? <PaEmpty>No one in this status.</PaEmpty> : rows.map((a) => (
          <Link key={a.id} href={staffHref(a.staffId)} className="pa-row">
            <AdminAvatar name={a.name} personId={a.id} staffReference={a.staffId} size={40} />
            <span className="min-w-0 flex-1"><span className="pa-nm block">{a.name}</span><span className="pa-sub block">{a.placement} · {done(a)}</span></span>
            <StatusChip tone={TRACK_TONE[a.status]}>{PHONE_TRACK[a.status] ?? TRACK_LABEL[a.status]}</StatusChip>
            <PaArrow />
          </Link>
        ))}
      </div>
      {d.liveVersion ? <p className="m-0 text-[13px] text-[#625a64]">Tracking {d.liveVersion}, the version staff see.</p> : null}
    </>
  );
}

/** /admin/sops-training/[id]: the phone page on phones, the desktop page otherwise (desktop unchanged). */
export function ContentDetailEntry({ id }: { id: string }) {
  const phone = useIsPhone();
  if (phone === null) return null;
  return phone ? <PhoneContentDetail id={id} /> : <ContentDetailView id={id} />;
}
