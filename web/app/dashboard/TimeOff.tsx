"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";

type Off = { id: string; staff_id: string; starts_at: string; ends_at: string; reason: string | null };
type Group = { key: string; ids: string[]; starts_at: string; ends_at: string; reason: string | null; count: number };
type Conflict = { id: string; starts_at: string; staff: { name: string } | null; clients: { name: string } | null; services: { name: string } | null };

const field =
  "w-full rounded-lg border border-line bg-white px-3 py-2.5 text-base text-ink placeholder:text-muted focus:border-brand";

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const dShort = (d: Date) => d.toLocaleDateString("ro-RO", { day: "numeric", month: "short" });
const tShort = (d: Date) => d.toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit" });

function label(g: Group) {
  const s = new Date(g.starts_at);
  const e = new Date(g.ends_at);
  const allDay = s.getHours() === 0 && s.getMinutes() === 0 && e.getHours() === 0 && e.getMinutes() === 0;
  if (allDay) {
    const last = new Date(e.getFullYear(), e.getMonth(), e.getDate() - 1);
    return last.getTime() === new Date(s.getFullYear(), s.getMonth(), s.getDate()).getTime() ? dShort(s) : `${dShort(s)} – ${dShort(last)}`;
  }
  return s.toDateString() === e.toDateString() ? `${dShort(s)}, ${tShort(s)}–${tShort(e)}` : `${dShort(s)} ${tShort(s)} – ${dShort(e)} ${tShort(e)}`;
}

export default function TimeOff({
  salonId,
  staffIds,
  title,
  hint,
}: {
  salonId: string;
  staffIds: string[];
  title: string;
  hint?: string;
}) {
  const [open, setOpen] = useState(false);
  const [groups, setGroups] = useState<Group[]>([]);
  const [from, setFrom] = useState(today());
  const [to, setTo] = useState(today());
  const [allDay, setAllDay] = useState(true);
  const [t1, setT1] = useState("10:00");
  const [t2, setT2] = useState("12:00");
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<{ start: Date; end: Date; conflicts: Conflict[] } | null>(null);

  async function load() {
    const { data, error } = await supabase
      .from("time_off")
      .select("id,staff_id,starts_at,ends_at,reason")
      .eq("salon_id", salonId)
      .in("staff_id", staffIds)
      .gte("ends_at", new Date().toISOString())
      .order("starts_at");
    if (error) return setMsg({ text: error.message, ok: false });
    const map = new Map<string, Group>();
    for (const r of (data as Off[]) ?? []) {
      const key = `${r.starts_at}|${r.ends_at}|${r.reason ?? ""}`;
      const g = map.get(key) ?? { key, ids: [], starts_at: r.starts_at, ends_at: r.ends_at, reason: r.reason, count: 0 };
      g.ids.push(r.id);
      g.count++;
      map.set(key, g);
    }
    setGroups([...map.values()]);
  }

  async function toggle() {
    if (!open) await load();
    setOpen(!open);
    setMsg(null);
    setPending(null);
  }

  async function check() {
    setMsg(null);
    if (!from || !to || to < from) return setMsg({ text: "Data de sfârșit nu poate fi înaintea celei de început.", ok: false });
    const [y1, m1, d1] = from.split("-").map(Number);
    const [y2, m2, d2] = to.split("-").map(Number);
    let start: Date, end: Date;
    if (allDay) {
      start = new Date(y1, m1 - 1, d1, 0, 0);
      end = new Date(y2, m2 - 1, d2 + 1, 0, 0);
    } else {
      const [h1, i1] = t1.split(":").map(Number);
      const [h2, i2] = t2.split(":").map(Number);
      start = new Date(y1, m1 - 1, d1, h1, i1);
      end = new Date(y2, m2 - 1, d2, h2, i2);
    }
    if (end <= start) return setMsg({ text: "Intervalul nu este valid.", ok: false });
    setBusy(true);
    const { data } = await supabase
      .from("appointments")
      .select("id,starts_at,staff(name),clients(name),services(name)")
      .eq("salon_id", salonId)
      .in("staff_id", staffIds)
      .eq("status", "confirmed")
      .lt("starts_at", end.toISOString())
      .gt("ends_at", start.toISOString())
      .order("starts_at");
    setBusy(false);
    const conflicts = (data as unknown as Conflict[]) ?? [];
    if (conflicts.length) return setPending({ start, end, conflicts });
    await save(start, end, false, []);
  }

  async function save(start: Date, end: Date, cancel: boolean, conflicts: Conflict[]) {
    setBusy(true);
    const rows = staffIds.map((id) => ({
      salon_id: salonId,
      staff_id: id,
      starts_at: start.toISOString(),
      ends_at: end.toISOString(),
      reason: reason.trim() || null,
    }));
    const ins = await supabase.from("time_off").insert(rows);
    if (ins.error) {
      setBusy(false);
      return setMsg({ text: ins.error.message, ok: false });
    }
    if (cancel && conflicts.length) {
      const up = await supabase.from("appointments").update({ status: "cancelled" }).in("id", conflicts.map((c) => c.id));
      if (up.error) {
        setBusy(false);
        return setMsg({ text: "Concediul s-a salvat, dar anularea programărilor a eșuat: " + up.error.message, ok: false });
      }
    }
    setBusy(false);
    setPending(null);
    setReason("");
    await load();
    setMsg({
      text: cancel && conflicts.length ? `Salvat. Am anulat ${conflicts.length} programări.` : "Salvat. Clienții nu mai pot rezerva în perioada aceasta.",
      ok: true,
    });
  }

  async function remove(g: Group) {
    await supabase.from("time_off").delete().in("id", g.ids);
    await load();
  }

  return (
    <div className="mt-2">
      <button onClick={toggle} className="text-sm underline">
        {open ? `Ascunde ${title.toLowerCase()}` : title}
      </button>
      {open && (
        <div className="mt-2 rounded-xl bg-canvas p-3">
          {hint && <p className="mb-3 text-sm text-muted">{hint}</p>}

          {groups.length > 0 && (
            <ul className="mb-3 space-y-2">
              {groups.map((g) => (
                <li key={g.key} className="flex items-center justify-between gap-3 rounded-lg bg-white px-3 py-2.5 text-sm">
                  <span>
                    <span className="font-semibold">{label(g)}</span>
                    {g.reason ? <span className="text-muted"> · {g.reason}</span> : null}
                    {g.count > 1 ? <span className="text-muted"> · {g.count} specialiști</span> : null}
                  </span>
                  <button onClick={() => remove(g)} className="shrink-0 text-danger underline">
                    Șterge
                  </button>
                </li>
              ))}
            </ul>
          )}

          {pending ? (
            <div className="rounded-lg bg-white p-3">
              <p className="font-semibold">
                În perioada aceasta ai {pending.conflicts.length} {pending.conflicts.length === 1 ? "programare" : "programări"}:
              </p>
              <ul className="mt-2 space-y-1 text-sm">
                {pending.conflicts.map((c) => (
                  <li key={c.id}>
                    {dShort(new Date(c.starts_at))}, {tShort(new Date(c.starts_at))} · {c.clients?.name} · {c.services?.name}
                    {staffIds.length > 1 && c.staff ? ` · ${c.staff.name}` : ""}
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-muted">Sună clienții înainte să le anulezi, ca să le propui altă oră.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  disabled={busy}
                  onClick={() => save(pending.start, pending.end, false, pending.conflicts)}
                  className="rounded-full bg-brand px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                >
                  Salvează, le rezolv eu
                </button>
                <button
                  disabled={busy}
                  onClick={() => save(pending.start, pending.end, true, pending.conflicts)}
                  className="rounded-full border border-line bg-white px-4 py-2.5 text-sm font-semibold text-danger disabled:opacity-50"
                >
                  Salvează și anulează-le
                </button>
                <button onClick={() => setPending(null)} className="rounded-full px-4 py-2.5 text-sm font-semibold">
                  Renunță
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs text-muted">
                  Din ziua
                  <input type="date" className={field + " mt-1"} value={from} onChange={(e) => setFrom(e.target.value)} />
                </label>
                <label className="text-xs text-muted">
                  Până în ziua (inclusiv)
                  <input type="date" className={field + " mt-1"} value={to} onChange={(e) => setTo(e.target.value)} />
                </label>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} className="h-4 w-4 accent-[#0f5c5c]" />
                Zile întregi
              </label>
              {!allDay && (
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-xs text-muted">
                    De la ora
                    <input type="time" className={field + " mt-1"} value={t1} onChange={(e) => setT1(e.target.value)} />
                  </label>
                  <label className="text-xs text-muted">
                    Până la ora
                    <input type="time" className={field + " mt-1"} value={t2} onChange={(e) => setT2(e.target.value)} />
                  </label>
                </div>
              )}
              <input className={field} placeholder="Motiv (opțional, îl vezi doar tu)" value={reason} onChange={(e) => setReason(e.target.value)} />
              <button onClick={check} disabled={busy} className="rounded-full bg-brand px-5 py-2.5 font-semibold text-white disabled:opacity-50">
                {busy ? "Se verifică..." : "Adaugă"}
              </button>
            </div>
          )}
          {msg && <p className={"mt-3 text-sm font-semibold " + (msg.ok ? "text-brand" : "text-danger")}>{msg.text}</p>}
        </div>
      )}
    </div>
  );
}
