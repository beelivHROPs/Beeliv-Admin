"use client";

/**
 * Stage 3 phone: Client review as a section of the applicant's profile (lead 2026-12-21: it falls under the profile,
 * "more like a tab"). One page: where it stands, what the client sees, the client's answer and comments, and the one
 * action (Share with the client / Save) at the end of the page. Live uses the same share calls as the desktop card;
 * localhost sample mode keeps changes on this screen only.
 */
import Link from "next/link";
import { useState } from "react";
import { teamAccessMode } from "@/lib/admin/team-access/mode";
import { useClientReviews } from "@/lib/admin/client-review/hooks";
import { toast } from "@/components/ui/toast";
import type { ApplicantDetail } from "@/lib/admin/applicants/types";
import { CLIENT_ANSWER, clientInterviewOf, useCandidateShare, type SharedCandidate } from "./LiveClientReview";
import { Group, when } from "./PhoneApplicantSection";
import "@/components/admin/phone/pa.css";

const TONE: Record<string, string> = { ok: "ok", warn: "wn", mute: "mu" };

type View = {
  loading: boolean;
  failed: boolean;
  retry: () => void;
  item: SharedCandidate | null;
  canShare: boolean;
  busy: boolean;
  share: (profile: string, interview: string) => Promise<string | null>;
  withdraw: () => void;
};

export function ApplicantClientReview({ a }: { a: ApplicantDetail }) {
  return teamAccessMode() === "live" ? <Live a={a} /> : <Sample a={a} />;
}

function Live({ a }: { a: ApplicantDetail }) {
  const client = a.client || "the client";
  const s = useCandidateShare(a.id, client);
  return <Page client={client} applicationId={a.id} v={{ loading: !s.data && !s.failed, failed: s.failed && !s.data, retry: s.load, item: s.item, canShare: !!s.data?.canShare, busy: s.busy, share: s.share, withdraw: () => void s.withdraw() }} />;
}

function Sample({ a }: { a: ApplicantDetail }) {
  const client = a.client || "the client";
  const list = useClientReviews({ search: "", tab: "all", clientId: "", vacancyId: "", limit: 500 });
  const row = list.data?.rows.find((r) => r.applicantId === a.id) ?? null;
  const [local, setLocal] = useState<SharedCandidate | null | undefined>(undefined);
  const fromRow: SharedCandidate | null = row && row.status !== "ready" && row.submittedAt
    ? { join: false, iv: null, profile: "", interview: "", sharedAt: row.submittedAt, withdrawn: row.status !== "submitted", feedback: row.decision === "awaiting" ? "" : row.decision, feedbackAt: "", comments: [] }
    : null;
  const item = local === undefined ? fromRow : local;
  return (
    <Page
      client={client}
      applicationId={a.id}
      v={{
        loading: !list.data && list.status === "loading", failed: false, retry: list.retry, item, canShare: true, busy: false,
        share: async (profile, interview) => {
          setLocal({ ...(item ?? { join: false, iv: null, feedback: "", feedbackAt: "", comments: [] }), profile, interview, sharedAt: item?.sharedAt || new Date().toISOString(), withdrawn: false });
          toast.add({ title: "Sample only", description: undefined, type: "success" });
          return null;
        },
        withdraw: () => item && setLocal({ ...item, withdrawn: true }),
      }}
    />
  );
}

function Page({ client, applicationId, v }: { client: string; applicationId: string; v: View }) {
  const { item } = v;
  const shared = !!item && !item.withdrawn;
  const [editing, setEditing] = useState(false);
  const [profile, setProfile] = useState("");
  const [interview, setInterview] = useState("");
  const [error, setError] = useState<string | null>(null);
  const formOpen = v.canShare && (!shared || editing);

  function edit() {
    setProfile(item?.profile ?? "");
    setInterview(item?.interview ?? "");
    setError(null);
    setEditing(true);
  }
  async function save() {
    setError(null);
    const err = await v.share(profile, interview);
    if (err) setError(err);
    else setEditing(false);
  }

  if (v.loading)
    return <div className="pa-card" role="status" aria-label="Loading"><div className="pa-row"><span className="flex-1"><span className="ap-shimmer block h-3.5 w-2/5 rounded" /><span className="ap-shimmer mt-2 block h-3 w-3/5 rounded" /></span></div></div>;
  if (v.failed)
    return <div className="pa-card"><p className="pa-empty">This couldn&apos;t be loaded. Check your connection and try again.</p><div className="px-3.5 pb-3.5"><button type="button" className="pa-gbtn" onClick={v.retry}>Try again</button></div></div>;

  const answer = item?.feedback ? CLIENT_ANSWER[item.feedback] : undefined;
  return (
    <>
      <Group title="Where it stands">
        <div className="pa-qa">
          <span className="pa-q">Status</span>
          <span className="pa-a">
            {shared ? <span className="pa-chip ok"><span className="pa-dot" aria-hidden="true" />Shared with {client}</span>
              : item ? <span className="pa-chip mu"><span className="pa-dot" aria-hidden="true" />No longer shared</span>
              : <span className="pa-chip mu"><span className="pa-dot" aria-hidden="true" />Not shared yet</span>}
          </span>
        </div>
        {item?.sharedAt ? <div className="pa-qa"><span className="pa-q">Shared on</span><span className="pa-a">{when(item.sharedAt)}</span></div> : null}
        {shared ? (
          <div className="pa-qa">
            <span className="pa-q">Client&apos;s answer</span>
            <span className="pa-a">{answer ? <span className={`pa-chip ${TONE[answer.tone]}`}><span className="pa-dot" aria-hidden="true" />{answer.text}</span> : "Waiting for the client"}</span>
            {item?.feedbackAt ? <span className="pa-q-note">{when(item.feedbackAt)}</span> : null}
          </div>
        ) : null}
        {(() => {
          const ci = clientInterviewOf(item, applicationId, client);
          return ci ? (
            <Link href={ci.href} className="pa-row">
              <span className="min-w-0 flex-1">
                <span className="pa-nm block text-[15px]!">{ci.action === "Book interview" ? "Book the client interview" : "Client interview"}</span>
                <span className="pa-sub block whitespace-normal!" style={ci.action === "Rebook" ? { color: "#b4233c" } : undefined}>{ci.text}</span>
              </span>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className="flex-none text-(--ap-muted)"><path d="M9 6l6 6-6 6" /></svg>
            </Link>
          ) : null;
        })()}
      </Group>

      {shared && !editing && (item?.profile || item?.interview) ? (
        <Group title="What the client sees">
          {item?.profile ? <div className="pa-qa"><span className="pa-q">Profile summary</span><span className="pa-a whitespace-pre-line">{item.profile}</span></div> : null}
          {item?.interview ? <div className="pa-qa"><span className="pa-q">Interview summary</span><span className="pa-a whitespace-pre-line">{item.interview}</span></div> : null}
        </Group>
      ) : null}

      {item?.comments.length ? (
        <Group title="Client comments" count={String(item.comments.length)}>
          {item.comments.map((c) => (
            <div key={c.id} className="pa-qa"><span className="pa-q">{c.by} · {when(c.at)}</span><span className="pa-a whitespace-pre-line">{c.text}</span></div>
          ))}
        </Group>
      ) : null}

      {!v.canShare && !shared ? (
        <div className="pa-card"><p className="pa-empty">You can share once the applicant is shortlisted. A closed or paused application can&apos;t be shared.</p></div>
      ) : null}

      {formOpen ? (
        <Group title={shared ? "Edit what the client sees" : `Share with ${client}`}>
          <div className="flex flex-col gap-2 p-3.5">
            <p className="pa-sub m-0 whitespace-normal!">The client sees this, the role, experience, skills and the names of verified documents. Never contact details or your notes.</p>
            <label className="pa-q mt-1" htmlFor="pa-cr-profile">Profile summary</label>
            <textarea id="pa-cr-profile" className="pa-input" rows={4} maxLength={1500} value={profile} onChange={(e) => setProfile(e.target.value)} placeholder="Why they suit this role" />
            <label className="pa-q mt-1" htmlFor="pa-cr-interview">Interview summary (optional)</label>
            <textarea id="pa-cr-interview" className="pa-input" rows={3} maxLength={1500} value={interview} onChange={(e) => setInterview(e.target.value)} />
            {error ? <p role="alert" className="m-0 text-[13px] font-semibold text-(--ap-rose)">{error}</p> : null}
          </div>
        </Group>
      ) : null}

      <div className="pa-foot pa-foot-bare">
        {formOpen ? (
          <>
            <button type="button" className="pa-pbtn w-full" disabled={v.busy || !profile.trim()} onClick={() => void save()}>{v.busy ? "Saving..." : shared ? "Save" : `Share with ${client}`}</button>
            {editing ? <button type="button" className="pa-gbtn w-full" disabled={v.busy} onClick={() => setEditing(false)}>Cancel</button> : null}
          </>
        ) : shared && v.canShare ? (
          <>
            <button type="button" className="pa-gbtn w-full" disabled={v.busy} onClick={edit}>Edit what the client sees</button>
            <button type="button" className="pa-link-btn self-center! text-(--ap-rose)!" disabled={v.busy} onClick={v.withdraw}>Stop sharing</button>
          </>
        ) : null}
      </div>
    </>
  );
}
