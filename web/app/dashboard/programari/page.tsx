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
  clients: { name: string; phone: string } | null;
};

const statusLabel: Record<Appt["status"], string> = {
  confirmed: "Confirmată",
  cancelled: "Anulată",
  completed: "Efectuată",
  no_show: "Nu s-a prezentat",
};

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
      setAppts((data as unknown as Appt[]) ?? []);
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

  if (loading) return <main className="mx-auto mt-16 max-w-md p-4">Se încarcă...</main>;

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

  return (
    <main className="mx-auto mt-10 max-w-xl p-4 pb-20">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Programări</h1>
        <a href="/dashboard" className="text-sm underline">
          ← Înapoi la {salonName}
        </a>
      </div>

      <label className="mt-3 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={showPast} onChange={togglePast} />
        Arată și ultimele 30 de zile
      </label>

      {msg && <p className="mt-4 font-semibold text-red-600">{msg}</p>}

      {days.length === 0 ? (
        <p className="mt-8 opacity-70">Nu ai nicio programare. Când un client rezervă, apare aici.</p>
      ) : (
        days.map((d) => (
          <section key={d.key} className="mt-6">
            <h2 className="mb-2 text-lg font-semibold capitalize">{d.label}</h2>
            <ul className="space-y-2">
              {d.items.map((a) => (
                <li
                  key={a.id}
                  className={
                    "rounded border border-gray-300 p-3 " + (a.status === "cancelled" ? "opacity-50" : "")
                  }
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold">
                        {hhmm(a.starts_at)}–{hhmm(a.ends_at)} · {a.services?.name ?? "Serviciu șters"}
                      </p>
                      <p className="text-sm">
                        {a.clients?.name} ·{" "}
                        <a className="underline" href={`tel:${a.clients?.phone}`}>
                          {a.clients?.phone}
                        </a>
                      </p>
                      <p className="text-sm opacity-70">cu {a.staff?.name}</p>
                    </div>
                    <span className="text-xs opacity-70">{statusLabel[a.status]}</span>
                  </div>
                  {a.status === "confirmed" && (
                    <div className="mt-2 flex flex-wrap gap-3 text-sm">
                      <button onClick={() => setStatus(a.id, "completed")} className="underline">
                        Efectuată
                      </button>
                      <button onClick={() => setStatus(a.id, "no_show")} className="underline">
                        Nu s-a prezentat
                      </button>
                      <button onClick={() => setStatus(a.id, "cancelled")} className="text-red-600 underline">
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