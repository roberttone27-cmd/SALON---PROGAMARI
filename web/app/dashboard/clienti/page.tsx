"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Client = { id: string; name: string; phone: string | null; notes: string | null; no_show_count: number };
type Status = "confirmed" | "cancelled" | "completed" | "no_show";
type Appt = {
  id: string;
  client_id: string;
  starts_at: string;
  ends_at: string;
  status: Status;
  services: { name: string; price_lei: number } | null;
  staff: { name: string } | null;
};

const statusLabel: Record<Status, string> = {
  confirmed: "Confirmată",
  cancelled: "Anulată",
  completed: "Efectuată",
  no_show: "Nu s-a prezentat",
};
const chip: Record<Status, string> = {
  confirmed: "bg-brand-soft text-brand",
  completed: "bg-emerald-100 text-emerald-800",
  no_show: "bg-amber-100 text-amber-800",
  cancelled: "bg-line text-muted",
};

const field =
  "w-full rounded-xl border border-line bg-white px-4 py-3 text-base text-ink placeholder:text-muted focus:border-brand";
const card = "rounded-2xl bg-white shadow-[0_1px_2px_rgba(20,35,42,0.06)]";

// o programare confirmată al cărei timp a trecut se consideră efectuată, dacă nu s-a ales altceva
const autoDone = <T extends { status: string; ends_at: string }>(rows: T[]): T[] =>
  rows.map((a) => (a.status === "confirmed" && new Date(a.ends_at).getTime() < Date.now() ? { ...a, status: "completed" } : a));

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("ro-RO", { day: "numeric", month: "short", year: "numeric" });
const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit" });
const initials = (n: string) =>
  n
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");
const waLink = (phone: string) => {
  const d = phone.replace(/\D/g, "");
  return `https://wa.me/${d.startsWith("0") ? "40" + d.slice(1) : d}`;
};

export default function ClientiPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [salonId, setSalonId] = useState("");
  const [clients, setClients] = useState<Client[]>([]);
  const [appts, setAppts] = useState<Appt[]>([]);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Client | "new" | null>(null);
  const [msg, setMsg] = useState("");

  // câmpurile din fereastra de detalii
  const [fName, setFName] = useState("");
  const [fPhone, setFPhone] = useState("");
  const [fNotes, setFNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [formMsg, setFormMsg] = useState<{ text: string; ok: boolean } | null>(null);

  const load = useCallback(async (sid: string) => {
    const [c, a] = await Promise.all([
      supabase.from("clients").select("id,name,phone,notes,no_show_count").eq("salon_id", sid).order("name").range(0, 999),
      supabase
        .from("appointments")
        .select("id,client_id,starts_at,ends_at,status,services(name,price_lei),staff(name)")
        .eq("salon_id", sid)
        .order("starts_at", { ascending: false })
        .limit(1000),
    ]);
    if (c.error) return setMsg(c.error.message);
    setClients((c.data as Client[]) ?? []);
    setAppts(autoDone((a.data as unknown as Appt[]) ?? []));
  }, []);

  useEffect(() => {
    (async () => {
      const { data } = await supabase.auth.getUser();
      if (!data.user) return router.replace("/login");
      const { data: s } = await supabase.from("salons").select("id").eq("owner_id", data.user.id).limit(1);
      if (!s || !s.length) return router.replace("/dashboard");
      setSalonId(s[0].id);
      await load(s[0].id);
      setLoading(false);
    })();
  }, [router, load]);

  const now = Date.now();
  const stats = useMemo(() => {
    const m = new Map<string, { last: string | null; done: number; next: string | null }>();
    for (const a of appts) {
      const e = m.get(a.client_id) ?? { last: null, done: 0, next: null };
      const t = new Date(a.starts_at).getTime();
      if (a.status === "completed") e.done++;
      if (a.status !== "cancelled" && t <= now && (!e.last || a.starts_at > e.last)) e.last = a.starts_at;
      if (a.status === "confirmed" && t > now && (!e.next || a.starts_at < e.next)) e.next = a.starts_at;
      m.set(a.client_id, e);
    }
    return m;
  }, [appts, now]);

  // programările rapide „Fără client" nu aglomerează lista
  const visible = useMemo(() => {
    const text = q.trim().toLowerCase();
    const digits = q.replace(/\D/g, "");
    return clients
      .filter((c) => !(c.name === "Fără client" && !c.phone))
      .filter(
        (c) =>
          !text ||
          c.name.toLowerCase().includes(text) ||
          (digits.length >= 3 && (c.phone ?? "").replace(/\D/g, "").includes(digits))
      )
      .sort((a, b) => {
        const la = stats.get(a.id)?.last ?? "";
        const lb = stats.get(b.id)?.last ?? "";
        if (la !== lb) return la < lb ? 1 : -1;
        return a.name.localeCompare(b.name, "ro");
      });
  }, [clients, q, stats]);

  function openClient(c: Client | "new") {
    setSel(c);
    setFormMsg(null);
    setFName(c === "new" ? "" : c.name);
    setFPhone(c === "new" ? "" : c.phone ?? "");
    setFNotes(c === "new" ? "" : c.notes ?? "");
  }

  async function save() {
    setFormMsg(null);
    if (fName.trim().length < 2) return setFormMsg({ text: "Scrie numele clientului.", ok: false });
    const phone = fPhone.trim() || null;
    setSaving(true);
    const payload = { name: fName.trim(), phone, notes: fNotes.trim() || null };
    const res =
      sel === "new"
        ? await supabase.from("clients").insert({ salon_id: salonId, ...payload })
        : await supabase.from("clients").update(payload).eq("id", (sel as Client).id);
    setSaving(false);
    if (res.error) {
      return setFormMsg({
        text:
          res.error.code === "23505"
            ? "Ai deja un client cu acest număr de telefon."
            : res.error.message.includes("null value")
              ? "Clienții fără telefon cer un script în baza de date (sql/002-client-fara-telefon.sql)."
              : res.error.message,
        ok: false,
      });
    }
    await load(salonId);
    setSel(null);
  }

  if (loading) return <main className="mx-auto max-w-md px-4 pt-10 text-muted">Se încarcă...</main>;

  const history = sel && sel !== "new" ? appts.filter((a) => a.client_id === sel.id) : [];
  const st = sel && sel !== "new" ? stats.get(sel.id) : undefined;

  return (
    <main className="mx-auto max-w-md px-4 pb-28 pt-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-semibold">Clienți</h1>
          <p className="text-sm text-muted">{visible.length} {visible.length === 1 ? "client" : "clienți"}</p>
        </div>
        <button onClick={() => openClient("new")} className="rounded-full bg-brand px-5 py-2.5 text-sm font-semibold text-white">
          Client nou
        </button>
      </div>

      <input
        className={field + " mt-4"}
        placeholder="Caută după nume sau telefon"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />

      {msg && <p className="mt-3 font-semibold text-danger">{msg}</p>}

      {visible.length === 0 ? (
        <div className={card + " mt-4 p-5"}>
          <p className="font-semibold">{q ? "Niciun client găsit" : "Nu ai clienți încă"}</p>
          <p className="mt-1 text-sm text-muted">
            {q
              ? "Verifică ortografia sau încearcă doar o parte din telefon."
              : "Clienții apar aici când rezervă online sau când îi adaugi la o programare. Poți adăuga unul și manual."}
          </p>
        </div>
      ) : (
        <ul className="mt-4 space-y-2">
          {visible.map((c) => {
            const s = stats.get(c.id);
            return (
              <li key={c.id}>
                <button onClick={() => openClient(c)} className={card + " flex w-full items-center gap-3 p-4 text-left"}>
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-soft font-semibold text-brand">
                    {initials(c.name)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{c.name}</span>
                    <span className="block text-sm text-muted">{c.phone ?? "fără telefon"}</span>
                  </span>
                  <span className="shrink-0 text-right text-xs text-muted">
                    {s?.next ? (
                      <span className="rounded-full bg-brand-soft px-2.5 py-1 font-semibold text-brand">urmează {fmtDate(s.next)}</span>
                    ) : s?.last ? (
                      <>ultima dată<br />{fmtDate(s.last)}</>
                    ) : (
                      "fără vizite"
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {sel && (
        <div className="fixed inset-0 z-30 flex items-end bg-black/40" onClick={() => setSel(null)}>
          <div
            className="mx-auto max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 pb-8"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="font-heading text-2xl font-semibold">{sel === "new" ? "Client nou" : sel.name}</h2>

            {sel !== "new" && (
              <>
                <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl bg-canvas py-3">
                    <p className="font-heading text-2xl font-semibold">{st?.done ?? 0}</p>
                    <p className="text-xs text-muted">vizite efectuate</p>
                  </div>
                  <div className="rounded-xl bg-canvas py-3">
                    <p className="font-heading text-2xl font-semibold">{history.filter((a) => a.status === "no_show").length}</p>
                    <p className="text-xs text-muted">neprezentări</p>
                  </div>
                  <div className="rounded-xl bg-canvas py-3">
                    <p className="font-heading text-2xl font-semibold">{history.filter((a) => a.status === "cancelled").length}</p>
                    <p className="text-xs text-muted">anulări</p>
                  </div>
                </div>
                {sel.phone && (
                  <div className="mt-3 flex gap-2">
                    <a href={`tel:${sel.phone}`} className="rounded-full bg-brand px-5 py-2 text-sm font-semibold text-white">
                      Apel
                    </a>
                    <a href={waLink(sel.phone)} target="_blank" className="rounded-full bg-emerald-100 px-5 py-2 text-sm font-semibold text-emerald-800">
                      WhatsApp
                    </a>
                  </div>
                )}
              </>
            )}

            <div className="mt-4 space-y-3">
              <input className={field} placeholder="Nume" value={fName} onChange={(e) => setFName(e.target.value)} />
              <input className={field} type="tel" placeholder="Telefon" value={fPhone} onChange={(e) => setFPhone(e.target.value)} />
              <textarea
                className={field + " min-h-24"}
                placeholder="Notițe (ex: preferă tuns scurt, alergic la ...)"
                value={fNotes}
                onChange={(e) => setFNotes(e.target.value)}
              />
            </div>
            {formMsg && <p className={"mt-3 text-sm font-semibold " + (formMsg.ok ? "text-brand" : "text-danger")}>{formMsg.text}</p>}
            <div className="mt-4 flex gap-2">
              <button onClick={() => setSel(null)} className="flex-1 rounded-full bg-canvas py-3.5 font-semibold">
                Închide
              </button>
              <button onClick={save} disabled={saving} className="flex-[2] rounded-full bg-brand py-3.5 font-semibold text-white disabled:opacity-50">
                {saving ? "Se salvează..." : "Salvează"}
              </button>
            </div>

            {sel !== "new" && (
              <div className="mt-6 border-t border-line pt-4">
                <h3 className="font-heading text-lg font-semibold">Istoric</h3>
                {history.length === 0 ? (
                  <p className="mt-2 text-sm text-muted">Nicio programare încă.</p>
                ) : (
                  <ul className="mt-2 divide-y divide-line">
                    {history.map((a) => (
                      <li key={a.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                        <span>
                          <span className="block font-semibold">{a.services?.name ?? "Serviciu șters"}</span>
                          <span className="text-muted">
                            {fmtDate(a.starts_at)}, {fmtTime(a.starts_at)}
                            {a.staff?.name ? ` · ${a.staff.name}` : ""}
                          </span>
                        </span>
                        <span className={"shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold " + chip[a.status]}>{statusLabel[a.status]}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
