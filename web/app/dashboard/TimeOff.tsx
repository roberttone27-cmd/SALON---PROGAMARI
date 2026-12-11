"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type Staff = { id: string; name: string };
type Off = { id: string; staff_id: string; starts_at: string; ends_at: string; reason: string | null };
type Group = { key: string; ids: string[]; staffIds: string[]; starts_at: string; ends_at: string; reason: string | null };
type Conflict = { id: string; starts_at: string; staff: { name: string } | null; clients: { name: string } | null; services: { name: string } | null };

const field =
  "w-full rounded-xl border border-line bg-white px-3 py-3 text-base text-ink placeholder:text-muted focus:border-brand";

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const dShort = (d: Date) => d.toLocaleDateString("ro-RO", { day: "numeric", month: "short" });
const tShort = (d: Date) => d.toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit" });

function when(g: Group) {
  const s = new Date(g.starts_at);
  const e = new Date(g.ends_at);
  const allDay = s.getHours() === 0 && s.getMinutes() === 0 && e.getHours() === 0 && e.getMinutes() === 0;
  if (allDay) {
    const last = new Date(e.getFullYear(), e.getMonth(), e.getDate() - 1);
    return last.getTime() === new Date(s.getFullYear(), s.getMonth(), s.getDate()).getTime() ? dShort(s) : `${dShort(s)} – ${dShort(last)}`;
  }
  return s.toDateString() === e.toDateString() ? `${dShort(s)}, ${tShort(s)}–${tShort(e)}` : `${dShort(s)} ${tShort(s)} – ${dShort(e)} ${tShort(e)}`;
}

export default function TimeOff({ salonId, staff }: { salonId: string; staff: Staff[] }) {
  const [groups, setGroups] = useState<Group[]>([]);
  const [who, setWho] = useState(staff[0]?.id ?? "all");
  const [hours, setHours] = useState(false); // false = zile întregi, true = câteva ore
  const [from, setFrom] = useState(today());
  const [to, setTo] = useState(today());
  const [t1, setT1] = useState("10:00");
  const [t2, setT2] = useState("12:00");
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<{ start: Date; end: Date; ids: string[]; conflicts: Conflict[] } | null>(null);

  const allIds = staff.map((p) => p.id);
  const nameOf = (id: string) => staff.find((p) => p.id === id)?.name ?? "?";

  const load = useCallback(async () => {
    if (!allIds.length) return setGroups([]);
    const { data, error } = await supabase
      .from("time_off")
      .select("id,staff_id,starts_at,ends_at,reason")
      .eq("salon_id", salonId)
      .in("staff_id", allIds)
      .gte("ends_at", new Date().toISOString())
      .order("starts_at");
    if (error) return setMsg({ text: error.message, ok: false });
    const map = new Map<string, Group>();
    for (const r of (data as Off[]) ?? []) {
      const key = `${r.starts_at}|${r.ends_at}|${r.reason ?? ""}`;
      const g = map.get(key) ?? { key, ids: [], staffIds: [], starts_at: r.starts_at, ends_at: r.ends_at, reason: r.reason };
      g.ids.push(r.id);
      g.staffIds.push(r.staff_id);
      map.set(key, g);
    }
    setGroups([...map.values()]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [salonId, allIds.join(",")]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (who !== "all" && !staff.some((p) => p.id === who)) setWho(staff[0]?.id ?? "all");
  }, [staff, who]);

  async function check() {
    setMsg(null);
    const ids = who === "all" ? allIds : [who];
    if (!ids.length) return setMsg({ text: "Adaugă mai întâi un specialist.", ok: false });
    const [y1, m1, d1] = from.split("-").map(Number);
    let start: Date, end: Date;
    if (hours) {
      const [h1, i1] = t1.split(":").map(Number);
      const [h2, i2] = t2.split(":").map(Number);
      start = new Date(y1, m1 - 1, d1, h1, i1);
      end = new Date(y1, m1 - 1, d1, h2, i2);
      if (end <= start) return setMsg({ text: "Ora de final trebuie să fie după ora de început.", ok: false });
    } else {
      if (!to || to < from) return setMsg({ text: "Data de sfârșit nu poate fi înaintea celei de început.", ok: false });
      const [y2, m2, d2] = to.split("-").map(Number);
      start = new Date(y1, m1 - 1, d1, 0, 0);
      end = new Date(y2, m2 - 1, d2 + 1, 0, 0);
    }
    setBusy(true);
    const { data } = await supabase
      .from("appointments")
      .select("id,starts_at,staff(name),clients(name),services(name)")
      .eq("salon_id", salonId)
      .in("staff_id", ids)
      .eq("status", "confirmed")
      .lt("starts_at", end.toISOString())
      .gt("ends_at", start.toISOString())
      .order("starts_at");
    setBusy(false);
    const conflicts = (data as unknown as Conflict[]) ?? [];
    if (conflicts.length) return setPending({ start, end, ids, conflicts });
    await save(start, end, ids, false, []);
  }

  async function save(start: Date, end: Date, ids: string[], cancel: boolean, conflicts: Conflict[]) {
    setBusy(true);
    const ins = await supabase.from("time_off").insert(
      ids.map((id) => ({
        salon_id: salonId,
        staff_id: id,
        starts_at: start.toISOString(),
        ends_at: end.toISOString(),
        reason: reason.trim() || null,
      }))
    );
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
      text: cancel && conflicts.length ? `Salvat. Am anulat ${conflicts.length} programări.` : "Salvat. Clienții nu mai pot rezerva în intervalul acesta.",
      ok: true,
    });
  }

  async function remove(g: Group) {
    await supabase.from("time_off").delete().in("id", g.ids);
    await load();
  }

  if (staff.length === 0) return <p className="text-sm text-muted">Adaugă mai întâi un specialist.</p>;

  const seg = (on: boolean) =>
    "flex-1 rounded-full py-2.5 text-sm font-semibold transition-colors " + (on ? "bg-brand text-white" : "text-ink");

  return (
    <div>
      {groups.length > 0 && (
        <ul className="mb-4 space-y-2">
          {groups.map((g) => (
            <li key={g.key} className="flex items-center justify-between gap-3 rounded-xl bg-canvas px-3 py-3 text-sm">
              <span>
                <span className="block font-semibold">{when(g)}</span>
                <span className="block text-muted">
                  {g.staffIds.length === allIds.length && allIds.length > 1 ? "Toți specialiștii" : g.staffIds.map(nameOf).join(", ")}
                  {g.reason ? ` · ${g.reason}` : ""}
                </span>
              </span>
              <button onClick={() => remove(g)} className="shrink-0 text-danger underline">
                Șterge
              </button>
            </li>
          ))}
        </ul>
      )}

      {pending ? (
        <div className="rounded-xl bg-canvas p-3">
          <p className="font-semibold">
            În intervalul acesta ai {pending.conflicts.length} {pending.conflicts.length === 1 ? "programare" : "programări"}:
          </p>
          <ul className="mt-2 space-y-1 text-sm">
            {pending.conflicts.map((c) => (
              <li key={c.id}>
                {dShort(new Date(c.starts_at))}, {tShort(new Date(c.starts_at))} · {c.clients?.name} · {c.services?.name}
                {pending.ids.length > 1 && c.staff ? ` · ${c.staff.name}` : ""}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted">Sună clienții înainte să le anulezi, ca să le propui altă oră.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              disabled={busy}
              onClick={() => save(pending.start, pending.end, pending.ids, false, pending.conflicts)}
              className="rounded-full bg-brand px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
            >
              Salvează, le rezolv eu
            </button>
            <button
              disabled={busy}
              onClick={() => save(pending.start, pending.end, pending.ids, true, pending.conflicts)}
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
          <label className="block text-sm text-muted">
            Specialist
            <select className={field + " mt-1"} value={who} onChange={(e) => setWho(e.target.value)}>
              {staff.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
              {staff.length > 1 && <option value="all">Toți specialiștii (salon închis)</option>}
            </select>
          </label>

          <div className="flex gap-1 rounded-full bg-canvas p-1">
            <button onClick={() => setHours(false)} className={seg(!hours)}>
              Zile întregi
            </button>
            <button onClick={() => setHours(true)} className={seg(hours)}>
              Câteva ore
            </button>
          </div>

          {hours ? (
            <>
              <label className="block text-sm text-muted">
                În ziua de
                <input type="date" className={field + " mt-1"} value={from} onChange={(e) => setFrom(e.target.value)} />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-sm text-muted">
                  De la ora
                  <input type="time" step={300} className={field + " mt-1"} value={t1} onChange={(e) => setT1(e.target.value)} />
                </label>
                <label className="text-sm text-muted">
                  Până la ora
                  <input type="time" step={300} className={field + " mt-1"} value={t2} onChange={(e) => setT2(e.target.value)} />
                </label>
              </div>
            </>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <label className="text-sm text-muted">
                Din ziua
                <input
                  type="date"
                  className={field + " mt-1"}
                  value={from}
                  onChange={(e) => {
                    setFrom(e.target.value);
                    if (to < e.target.value) setTo(e.target.value);
                  }}
                />
              </label>
              <label className="text-sm text-muted">
                Până în ziua (inclusiv)
                <input type="date" className={field + " mt-1"} value={to} onChange={(e) => setTo(e.target.value)} />
              </label>
            </div>
          )}

          <input className={field} placeholder="Motiv (opțional, îl vezi doar tu)" value={reason} onChange={(e) => setReason(e.target.value)} />
          <button onClick={check} disabled={busy} className="w-full rounded-full bg-brand py-3.5 font-semibold text-white disabled:opacity-50">
            {busy ? "Se verifică..." : "Adaugă"}
          </button>
        </div>
      )}
      {msg && <p className={"mt-3 text-sm font-semibold " + (msg.ok ? "text-brand" : "text-danger")}>{msg.text}</p>}
    </div>
  );
}
