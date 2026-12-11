"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import AppointmentForm, { dateKey, timeKey, type FLink, type FService, type EditTarget } from "./AppointmentForm";

type Staff = { id: string; name: string };
type Status = "confirmed" | "cancelled" | "completed" | "no_show";
type Appt = {
  id: string;
  staff_id: string;
  service_id: string;
  starts_at: string;
  ends_at: string;
  status: Status;
  services: { name: string; price_lei: number } | null;
  clients: { name: string; phone: string | null } | null;
};
type Off = { id: string; staff_id: string; starts_at: string; ends_at: string; reason: string | null };
type Hours = { staff_id: string; weekday: number; start_time: string; end_time: string };

const HOUR_PX = 64;
const statusLabel: Record<Status, string> = {
  confirmed: "Confirmată",
  cancelled: "Anulată",
  completed: "Efectuată",
  no_show: "Nu s-a prezentat",
};
const block: Record<Status, string> = {
  confirmed: "bg-brand-soft border-brand",
  completed: "bg-emerald-100 border-emerald-600",
  no_show: "bg-amber-100 border-amber-600",
  cancelled: "bg-line border-muted",
};

const key = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit" });
const minsOf = (d: Date) => d.getHours() * 60 + d.getMinutes();
const toMin = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
};
const initials = (n: string) =>
  n
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");
// intervalele în care specialistul nu lucrează (în minute), în afara programului și în pauze
function closedRanges(wh: Hours[], lo: number, hi: number): [number, number][] {
  const open = wh.map((h) => [toMin(h.start_time), toMin(h.end_time)] as [number, number]).sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  let cur = lo;
  for (const [s0, e0] of open) {
    if (s0 > cur) out.push([cur, Math.min(s0, hi)]);
    cur = Math.max(cur, e0);
  }
  if (cur < hi) out.push([cur, hi]);
  return out.filter(([x, y]) => y > x);
}
// o programare confirmată al cărei timp a trecut se consideră efectuată, dacă nu s-a ales altceva
const autoDone = <T extends { status: string; ends_at: string }>(rows: T[]): T[] =>
  rows.map((a) => (a.status === "confirmed" && new Date(a.ends_at).getTime() < Date.now() ? { ...a, status: "completed" } : a));

const waLink = (phone: string) => {
  const d = phone.replace(/\D/g, "");
  return `https://wa.me/${d.startsWith("0") ? "40" + d.slice(1) : d}`;
};

export default function CalendarPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [salonId, setSalonId] = useState("");
  const [staff, setStaff] = useState<Staff[]>([]);
  const [hours, setHours] = useState<Hours[]>([]);
  const [appts, setAppts] = useState<Appt[]>([]);
  const [day, setDay] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  });
  const [open, setOpen] = useState<Appt | null>(null);
  const [services, setServices] = useState<FService[]>([]);
  const [links, setLinks] = useState<FLink[]>([]);
  const [offs, setOffs] = useState<Off[]>([]);
  const [seriesId, setSeriesId] = useState<string | null>(null);
  const [form, setForm] = useState<{ edit: EditTarget | null; staffId?: string; date: string; time: string } | null>(null);
  const [showCancelled, setShowCancelled] = useState(false);
  const [msg, setMsg] = useState("");

  const loadDay = useCallback(async (sid: string, d: Date) => {
    const from = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const to = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
    const { data, error } = await supabase
      .from("appointments")
      .select("id,staff_id,service_id,starts_at,ends_at,status,services(name,price_lei),clients(name,phone)")
      .eq("salon_id", sid)
      .gte("starts_at", from.toISOString())
      .lt("starts_at", to.toISOString())
      .order("starts_at");
    if (error) return setMsg(error.message);
    setAppts(autoDone((data as unknown as Appt[]) ?? []));
    const off = await supabase
      .from("time_off")
      .select("id,staff_id,starts_at,ends_at,reason")
      .eq("salon_id", sid)
      .lt("starts_at", to.toISOString())
      .gt("ends_at", from.toISOString());
    setOffs((off.data as Off[]) ?? []);
  }, []);

  useEffect(() => {
    (async () => {
      const { data } = await supabase.auth.getUser();
      if (!data.user) return router.replace("/login");
      const { data: s } = await supabase.from("salons").select("id").eq("owner_id", data.user.id).limit(1);
      if (!s || !s.length) return router.replace("/dashboard");
      setSalonId(s[0].id);
      const [st, wh, sv, ln] = await Promise.all([
        supabase.from("staff").select("id,name").eq("salon_id", s[0].id).order("name"),
        supabase.from("working_hours").select("staff_id,weekday,start_time,end_time").eq("salon_id", s[0].id),
        supabase.from("services").select("id,name,duration_min,price_lei").eq("salon_id", s[0].id).order("name"),
        supabase.from("staff_services").select("staff_id,service_id").eq("salon_id", s[0].id),
      ]);
      setServices((sv.data as FService[]) ?? []);
      setLinks((ln.data as FLink[]) ?? []);
      setStaff((st.data as Staff[]) ?? []);
      setHours((wh.data as Hours[]) ?? []);
      setLoading(false);
    })();
  }, [router]);

  useEffect(() => {
    if (salonId) loadDay(salonId, day);
  }, [salonId, day, loadDay]);

  // programările recurente: aflăm dacă cea deschisă face parte dintr-o serie (coloana poate lipsi, atunci ignorăm)
  useEffect(() => {
    setSeriesId(null);
    if (!open) return;
    let off = false;
    (async () => {
      const { data, error } = await supabase.from("appointments").select("series_id").eq("id", open.id).limit(1);
      if (!off && !error && data && data.length) setSeriesId((data[0] as { series_id: string | null }).series_id ?? null);
    })();
    return () => {
      off = true;
    };
  }, [open]);

  async function cancelSeries(a: Appt) {
    if (!seriesId) return;
    if (!confirm("Oprești repetarea? Se anulează această programare și toate cele următoare din serie, iar orele devin din nou libere.")) return;
    setMsg("");
    await supabase.from("recurring_series").update({ active: false }).eq("id", seriesId);
    const { error } = await supabase
      .from("appointments")
      .update({ status: "cancelled" })
      .eq("series_id", seriesId)
      .eq("status", "confirmed")
      .gte("starts_at", a.starts_at);
    if (error) return setMsg(error.message);
    setOpen(null);
    await loadDay(salonId, day);
  }

  function openNew(staffId?: string, time?: string) {
    const now = new Date();
    const rounded = Math.ceil(minsOf(now) / 15) * 15;
    setForm({
      edit: null,
      staffId,
      date: dateKey(day),
      time: time ?? (key(day) === key(now) ? `${String(Math.min(23, Math.floor(rounded / 60))).padStart(2, "0")}:${String(rounded % 60).padStart(2, "0")}` : "10:00"),
    });
  }

  function openEdit(a: Appt) {
    setOpen(null);
    setForm({
      edit: {
        id: a.id,
        staff_id: a.staff_id,
        service_id: a.service_id,
        starts_at: a.starts_at,
        client_name: a.clients?.name ?? "",
        client_phone: a.clients?.phone ?? null,
      },
      date: dateKey(new Date(a.starts_at)),
      time: timeKey(new Date(a.starts_at)),
    });
  }

  async function setStatus(a: Appt, status: Status) {
    if (status === "cancelled" && !confirm("Anulezi programarea? Ora devine din nou liberă.")) return;
    setMsg("");
    const { error } = await supabase.from("appointments").update({ status }).eq("id", a.id);
    if (error) return setMsg(error.message);
    setOpen(null);
    await loadDay(salonId, day);
  }

  const shown = useMemo(() => appts.filter((a) => showCancelled || a.status !== "cancelled"), [appts, showCancelled]);
  const wd = day.getDay() === 0 ? 7 : day.getDay();

  // intervalul de ore afișat
  const { startH, endH } = useMemo(() => {
    let lo = 8 * 60;
    let hi = 20 * 60;
    for (const h of hours.filter((x) => x.weekday === wd)) {
      lo = Math.min(lo, toMin(h.start_time));
      hi = Math.max(hi, toMin(h.end_time));
    }
    for (const a of shown) {
      lo = Math.min(lo, minsOf(new Date(a.starts_at)));
      hi = Math.max(hi, minsOf(new Date(a.ends_at)));
    }
    return { startH: Math.floor(lo / 60), endH: Math.min(24, Math.ceil(hi / 60)) };
  }, [hours, shown, wd]);

  // săptămâna curentă (luni–duminică) pentru bandă
  const week = useMemo(() => {
    const mondayOffset = (day.getDay() + 6) % 7;
    return Array.from({ length: 7 }, (_, i) => new Date(day.getFullYear(), day.getMonth(), day.getDate() - mondayOffset + i));
  }, [day]);

  const today = key(new Date());
  const hourMarks = Array.from({ length: endH - startH }, (_, i) => startH + i);
  const totalPx = (endH - startH) * HOUR_PX;
  const now = new Date();
  const nowTop = ((minsOf(now) - startH * 60) / 60) * HOUR_PX;

  if (loading) return <main className="mx-auto max-w-md px-4 pt-10 text-muted">Se încarcă...</main>;

  const title = day.toLocaleDateString("ro-RO", { weekday: "long", day: "numeric", month: "long" });

  return (
    <main className="mx-auto max-w-2xl px-4 pb-28 pt-6">
      <div className="flex items-center justify-between">
        <h1 className="font-heading text-2xl font-semibold capitalize">{title}</h1>
        {key(day) !== today && (
          <button
            onClick={() => setDay(new Date(now.getFullYear(), now.getMonth(), now.getDate()))}
            className="rounded-full bg-brand-soft px-4 py-1.5 text-sm font-semibold text-brand"
          >
            Azi
          </button>
        )}
      </div>

      <div className="mt-3 flex items-center gap-1">
        <button
          aria-label="Săptămâna trecută"
          onClick={() => setDay(new Date(day.getFullYear(), day.getMonth(), day.getDate() - 7))}
          className="h-9 w-7 text-xl text-muted"
        >
          ‹
        </button>
        <div className="grid flex-1 grid-cols-7">
          {week.map((d) => {
            const on = key(d) === key(day);
            return (
              <button key={key(d)} onClick={() => setDay(d)} className="flex flex-col items-center gap-1 py-1">
                <span className="text-xs capitalize text-muted">
                  {d.toLocaleDateString("ro-RO", { weekday: "short" }).replace(".", "").slice(0, 2)}
                </span>
                <span
                  className={
                    "flex h-9 w-9 items-center justify-center rounded-full text-sm font-semibold " +
                    (on ? "bg-brand text-white" : key(d) === today ? "border border-brand text-brand" : "")
                  }
                >
                  {d.getDate()}
                </span>
              </button>
            );
          })}
        </div>
        <button
          aria-label="Săptămâna viitoare"
          onClick={() => setDay(new Date(day.getFullYear(), day.getMonth(), day.getDate() + 7))}
          className="h-9 w-7 text-xl text-muted"
        >
          ›
        </button>
      </div>

      {msg && <p className="mt-3 font-semibold text-danger">{msg}</p>}

      {staff.length === 0 ? (
        <p className="mt-8 text-muted">Adaugă un specialist la Setări ca să apară calendarul.</p>
      ) : (
        <>
          <div className="mt-4 max-h-[calc(100vh-270px)] overflow-auto rounded-2xl bg-white shadow-[0_1px_2px_rgba(20,35,42,0.06)]">
            <div style={{ minWidth: 44 + staff.length * 150 }}>
              {/* capul cu specialiștii */}
              <div
                className="sticky top-0 z-10 grid border-b border-line bg-white"
                style={{ gridTemplateColumns: `44px repeat(${staff.length}, minmax(150px, 1fr))` }}
              >
                <div />
                {staff.map((p) => (
                  <div key={p.id} className="flex items-center gap-2 border-l border-line px-2 py-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-semibold text-brand">
                      {initials(p.name)}
                    </span>
                    <span className="truncate text-sm font-semibold">{p.name}</span>
                  </div>
                ))}
              </div>

              {/* grila */}
              <div className="grid" style={{ gridTemplateColumns: `44px repeat(${staff.length}, minmax(150px, 1fr))` }}>
                <div className="relative" style={{ height: totalPx }}>
                  {hourMarks.map((h, i) => (
                    <span key={h} className="absolute right-1.5 -translate-y-1/2 text-xs text-muted" style={{ top: i * HOUR_PX, display: i === 0 ? "none" : "block" }}>
                      {h}:00
                    </span>
                  ))}
                </div>

                {staff.map((p) => {
                  const mine = shown.filter((a) => a.staff_id === p.id);
                  const wh = hours.filter((h) => h.staff_id === p.id && h.weekday === wd);
                  return (
                    <div
                      key={p.id}
                      className="relative border-l border-line"
                      style={{ height: totalPx }}
                      onClick={(e) => {
                        const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
                        const mins = startH * 60 + Math.floor(((y / HOUR_PX) * 60) / 15) * 15;
                        openNew(p.id, `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`);
                      }}
                    >
                      {/* liniile orelor */}
                      {hourMarks.map((h, i) => (
                        <div key={h} className="absolute inset-x-0 border-t border-line" style={{ top: i * HOUR_PX }} />
                      ))}
                      {/* în afara programului */}
                      {closedRanges(wh, startH * 60, endH * 60).map(([c0, c1]) => (
                        <div
                          key={c0}
                          className="absolute inset-x-0 bg-canvas/80"
                          style={{ top: ((c0 - startH * 60) / 60) * HOUR_PX, height: ((c1 - c0) / 60) * HOUR_PX }}
                        />
                      ))}
                      {offs
                        .filter((o) => o.staff_id === p.id)
                        .map((o) => {
                          const dayStart = new Date(day.getFullYear(), day.getMonth(), day.getDate());
                          const dayEnd = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
                          const s0 = new Date(Math.max(new Date(o.starts_at).getTime(), dayStart.getTime()));
                          const e0 = new Date(Math.min(new Date(o.ends_at).getTime(), dayEnd.getTime()));
                          const sMin = minsOf(s0);
                          const eMin = e0.getTime() >= dayEnd.getTime() ? 24 * 60 : minsOf(e0);
                          const top = Math.max(0, ((sMin - startH * 60) / 60) * HOUR_PX);
                          const bottom = Math.min(totalPx, ((eMin - startH * 60) / 60) * HOUR_PX);
                          if (bottom <= top) return null;
                          return (
                            <div
                              key={o.id}
                              className="pointer-events-none absolute inset-x-0 border-y border-muted/30 px-2 py-1 text-xs font-semibold text-muted"
                              style={{
                                top,
                                height: bottom - top,
                                background: "repeating-linear-gradient(45deg, rgba(102,115,120,.16) 0 6px, transparent 6px 12px)",
                              }}
                            >
                              Concediu{o.reason ? ` · ${o.reason}` : ""}
                            </div>
                          );
                        })}
                      {/* programările */}
                      {mine.map((a) => {
                        const s = new Date(a.starts_at);
                        const e = new Date(a.ends_at);
                        const top = ((minsOf(s) - startH * 60) / 60) * HOUR_PX;
                        const h = Math.max(28, ((minsOf(e) - minsOf(s)) / 60) * HOUR_PX - 2);
                        return (
                          <button
                            key={a.id}
                            onClick={(e) => {
                              e.stopPropagation();
                              setOpen(a);
                            }}
                            className={"absolute inset-x-1 overflow-hidden rounded-lg border-l-4 px-2 py-1 text-left " + block[a.status]}
                            style={{ top: top + 1, height: h }}
                          >
                            <span className="block truncate text-xs text-muted">
                              {hhmm(a.starts_at)} – {hhmm(a.ends_at)}
                            </span>
                            <span className="block truncate text-sm font-semibold">{a.clients?.name}</span>
                            {h > 58 && <span className="block truncate text-xs">{a.services?.name}</span>}
                          </button>
                        );
                      })}
                      {key(day) === today && nowTop > 0 && nowTop < totalPx && (
                        <div className="absolute inset-x-0 z-[5] border-t-2 border-danger" style={{ top: nowTop }} />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <label className="mt-3 flex items-center gap-2 text-sm text-muted">
            <input type="checkbox" checked={showCancelled} onChange={(e) => setShowCancelled(e.target.checked)} className="accent-[#0f5c5c]" />
            Arată și programările anulate
          </label>
          {shown.length === 0 && <p className="mt-3 text-sm text-muted">Nicio programare în ziua aceasta.</p>}
        </>
      )}

      {/* detalii programare */}
      {open && (
        <div className="fixed inset-0 z-30 flex items-end bg-black/40" onClick={() => setOpen(null)}>
          <div className="mx-auto w-full max-w-md rounded-t-3xl bg-white p-5 pb-8" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-heading text-3xl font-semibold leading-none">
                  {hhmm(open.starts_at)}
                  <span className="ml-1 text-lg font-normal text-muted">– {hhmm(open.ends_at)}</span>
                </p>
                <p className="mt-2 font-semibold">{open.services?.name ?? "Serviciu șters"}</p>
                <p className="text-sm text-muted">
                  {staff.find((p) => p.id === open.staff_id)?.name} · {Number(open.services?.price_lei ?? 0)} lei
                </p>
              </div>
              <span className="rounded-full bg-canvas px-3 py-1 text-xs font-semibold">
                {seriesId ? "↻ " : ""}
                {statusLabel[open.status]}
              </span>
            </div>

            <div className="mt-4 rounded-xl bg-canvas p-4">
              <p className="font-semibold">{open.clients?.name}</p>
              <p className="text-sm text-muted">{open.clients?.phone ?? "Fără telefon"}</p>
              {open.clients?.phone && (
                <div className="mt-3 flex gap-2">
                  <a href={`tel:${open.clients.phone}`} className="rounded-full bg-brand px-5 py-2 text-sm font-semibold text-white">
                    Apel
                  </a>
                  <a
                    href={waLink(open.clients.phone)}
                    target="_blank"
                    className="rounded-full bg-emerald-100 px-5 py-2 text-sm font-semibold text-emerald-800"
                  >
                    WhatsApp
                  </a>
                </div>
              )}
            </div>

            {open.status !== "cancelled" && (
              <div className="mt-4 flex flex-wrap gap-2">
                <button onClick={() => openEdit(open)} className="rounded-full bg-brand-soft px-4 py-2 text-sm font-semibold text-brand">
                  Mută / modifică
                </button>
                {open.status !== "completed" && (
                  <button onClick={() => setStatus(open, "completed")} className="rounded-full border border-line px-4 py-2 text-sm font-semibold">
                    Efectuată
                  </button>
                )}
                {open.status !== "no_show" && (
                  <button onClick={() => setStatus(open, "no_show")} className="rounded-full border border-line px-4 py-2 text-sm font-semibold">
                    Nu s-a prezentat
                  </button>
                )}
                <button onClick={() => setStatus(open, "cancelled")} className="rounded-full border border-line px-4 py-2 text-sm font-semibold text-danger">
                  Anulează
                </button>
                {seriesId && (
                  <button onClick={() => cancelSeries(open)} className="rounded-full border border-line px-4 py-2 text-sm font-semibold text-danger">
                    Oprește repetarea (anulează și următoarele)
                  </button>
                )}
              </div>
            )}
            <button onClick={() => setOpen(null)} className="mt-4 w-full rounded-full bg-canvas py-3 font-semibold">
              Închide
            </button>
          </div>
        </div>
      )}

      {!form && !open && staff.length > 0 && (
        <button
          onClick={() => openNew()}
          aria-label="Programare nouă"
          className="fixed bottom-20 right-4 z-20 flex h-14 w-14 items-center justify-center rounded-full bg-brand text-3xl text-white shadow-lg"
        >
          +
        </button>
      )}

      {form && (
        <AppointmentForm
          salonId={salonId}
          staff={staff}
          services={services}
          links={links}
          edit={form.edit}
          initial={{ staffId: form.staffId, date: form.date, time: form.time }}
          onClose={() => setForm(null)}
          onSaved={(d) => {
            setForm(null);
            const [y, m, dd] = d.split("-").map(Number);
            const target = new Date(y, m - 1, dd);
            if (key(target) === key(day)) loadDay(salonId, day);
            else setDay(target);
          }}
        />
      )}
    </main>
  );
}