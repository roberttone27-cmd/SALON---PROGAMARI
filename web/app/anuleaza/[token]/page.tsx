"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Booking = {
  salon_name: string;
  salon_slug: string;
  salon_phone: string | null;
  salon_address: string | null;
  salon_city: string;
  service_name: string;
  staff_name: string;
  price_lei: number;
  starts_at: string;
  ends_at: string;
  status: "confirmed" | "cancelled" | "completed" | "no_show";
};

const card = "rounded-2xl bg-white p-5 shadow-[0_1px_2px_rgba(20,35,42,0.06)]";

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-canvas">
      <div className="mx-auto max-w-md px-4 pb-20 pt-8">{children}</div>
    </main>
  );
}

export default function AnuleazaPage() {
  const { token } = useParams<{ token: string }>();
  const [loading, setLoading] = useState(true);
  const [b, setB] = useState<Booking | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    (async () => {
      if (!/^[0-9a-f-]{36}$/i.test(token)) {
        setLoading(false);
        return;
      }
      const { data } = await supabase.rpc("get_booking", { p_token: token });
      const row = (data as Booking[] | null)?.[0];
      setB(row ?? null);
      setLoading(false);
    })();
  }, [token]);

  async function cancel() {
    setMsg("");
    setBusy(true);
    const { data, error } = await supabase.rpc("cancel_booking", { p_token: token });
    setBusy(false);
    if (error) return setMsg(error.message);
    setResult(data as string);
    if (data === "cancelled") {
      fetch("/api/notify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, event: "cancel" }),
      }).catch(() => {});
    }
    if (data === "cancelled" && b) setB({ ...b, status: "cancelled" });
  }

  if (loading)
    return (
      <Shell>
        <p className="pt-10 text-muted">Se încarcă...</p>
      </Shell>
    );

  if (!b)
    return (
      <Shell>
        <div className={card}>
          <h1 className="font-heading text-2xl font-semibold">Programarea nu a fost găsită</h1>
          <p className="mt-2 text-muted">Verifică linkul primit la rezervare sau sună la salon.</p>
        </div>
      </Shell>
    );

  const start = new Date(b.starts_at);
  const past = start.getTime() <= Date.now();
  const when = start.toLocaleDateString("ro-RO", { weekday: "long", day: "numeric", month: "long" });
  const time = start.toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit" });
  const phone = b.salon_phone?.replace(/\s/g, "");

  return (
    <Shell>
      {b.status === "cancelled" ? (
        <div className="text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-brand-soft text-2xl text-brand">✓</div>
          <h1 className="mt-4 font-heading text-3xl font-semibold">
            {result === "cancelled" ? "Programarea a fost anulată" : "Programarea este anulată"}
          </h1>
          <p className="mt-1 text-muted">Ora s-a eliberat. Poți face oricând o programare nouă.</p>
        </div>
      ) : (
        <h1 className="font-heading text-3xl font-semibold">Programarea ta</h1>
      )}

      <div className={card + " mt-5"}>
        <p className="font-semibold">{b.salon_name}</p>
        <p className="mt-3 font-heading text-5xl font-semibold leading-none">{time}</p>
        <p className="mt-2 text-lg capitalize">{when}</p>
        <dl className="mt-4 divide-y divide-line border-t border-line text-sm">
          <div className="flex justify-between gap-4 py-3">
            <dt className="text-muted">Serviciu</dt>
            <dd className="text-right font-semibold">{b.service_name}</dd>
          </div>
          <div className="flex justify-between gap-4 py-3">
            <dt className="text-muted">Specialist</dt>
            <dd className="text-right font-semibold">{b.staff_name}</dd>
          </div>
          <div className="flex justify-between gap-4 py-3">
            <dt className="text-muted">Adresa</dt>
            <dd className="text-right font-semibold">
              {b.salon_address ? `${b.salon_address}, ` : ""}
              {b.salon_city}
            </dd>
          </div>
        </dl>
      </div>

      {b.status === "confirmed" && !past && (
        <div className="mt-5">
          <button
            onClick={cancel}
            disabled={busy}
            className="w-full rounded-full border border-danger py-3.5 font-semibold text-danger disabled:opacity-50"
          >
            {busy ? "Se anulează..." : "Anulează programarea"}
          </button>
          <p className="mt-2 text-center text-xs text-muted">Anularea nu poate fi desfăcută. Vei putea face o programare nouă oricând.</p>
        </div>
      )}
      {b.status === "confirmed" && past && <p className="mt-5 text-sm text-muted">Programarea a trecut deja, nu mai poate fi anulată.</p>}
      {b.status === "completed" && <p className="mt-5 text-sm text-muted">Programarea a fost deja efectuată.</p>}
      {result && result !== "cancelled" && <p className="mt-3 text-sm font-semibold text-danger">Programarea nu a putut fi anulată ({result}).</p>}
      {msg && <p className="mt-3 text-sm font-semibold text-danger">{msg}</p>}

      <div className="mt-6 space-y-2">
        {b.status === "cancelled" && (
          <a href={`/${b.salon_slug}`} className="block rounded-full bg-brand py-3.5 text-center font-semibold text-white">
            Fă o programare nouă
          </a>
        )}
        {phone && (
          <a href={`tel:${phone}`} className="block rounded-full bg-brand-soft py-3.5 text-center font-semibold text-brand">
            Sună la salon: {b.salon_phone}
          </a>
        )}
      </div>
    </Shell>
  );
}
