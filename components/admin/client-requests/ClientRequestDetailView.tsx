"use client";

/**
 * Client Request detail (HR). The full request as the client sent it, notes,
 * status, assigned HR user, linked vacancy and activity. Actions: Assign
 * (to me / another HR user), Acknowledge, Link or Create vacancy (links to the
 * Vacancies screens), Mark as fulfilled, Decline (reason required). Which
 * actions show comes from the adapter (`capabilities`); the backend re-checks
 * every action. What the client sees for each status is shown beside it.
 *
 * Reused: Section / Facts / ActivityList / Restricted (vacancies parts),
 * Client Review sheet + notice + skeleton pieces, RowMenu, EmptyState, ErrorPanel.
 */
import { useCan } from "@/lib/admin/role-access";
import Link from "next/link";
import { useState } from "react";
import { DetailSkeleton, NoticeBanner, type Notice } from "@/components/admin/client-review/parts";
import { CardLink, DetailBack, DetailGrid, DetailHeader, DetailTile, DK_GHOST, DK_PRIMARY, KvCard, NextStep, PrimaryInner, RailCard, RailRow, StepBar, Timeline } from "@/components/admin/detail/DetailKit";
import { RowMenu } from "@/components/admin/overview/RowMenu";
import { ActivityList, Facts, Restricted, Section } from "@/components/admin/vacancies/parts";
import { AttentionBadge } from "@/components/applicant/AttentionBadge";
import { Briefcase, CircleHelp, Eye } from "@/components/applicant/icons";
import { EmptyState } from "@/components/applicant/primitives";
import { ErrorPanel } from "@/components/staff/ErrorPanel";
import { useClientRequest } from "@/lib/admin/client-requests/hooks";
import { CLIENT_SEES, type RequestStatus } from "@/lib/admin/client-requests/types";
import { ACTION_LABEL, useRequestActions, type RequestAction } from "./actions";
import { clientText, createVacancyHref, dateTime, LIST_HREF, RequestStatusChip, RequestStatusPill, sentText, vacancyHref, ymdText } from "./meta";
import { COVER_ROUND, PD_CTA, PhoneAction, PhoneDetailHead, PhoneFacts, PhoneMore, PhoneStickyAction } from "@/components/admin/PhoneDetail";
import { ActionsMenu } from "@/components/admin/applicants/ActionsMenu";

const BACK = <DetailBack href={LIST_HREF} label="Client requests" />;

/** Desktop step bar (approved DETAIL board). A declined request shows no steps. */
const STEPS = ["Received", "Acknowledged", "Vacancy open", "Candidates sent", "Filled"] as const;
const STEP_OF: Record<RequestStatus, number | null> = { new: 0, "under-review": 1, "in-recruitment": 2, "candidates-submitted": 3, fulfilled: STEPS.length, declined: null };

export function ClientRequestDetailView({ id }: { id: string }) {
  const canCreateVacancy = useCan("vacancy.create");
  const live = useClientRequest(id);
  const [notice, setNotice] = useState<Notice | null>(null);
  const actions = useRequestActions({
    onDone: (d, text) => {
      live.setData(d);
      setNotice({ kind: "ok", text });
    },
    onError: (text) => setNotice({ kind: "error", text }),
  });

  if (live.status === "error") {
    return (
      <>
        {BACK}
        <ErrorPanel title="We could not load this request" retry={live.retry} />
      </>
    );
  }
  if (live.status === "restricted") {
    return (
      <>
        {BACK}
        <Restricted what="This request" />
      </>
    );
  }
  if (live.status === "empty") {
    return (
      <>
        {BACK}
        <div className="ap-card rounded-[20px] p-6 min-[768px]:p-8">
          <h1 className="sr-only">Request not found</h1>
          <EmptyState icon={CircleHelp} title="Request not found" description="This request does not exist or is outside your assigned clients and outlets." action={<Link href={LIST_HREF} className="ap-btn ap-btn-s ap-btn-sm">Back to Client Requests</Link>} />
        </div>
      </>
    );
  }
  const d = live.data;
  if (!d) return <DetailSkeleton label="Client request" />;

  const cap = d.capabilities;
  const me = d.hrOptions.find((p) => p.isMe);
  const target = { id: d.id, label: `${d.role} request`, hrOptions: d.hrOptions, assignedId: d.assignedTo?.id ?? null };
  const secondary: RequestAction[] = [];
  if (cap.canAssign) secondary.push("assign");
  if (cap.canFulfil) secondary.push("fulfil");
  if (cap.canDecline) secondary.push("decline");

  // Phones: the first available main action is the ONE sticky button; the next two are the outline actions; the rest is in the cover's More menu.
  type Phone = { label: string; href?: string; onClick?: () => void };
  const phoneAll: Phone[] = [];
  if (cap.canAcknowledge) phoneAll.push({ label: "Acknowledge", onClick: () => actions.start(target, "acknowledge") });
  if (cap.canAssign && me && d.assignedTo?.id !== me.id) phoneAll.push({ label: "Assign to me", onClick: () => void actions.assign(target, me.id) });
  if (d.linkedVacancy) phoneAll.push({ label: "View vacancy", href: vacancyHref(d.linkedVacancy.id) });
  else if (cap.canAssign && canCreateVacancy) phoneAll.push({ label: "Create vacancy", href: createVacancyHref(d.id) });
  const phoneSticky = phoneAll[0] ?? null;
  const phoneOutline = phoneAll.slice(1, 3);

  return (
    <div>
      {BACK}
      {/* Phones: cover, one status, two actions, a short counted list, ONE sticky primary action. */}
      <PhoneDetailHead
        backHref={LIST_HREF}
        backLabel="Client Requests"
        visual={{ kind: "icon", icon: <Briefcase aria-hidden="true" /> }}
        title={`${d.role} x ${d.headcount}`}
        status={<RequestStatusPill status={d.status} />}
        line={`${d.client}${d.outlet && d.outlet !== d.client ? `, ${d.outlet}` : ""} · ${d.department}`}
        actions={
          <>
            {phoneOutline.map((a) =>
              a.href ? <PhoneAction key={a.label} href={a.href} label={a.label} /> : <PhoneAction key={a.label} label={a.label} disabled={actions.busy} onClick={a.onClick} />,
            )}
          </>
        }
        menu={
          secondary.length > 0 ? (
            <ActionsMenu quiet alignEnd label="More actions" disabled={actions.busy} triggerClassName={COVER_ROUND} items={secondary.map((a) => ({ label: ACTION_LABEL[a], tone: a === "decline" ? ("danger" as const) : ("default" as const), onSelect: () => actions.start(target, a) }))} />
          ) : null
        }
      />
      <PhoneFacts
        title="Request"
        rows={[
          { label: "Client", value: clientText(d) },
          { label: "Needed by", value: ymdText(d.neededBy) },
          { label: "Requested by", value: `${d.requestedBy.name}, ${d.requestedBy.role}` },
          { label: "Assigned HR", value: d.assignedTo?.name ?? "Unassigned" },
          { label: "Vacancy", value: d.linkedVacancy ? d.linkedVacancy.title : "Not linked" },
        ]}
      />
      {phoneSticky ? (
        <PhoneStickyAction>
          {phoneSticky.href ? (
            <Link href={phoneSticky.href} className={PD_CTA}>
              {phoneSticky.label}
            </Link>
          ) : (
            <button type="button" disabled={actions.busy} onClick={phoneSticky.onClick} className={PD_CTA}>
              {phoneSticky.label}
            </button>
          )}
        </PhoneStickyAction>
      ) : null}
      <NoticeBanner notice={notice} onClose={() => setNotice(null)} />
      {/* Desktop and tablet (approved DETAIL board): tile, role x how many + status, one line, ONE plum primary. */}
      <DetailHeader
        visual={<DetailTile icon={Briefcase} tone="sand" />}
        title={`${d.role} × ${d.headcount}`}
        status={
          <>
            <RequestStatusChip status={d.status} />
            {d.needsAttention ? (
              <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-(--ap-ink-2)">
                <AttentionBadge className="size-5" halo={false} /> Needs HR attention
              </span>
            ) : null}
          </>
        }
        line={[clientText(d), d.department, `needed by ${ymdText(d.neededBy)}`, d.reference].filter(Boolean).join(" · ")}
        meta={<span>HR: {d.assignedTo?.name ?? "Unassigned"}</span>}
        actions={
          <>
            {secondary.length > 0 ? <RowMenu keep label={`More actions for ${d.role} request`} items={secondary.map((a) => ({ label: ACTION_LABEL[a], tone: a === "decline" ? ("danger" as const) : ("default" as const), onSelect: () => actions.start(target, a) }))} /> : null}
            {cap.canAssign && me && d.assignedTo?.id !== me.id ? (
              <button type="button" disabled={actions.busy} onClick={() => void actions.assign(target, me.id)} className={DK_GHOST}>
                Assign to me
              </button>
            ) : null}
            {d.linkedVacancy ? (
              <Link href={vacancyHref(d.linkedVacancy.id)} className={DK_GHOST}>
                View vacancy
              </Link>
            ) : cap.canAssign && canCreateVacancy ? (
              <Link href={createVacancyHref(d.id)} className={DK_GHOST}>
                Create vacancy
              </Link>
            ) : null}
            {cap.canAcknowledge ? (
              <button type="button" disabled={actions.busy} onClick={() => actions.start(target, "acknowledge")} className={DK_PRIMARY}>
                <PrimaryInner label="Acknowledge" />
              </button>
            ) : null}
          </>
        }
      />
      {STEP_OF[d.status] !== null ? <StepBar label="Request progress" steps={STEPS} current={STEP_OF[d.status] ?? 0} /> : null}

      {/* Desktop body: what they need on the left; next step, what the client sees and activity on the right. */}
      <div className="max-[767px]:hidden">
        <DetailGrid
          main={
            <>
              <KvCard
                title="What they need"
                rows={[
                  { label: "Role", value: d.role },
                  { label: "How many", value: d.headcount },
                  { label: "Department", value: d.department },
                  { label: "Reason", value: d.reason },
                  { label: "Needed by", value: ymdText(d.neededBy) },
                  { label: "Client / outlet", value: clientText(d) },
                  { label: "Asked by", value: `${d.requestedBy.name} · ${d.requestedBy.role}` },
                  { label: "Sent", value: sentText(d.submittedAt) },
                  { label: "Assigned HR", value: d.assignedTo?.name ?? "Unassigned" },
                ]}
              >
                <div className="dk-kv block!">
                  <p className="dk-cap">Client&apos;s notes</p>
                  <p className="mt-1 text-[14.5px] leading-snug break-words text-(--ap-ink-2)">{d.notes || "The client added no notes."}</p>
                </div>
                {d.closingNote ? (
                  <div className="dk-kv block!">
                    <p className="dk-cap">{d.status === "declined" ? "Reason for declining" : "Fulfilment note"}</p>
                    <p className="mt-1 text-[14.5px] leading-snug break-words text-(--ap-ink-2)">{d.closingNote}</p>
                  </div>
                ) : null}
              </KvCard>
              <RailCard title="Linked vacancy" action={d.linkedVacancy ? <CardLink href={vacancyHref(d.linkedVacancy.id)}>Open</CardLink> : null}>
                {d.linkedVacancy ? (
                  <RailRow icon={Briefcase} title={d.linkedVacancy.title} href={vacancyHref(d.linkedVacancy.id)} />
                ) : (
                  <div className="dk-row block!">
                    <p className="dk-sub m-0">No vacancy is linked yet. Create one from this request, or link an existing vacancy from the Vacancies screen.</p>
                    {cap.canAssign && canCreateVacancy ? (
                      <Link href={createVacancyHref(d.id)} className={`${DK_GHOST} mt-3`}>
                        Create vacancy from this request
                      </Link>
                    ) : null}
                  </div>
                )}
              </RailCard>
            </>
          }
          rail={
            <>
              {cap.canAcknowledge ? (
                <NextStep title="Acknowledge the request" body="The client sees it as acknowledged in their app.">
                  {cap.canAssign ? (
                    <button type="button" disabled={actions.busy} onClick={() => actions.start(target, "assign")} className={`${DK_GHOST} w-full justify-between!`}>
                      {d.assignedTo ? `HR: ${d.assignedTo.name}` : "Choose HR officer"}
                    </button>
                  ) : null}
                  <button type="button" disabled={actions.busy} onClick={() => actions.start(target, "acknowledge")} className={`${DK_PRIMARY} dk-wide`}>
                    <PrimaryInner label="Acknowledge" />
                  </button>
                </NextStep>
              ) : !d.linkedVacancy && cap.canAssign && canCreateVacancy && d.status !== "declined" && d.status !== "fulfilled" ? (
                <NextStep title="Open a vacancy" body="Create the vacancy for this request so applicants can apply.">
                  <Link href={createVacancyHref(d.id)} className={`${DK_PRIMARY} dk-wide`}>
                    <PrimaryInner label="Create vacancy" />
                  </Link>
                </NextStep>
              ) : null}
              <RailCard title="What the client sees">
                <RailRow icon={Eye} title={CLIENT_SEES[d.status]} sub="Fulfilled and Declined both read Closed to the client." />
              </RailCard>
              <RailCard title="Activity">
                <Timeline
                  empty="No activity yet."
                  items={[...d.activity].sort((x, y) => y.at.localeCompare(x.at)).map((h) => ({ id: h.id, title: h.to ? `${h.action}: ${h.to}` : h.action, sub: [`${h.actor} · ${dateTime(h.at)}`, h.note].filter(Boolean).join(" · ") }))}
                />
              </RailCard>
            </>
          }
        />
      </div>

      <PhoneMore title="More details">
      <div className="grid grid-cols-1 gap-4 min-[768px]:hidden">
        <div className="flex min-w-0 flex-col gap-4">
          <Section title="Request">
            <div className="@container">
              <Facts
                items={[
                  { label: "Client / outlet", value: clientText(d) },
                  { label: "Role", value: d.role },
                  { label: "Department", value: d.department },
                  { label: "Number required", value: d.headcount },
                  { label: "Needed by", value: ymdText(d.neededBy) },
                  { label: "Reason", value: d.reason },
                  { label: "Requested by", value: `${d.requestedBy.name}, ${d.requestedBy.role}` },
                  { label: "Sent", value: sentText(d.submittedAt) },
                  { label: "Assigned HR", value: d.assignedTo?.name ?? "Unassigned" },
                ]}
              />
            </div>
            <div className="mt-4 border-t border-(--ap-line-2) pt-3">
              <h3 className="text-[12px] font-bold text-(--ap-muted)">Client&apos;s notes</h3>
              <p className="mt-0.5 text-[15px] leading-snug break-words text-(--ap-ink-2)">{d.notes || "The client added no notes."}</p>
            </div>
            {d.closingNote ? (
              <div className="mt-4 border-t border-(--ap-line-2) pt-3">
                <h3 className="text-[12px] font-bold text-(--ap-muted)">{d.status === "declined" ? "Reason for declining" : "Fulfilment note"}</h3>
                <p className="mt-0.5 text-[15px] leading-snug break-words text-(--ap-ink-2)">{d.closingNote}</p>
              </div>
            ) : null}
          </Section>

          <Section title="Linked vacancy">
            {d.linkedVacancy ? (
              <p className="text-[15px]">
                <Link href={vacancyHref(d.linkedVacancy.id)} className="font-bold text-(--ap-violet) hover:text-(--ap-plum)">
                  {d.linkedVacancy.title}
                </Link>
              </p>
            ) : (
              <p className="text-[14px] text-(--ap-muted)">No vacancy is linked yet. Create one from this request, or link an existing vacancy from the Vacancies screen.</p>
            )}
            {!d.linkedVacancy && cap.canAssign && canCreateVacancy ? (
              <Link href={createVacancyHref(d.id)} className="ap-btn ap-btn-s ap-btn-sm mt-3">
                Create vacancy from this request
              </Link>
            ) : null}
          </Section>
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <Section title="What the client sees">
            <p className="text-[15px] text-(--ap-ink-2)">
              <b>{CLIENT_SEES[d.status]}</b>
            </p>
            <p className="mt-1.5 text-[13px] text-(--ap-muted)">The Client app has one closed state, so Fulfilled and Declined both read Closed to the client. </p>
          </Section>
          <Section title="Activity">
            <ActivityList items={d.activity.map((h) => ({ id: h.id, actor: h.actor, at: h.at, action: h.action, from: h.from, to: h.to, reason: h.note ?? undefined }))} />
          </Section>
        </div>
      </div>
      </PhoneMore>
      {actions.dialog}
    </div>
  );
}
