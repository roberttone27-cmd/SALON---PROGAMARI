"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Appt = {
  id: string;
  starts_at: string;
  ends_at: string;
  status: "confirmed" | "cancelled" | "completed" | "no_show";
  source: string;
  staff: { name: string } | null;
  services: { name: string; price_lei: number } | null;
  clients: { name: string; phone: string | null } | null;
};

const statusLabel: Record<Appt["status"], string> = {
  confirmed: "Confirmată",
  cancelled: "Anulată",
  completed: "Efectuată",
  no_show: "Nu s-a prezentat",
};

// o programare confirmată al cărei timp a trecut se consideră efectuată, dacă nu s-a ales altceva
const autoDone = <T extends { status: string; ends_at: string }>(rows: T[]): T[] =>
  rows.map((a) => (a.status === "confirmed" && new Date(a.ends_at).getTime() < Date.now() ? { ...a, status: "completed" } : a));

const hhmm = (iso: string) =>
  new Date(iso).toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit" });
const dayLabel = (iso: string) =>
  new Date(iso).toLocaleDateString("ro-RO", { weekday: "long", day: "numeric", month: "long" });
const dayKey = (iso: string) => new Date(iso).toLocaleDateString("sv-SE");

export default function ProgramariPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [salonId, setSalonId] = useState<string | null>(null);
  const [salonName, setSalonName] = useState("");
  const [appts, setAppts] = useState<Appt[]>([]);
  const [showPast, setShowPast] = useState(false);
  const [msg, setMsg] = useState("");

  const load = useCallback(
    async (sid: string, past: boolean) => {
      const from = new Date();
      if (past) from.setDate(from.getDate() - 30);
      else from.setHours(0, 0, 0, 0);
      const { data, error } = await supabase
        .from("appointments")
        .select(
          "id,starts_at,ends_at,status,source,staff(name),services(name,price_lei),clients(name,phone)"
        )
        .eq("salon_id", sid)
        .gte("starts_at", from.toISOString())
        .order("starts_at", { ascending: true });
      if (error) {
        setMsg(error.message);
        return;
      }
      setAppts(autoDone((data as unknown as Appt[]) ?? []));
    },
    []
  );

  useEffect(() => {
    (async () => {
      const { data } = await supabase.auth.getUser();
      if (!data.user) {
        router.replace("/login");
        return;
      }
      const { data: rows } = await supabase
        .from("salons")
        .select("id,name")
        .eq("owner_id", data.user.id)
        .limit(1);
      if (!rows || !rows.length) {
        router.replace("/dashboard");
        return;
      }
      setSalonId(rows[0].id);
      setSalonName(rows[0].name);
      await load(rows[0].id, false);
      setLoading(false);
    })();
  }, [router, load]);

  async function setStatus(id: string, status: Appt["status"]) {
    if (!salonId) return;
    if (status === "cancelled" && !confirm("Anulezi programarea? Ora devine din nou liberă.")) return;
    setMsg("");
    const { error } = await supabase.from("appointments").update({ status }).eq("id", id);
    if (error) return setMsg(error.message);
    await load(salonId, showPast);
  }

  async function togglePast() {
    if (!salonId) return;
    const next = !showPast;
    setShowPast(next);
    await load(salonId, next);
  }

  if (loading) return <main className="mx-auto max-w-md px-4 pt-10 text-muted">Se încarcă...</main>;

  // grupare pe zile
  const days: { key: string; label: string; items: Appt[] }[] = [];
  for (const a of appts) {
    const k = dayKey(a.starts_at);
    let g = days.find((d) => d.key === k);
    if (!g) {
      g = { key: k, label: dayLabel(a.starts_at), items: [] };
      days.push(g);
    }
    g.items.push(a);
  }

  const chip: Record<Appt["status"], string> = {
    confirmed: "bg-brand-soft text-brand",
    completed: "bg-emerald-100 text-emerald-800",
    no_show: "bg-amber-100 text-amber-800",
    cancelled: "bg-line text-muted",
  };
  const pill = "rounded-full border border-line px-4 py-2 text-sm font-semibold transition-colors hover:border-brand";

  return (
    <main className="mx-auto max-w-md px-4 pb-28 pt-6">
      <h1 className="font-heading text-2xl font-semibold">Programări</h1>
      <p className="text-sm text-muted">{salonName}</p>

      <label className="mt-3 flex items-center gap-2 text-sm text-muted">
        <input type="checkbox" checked={showPast} onChange={togglePast} className="accent-[#0f5c5c]" />
        Arată și ultimele 30 de zile
      </label>

      {msg && <p className="mt-4 font-semibold text-danger">{msg}</p>}

      {days.length === 0 ? (
        <div className="mt-6 rounded-2xl bg-white p-5 shadow-[0_1px_2px_rgba(20,35,42,0.06)]">
          <p className="font-semibold">Nu ai nicio programare</p>
          <p className="mt-1 text-sm text-muted">
            Trimite clienților linkul paginii de rezervare (îl găsești la Setări). Când cineva rezervă, apare aici.
          </p>
        </div>
      ) : (
        days.map((d) => (
          <section key={d.key} className="mt-6">
            <h2 className="mb-2 font-heading text-lg font-semibold capitalize">{d.label}</h2>
            <ul className="space-y-3">
              {d.items.map((a) => (
                <li
                  key={a.id}
                  className={
                    "rounded-2xl bg-white p-4 shadow-[0_1px_2px_rgba(20,35,42,0.06)] " +
                    (a.status === "cancelled" ? "opacity-60" : "")
                  }
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-heading text-2xl font-semibold leading-none">
                        {hhmm(a.starts_at)}
                        <span className="ml-1 text-base font-normal text-muted">– {hhmm(a.ends_at)}</span>
                      </p>
                      <p className="mt-2 font-semibold">{a.services?.name ?? "Serviciu șters"}</p>
                      <p className="text-sm text-muted">cu {a.staff?.name}</p>
                    </div>
                    <span className={"rounded-full px-3 py-1 text-xs font-semibold " + chip[a.status]}>
                      {statusLabel[a.status]}
                    </span>
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-line pt-3">
                    <p className="text-sm font-semibold">{a.clients?.name}</p>
                    {a.clients?.phone ? (
                      <a
                        href={`tel:${a.clients.phone}`}
                        className="rounded-full bg-brand-soft px-4 py-1.5 text-sm font-semibold text-brand"
                      >
                        {a.clients.phone}
                      </a>
                    ) : (
                      <span className="text-sm text-muted">fără telefon</span>
                    )}
                  </div>
                  {a.status !== "cancelled" && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {a.status !== "completed" && (
                        <button onClick={() => setStatus(a.id, "completed")} className={pill}>
                          Efectuată
                        </button>
                      )}
                      {a.status !== "no_show" && (
                        <button onClick={() => setStatus(a.id, "no_show")} className={pill}>
                          Nu s-a prezentat
                        </button>
                      )}
                      <button onClick={() => setStatus(a.id, "cancelled")} className={pill + " text-danger"}>
                        Anulează
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </main>
  );
}