"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";

type Day = { on: boolean; start: string; end: string; brk: boolean; bs: string; be: string };
type Row = { id: string; weekday: number; start_time: string; end_time: string };

const NAMES = ["Luni", "Marți", "Miercuri", "Joi", "Vineri", "Sâmbătă", "Duminică"];
const t5 = (t: string) => t.slice(0, 5);
const blank = (): Day => ({ on: false, start: "09:00", end: "18:00", brk: false, bs: "13:00", be: "14:00" });

const timeInput =
  "w-full rounded-lg border border-line bg-white px-2 py-2 text-base text-ink focus:border-brand";

export default function WorkingHours({ staffId, salonId, staffName }: { staffId: string; salonId: string; staffName: string }) {
  const [open, setOpen] = useState(false);
  const [days, setDays] = useState<Day[]>(() => Array.from({ length: 7 }, blank));
  const [oldIds, setOldIds] = useState<string[]>([]);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [saving, setSaving] = useState(false);

  async function load() {
    const { data, error } = await supabase
      .from("working_hours")
      .select("id,weekday,start_time,end_time")
      .eq("staff_id", staffId)
      .order("start_time");
    if (error) return setMsg({ text: error.message, ok: false });
    const rows = (data as Row[]) ?? [];
    setOldIds(rows.map((r) => r.id));
    const next = Array.from({ length: 7 }, blank);
    for (let wd = 1; wd <= 7; wd++) {
      const r = rows.filter((x) => x.weekday === wd);
      if (!r.length) continue;
      const d = next[wd - 1];
      d.on = true;
      d.start = t5(r[0].start_time);
      d.end = t5(r[r.length - 1].end_time);
      if (r.length >= 2) {
        d.brk = true;
        d.bs = t5(r[0].end_time);
        d.be = t5(r[1].start_time);
      }
    }
    setDays(next);
  }

  async function toggle() {
    if (!open) await load();
    setOpen(!open);
    setMsg(null);
  }

  function patch(i: number, p: Partial<Day>) {
    setDays((ds) => ds.map((d, k) => (k === i ? { ...d, ...p } : d)));
  }

  function copyMonday() {
    setDays((ds) => ds.map((d, k) => (k >= 1 && k <= 4 ? { ...ds[0] } : d)));
    setMsg({ text: "Programul de luni a fost copiat peste marți–vineri. Apasă Salvează.", ok: true });
  }

  async function save() {
    setMsg(null);
    const rows: { salon_id: string; staff_id: string; weekday: number; start_time: string; end_time: string }[] = [];
    for (let i = 0; i < 7; i++) {
      const d = days[i];
      if (!d.on) continue;
      if (d.end <= d.start) return setMsg({ text: `${NAMES[i]}: ora de final trebuie să fie după ora de început.`, ok: false });
      if (d.brk) {
        if (!(d.start < d.bs && d.bs < d.be && d.be < d.end))
          return setMsg({ text: `${NAMES[i]}: pauza trebuie să fie în interiorul programului.`, ok: false });
        rows.push({ salon_id: salonId, staff_id: staffId, weekday: i + 1, start_time: d.start, end_time: d.bs });
        rows.push({ salon_id: salonId, staff_id: staffId, weekday: i + 1, start_time: d.be, end_time: d.end });
      } else {
        rows.push({ salon_id: salonId, staff_id: staffId, weekday: i + 1, start_time: d.start, end_time: d.end });
      }
    }
    setSaving(true);
    // întâi adăugăm programul nou, abia apoi ștergem pe cel vechi, ca să nu rămâi niciodată fără program
    if (rows.length) {
      const ins = await supabase.from("working_hours").insert(rows);
      if (ins.error) {
        setSaving(false);
        return setMsg({ text: ins.error.message, ok: false });
      }
    }
    if (oldIds.length) {
      const del = await supabase.from("working_hours").delete().in("id", oldIds);
      if (del.error) {
        setSaving(false);
        return setMsg({ text: "Programul nou s-a salvat, dar cel vechi nu s-a șters: " + del.error.message, ok: false });
      }
    }
    await load();
    setSaving(false);
    setMsg({ text: "Salvat. Clienții văd imediat orele noi.", ok: true });
  }

  return (
    <div className="mt-2">
      <button onClick={toggle} className="text-sm underline">
        {open ? "Ascunde programul" : "Program de lucru"}
      </button>
      {open && (
        <div className="mt-2 rounded-xl bg-canvas p-3">
          <p className="mb-3 text-sm font-semibold">Program pentru {staffName}</p>
          <div className="space-y-3">
            {days.map((d, i) => (
              <div key={i} className="rounded-lg bg-white p-3">
                <label className="flex items-center gap-2 font-semibold">
                  <input type="checkbox" checked={d.on} onChange={(e) => patch(i, { on: e.target.checked })} className="h-4 w-4 accent-[#0f5c5c]" />
                  {NAMES[i]}
                  {!d.on && <span className="ml-auto text-sm font-normal text-muted">liber</span>}
                </label>
                {d.on && (
                  <div className="mt-3 space-y-3">
                    <div className="grid grid-cols-2 gap-2">
                      <label className="text-xs text-muted">
                        De la
                        <input type="time" className={timeInput + " mt-1"} value={d.start} onChange={(e) => patch(i, { start: e.target.value })} />
                      </label>
                      <label className="text-xs text-muted">
                        Până la
                        <input type="time" className={timeInput + " mt-1"} value={d.end} onChange={(e) => patch(i, { end: e.target.value })} />
                      </label>
                    </div>
                    <label className="flex items-center gap-2 text-sm">
                      <input type="checkbox" checked={d.brk} onChange={(e) => patch(i, { brk: e.target.checked })} className="h-4 w-4 accent-[#0f5c5c]" />
                      Pauză de masă
                    </label>
                    {d.brk && (
                      <div className="grid grid-cols-2 gap-2">
                        <label className="text-xs text-muted">
                          Pauză de la
                          <input type="time" className={timeInput + " mt-1"} value={d.bs} onChange={(e) => patch(i, { bs: e.target.value })} />
                        </label>
                        <label className="text-xs text-muted">
                          Până la
                          <input type="time" className={timeInput + " mt-1"} value={d.be} onChange={(e) => patch(i, { be: e.target.value })} />
                        </label>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button onClick={save} disabled={saving} className="rounded-full bg-brand px-5 py-2.5 font-semibold text-white disabled:opacity-50">
              {saving ? "Se salvează..." : "Salvează"}
            </button>
            <button onClick={copyMonday} className="rounded-full border border-line bg-white px-4 py-2.5 text-sm font-semibold">
              Copiază luni peste marți–vineri
            </button>
          </div>
          {msg && <p className={"mt-3 text-sm font-semibold " + (msg.ok ? "text-brand" : "text-danger")}>{msg.text}</p>}
        </div>
      )}
    </div>
  );
}
