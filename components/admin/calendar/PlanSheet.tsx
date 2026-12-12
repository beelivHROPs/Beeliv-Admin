"use client";

/**
 * Add / change / cancel a calendar plan (meeting, client visit, training, follow-up, reminder). Uses the same Sheet as
 * "Schedule interview". People in the plan get an Admin bell when it is added, changed or cancelled (the database sends it).
 * Times are Africa/Lagos (WAT, UTC+1 all year).
 */
import { useId, useState } from "react";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { Sheet, SHEET_BTN } from "@/components/admin/interviews/ui";
import { TimePicker } from "@/components/admin/TimePicker";
import { DatePicker } from "@/components/applicant/form-fields";
import { cancelPlan, PLAN_KINDS, savePlan, type Plan, type PlanInput, type PlanKind, type PlanSetup } from "@/lib/admin/calendar/plans";
import { playAdminSound } from "@/lib/admin/sound";

const lagos = (iso: string) => new Date(Date.parse(iso) + 3_600_000).toISOString();
const dayOf = (iso: string) => lagos(iso).slice(0, 10);
const timeOf = (iso: string) => lagos(iso).slice(11, 16);
const shift = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const iso = (day: string, time: string) => `${day}T${time}:00+01:00`;

export interface PlanDraft {
  start: string;
  end: string;
  allDay?: boolean;
}

export function PlanSheet({ plan, draft, setup, onClose }: { plan?: Plan | null; draft?: PlanDraft | null; setup: PlanSetup; onClose: () => void }) {
  const base = plan ?? null;
  const start = base?.start ?? draft?.start ?? new Date().toISOString();
  const end = base?.end ?? draft?.end ?? new Date(Date.parse(start) + 3_600_000).toISOString();
  const allDay0 = base?.allDay ?? draft?.allDay ?? false;
  const readOnly = !!base && !base.canEdit;

  const [title, setTitle] = useState(base?.title ?? "");
  const [kind, setKind] = useState<PlanKind>(base?.kind ?? "meeting");
  const [allDay, setAllDay] = useState(allDay0);
  const [day, setDay] = useState(dayOf(start));
  const [from, setFrom] = useState(allDay0 ? "09:00" : timeOf(start));
  const [to, setTo] = useState(allDay0 ? "10:00" : timeOf(end));
  const [lastDay, setLastDay] = useState(allDay0 ? shift(dayOf(end), -1) : dayOf(start));
  const [clientId, setClientId] = useState(base?.client?.id ?? "");
  const [outletId, setOutletId] = useState(base?.outlet?.id ?? "");
  const [location, setLocation] = useState(base?.location ?? "");
  const [notes, setNotes] = useState(base?.notes ?? "");
  const [people, setPeople] = useState<string[]>(base ? base.people.map((p) => p.id) : setup.me ? [setup.me.id] : []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const id = useId();

  const client = setup.clients.find((c) => c.id === clientId);
  // A plan's client may be outside this person's list (HR Manager added it): keep showing it.
  const clientOptions = base?.client && !client ? [...setup.clients, { ...base.client, outlets: base.outlet ? [base.outlet] : [] }] : setup.clients;
  const outlets = clientOptions.find((c) => c.id === clientId)?.outlets ?? [];
  const team = [...setup.team, ...(base?.people.filter((p) => !setup.team.some((t) => t.id === p.id)) ?? [])];

  const input = (): PlanInput | string => {
    if (!title.trim()) return "Add a title.";
    const s = allDay ? iso(day, "00:00") : iso(day, from);
    const e = allDay ? iso(shift(lastDay, 1), "00:00") : iso(day, to);
    if (Date.parse(e) <= Date.parse(s)) return allDay ? "The last day can't be before the first day." : "The end time must be after the start time.";
    return { title: title.trim(), kind, start: s, end: e, allDay, clientId, outletId, location: location.trim(), notes: notes.trim(), people };
  };

  const save = async () => {
    const i = input();
    if (typeof i === "string") return setError(i);
    setBusy(true);
    setError(null);
    try {
      await savePlan(i, base);
      playAdminSound("success");
      onClose();
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "This could not be saved. Please try again.");
      setBusy(false);
    }
  };
  const cancel = async () => {
    if (!base) return;
    setBusy(true);
    setError(null);
    try {
      await cancelPlan(base);
      onClose();
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "This could not be cancelled. Please try again.");
      setBusy(false);
    }
  };

  const label = "block text-[14px] font-semibold text-(--ap-ink-2)";
  const disabled = busy || readOnly;

  if (confirmCancel && base) {
    return (
      <Sheet title="Cancel this plan?" description={`"${base.title}" is removed from the calendar. Everyone in it is told.`} busy={busy} onClose={() => setConfirmCancel(false)}
        footer={
          <>
            <button type="button" disabled={busy} onClick={() => setConfirmCancel(false)} className={`ap-btn ap-btn-s ${SHEET_BTN}`}>Keep plan</button>
            <button type="button" disabled={busy} onClick={cancel} className={`ap-btn ${SHEET_BTN} bg-(--ap-rose) text-(--ap-surface) hover:opacity-90`}>{busy ? "Working..." : "Cancel plan"}</button>
          </>
        }
      >
        {error ? <p role="alert" className="text-[15px] font-semibold text-(--ap-rose)">{error}</p> : null}
      </Sheet>
    );
  }

  return (
    <Sheet
      title={readOnly ? base!.title : base ? "Change plan" : "Add plan"}
      description={readOnly ? `Planned by ${base!.createdBy?.name ?? "a team member"}. Only they, the HR Manager and the Head of Operations can change it.` : "Everyone you add gets a notification."}
      busy={busy}
      wide
      onClose={onClose}
      footer={
        readOnly ? (
          <button type="button" onClick={onClose} className={`ap-btn ap-btn-s ${SHEET_BTN}`}>Close</button>
        ) : (
          <>
            {base ? <button type="button" disabled={busy} onClick={() => setConfirmCancel(true)} className={`ap-btn ap-btn-s ${SHEET_BTN} text-(--ap-rose)! min-[768px]:mr-auto`}>Cancel plan</button> : null}
            <button type="button" disabled={busy} onClick={onClose} className={`ap-btn ap-btn-s ${SHEET_BTN}`}>Close</button>
            <button type="button" disabled={busy} onClick={save} className={`ap-btn ap-btn-p ${SHEET_BTN} text-white!`}>{busy ? "Saving..." : base ? "Save changes" : "Add plan"}</button>
          </>
        )
      }
    >
      <fieldset disabled={disabled} className="grid gap-4">
        <div>
          <label htmlFor={`${id}-t`} className={label}>Title</label>
          <input id={`${id}-t`} autoFocus={!base} className="ap-input mt-1.5" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Visit Demo Hotel to review the new staff" />
        </div>
        <div className="grid gap-4 min-[560px]:grid-cols-2">
          <div>
            <label htmlFor={`${id}-k`} className={label}>Type</label>
            <select id={`${id}-k`} className="ap-input mt-1.5" value={kind} onChange={(e) => setKind(e.target.value as PlanKind)}>
              {PLAN_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
            </select>
          </div>
          <label className="flex items-center gap-2.5 self-end pb-3 text-[15px] font-semibold text-(--ap-ink-2)">
            <input type="checkbox" className="size-4.5 accent-(--ap-violet)" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} /> All day
          </label>
        </div>
        <div className="grid gap-4 min-[560px]:grid-cols-3">
          <div>
            <label htmlFor={`${id}-d`} className={label}>{allDay ? "First day" : "Date"}</label>
            <div className="mt-1.5"><DatePicker id={`${id}-d`} title={allDay ? "First day" : "Date"} value={day} onChange={(v) => { setDay(v); if (lastDay < v) setLastDay(v); }} /></div>
          </div>
          {allDay ? (
            <div>
              <label htmlFor={`${id}-l`} className={label}>Last day</label>
              <div className="mt-1.5"><DatePicker id={`${id}-l`} title="Last day" value={lastDay} min={day} onChange={setLastDay} /></div>
            </div>
          ) : (
            <>
              <div>
                <label htmlFor={`${id}-f`} className={label}>Starts</label>
                <div className="mt-1.5"><TimePicker id={`${id}-f`} label="Starts" value={from} onChange={setFrom} /></div>
              </div>
              <div>
                <label htmlFor={`${id}-u`} className={label}>Ends</label>
                <div className="mt-1.5"><TimePicker id={`${id}-u`} label="Ends" value={to} onChange={setTo} /></div>
              </div>
            </>
          )}
        </div>
        {clientOptions.length ? (
          <div className="grid gap-4 min-[560px]:grid-cols-2">
            <div>
              <label htmlFor={`${id}-c`} className={label}>Client <span className="font-normal text-(--ap-muted)">(optional)</span></label>
              <select id={`${id}-c`} className="ap-input mt-1.5" value={clientId} onChange={(e) => { setClientId(e.target.value); setOutletId(""); }}>
                <option value="">No client</option>
                {clientOptions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor={`${id}-o`} className={label}>Outlet <span className="font-normal text-(--ap-muted)">(optional)</span></label>
              <select id={`${id}-o`} className="ap-input mt-1.5" value={outletId} disabled={!client && !outlets.length} onChange={(e) => setOutletId(e.target.value)}>
                <option value="">Any outlet</option>
                {outlets.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
            </div>
          </div>
        ) : null}
        <div>
          <label htmlFor={`${id}-w`} className={label}>Where <span className="font-normal text-(--ap-muted)">(optional)</span></label>
          <input id={`${id}-w`} className="ap-input mt-1.5" value={location} maxLength={200} onChange={(e) => setLocation(e.target.value)} placeholder="Beeliv office, video call, the outlet..." />
        </div>
        {team.length ? (
          <div>
            <p className={label}>Who is in it</p>
            <ul className="mt-1.5 grid gap-1.5 min-[560px]:grid-cols-2">
              {team.map((t) => (
                <li key={t.id}>
                  <label className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border border-(--ap-line-2) px-3 py-1.5 text-[15px] has-[:checked]:border-(--ap-violet) has-[:checked]:bg-(--ap-violet-soft,transparent)">
                    <input type="checkbox" className="size-4.5 accent-(--ap-violet)" checked={people.includes(t.id)} onChange={(e) => setPeople((p) => (e.target.checked ? [...p, t.id] : p.filter((x) => x !== t.id)))} />
                    <AdminAvatar name={t.name} personId={t.id} size={28} />
                    <span className="min-w-0 truncate">{t.name}{setup.me?.id === t.id ? " (you)" : ""}</span>
                  </label>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <div>
          <label htmlFor={`${id}-n`} className={label}>Notes <span className="font-normal text-(--ap-muted)">(optional)</span></label>
          <textarea id={`${id}-n`} className="ap-input mt-1.5" rows={3} value={notes} maxLength={2000} onChange={(e) => setNotes(e.target.value)} />
        </div>
      </fieldset>
      {error ? <p role="alert" className="mt-3 text-[15px] font-semibold text-(--ap-rose)">{error}</p> : null}
    </Sheet>
  );
}
