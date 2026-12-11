"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";

export type FStaff = { id: string; name: string };
export type FService = { id: string; name: string; duration_min: number; price_lei: number };
export type FLink = { staff_id: string; service_id: string };
export type EditTarget = {
  id: string;
  staff_id: string;
  service_id: string;
  starts_at: string;
  client_name: string;
  client_phone: string | null;
};
type Found = { id: string; name: string; phone: string | null };

const field =
  "w-full rounded-xl border border-line bg-white px-4 py-3 text-base text-ink placeholder:text-muted focus:border-brand";

const pad = (n: number) => String(n).padStart(2, "0");
export const dateKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const timeKey = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

export default function AppointmentForm(props: {
  salonId: string;
  staff: FStaff[];
  services: FService[];
  links: FLink[];
  edit: EditTarget | null;
  initial: { staffId?: string; date: string; time: string };
  onClose: () => void;
  onSaved: (date: string) => void;
}) {
  const { salonId, staff, services, links, edit, initial, onClose, onSaved } = props;
  const editStart = edit ? new Date(edit.starts_at) : null;

  const [staffId, setStaffId] = useState(edit?.staff_id ?? initial.staffId ?? staff[0]?.id ?? "");
  const [serviceId, setServiceId] = useState(edit?.service_id ?? "");
  const [date, setDate] = useState(editStart ? dateKey(editStart) : initial.date);
  const [time, setTime] = useState(editStart ? timeKey(editStart) : initial.time);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [clientId, setClientId] = useState<string | null>(null);
  const [matches, setMatches] = useState<Found[]>([]);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [repeat, setRepeat] = useState("none");
  const [count, setCount] = useState("8");
  const [result, setResult] = useState<{ created: number; skipped: string[] } | null>(null);

  const offered = useMemo(
    () => services.filter((s) => links.some((l) => l.staff_id === staffId && l.service_id === s.id)),
    [services, links, staffId]
  );

  // dacă specialistul ales nu face serviciul, îl resetăm
  useEffect(() => {
    if (serviceId && !offered.some((s) => s.id === serviceId)) setServiceId("");
  }, [offered, serviceId]);

  // căutare clienți existenți (doar la programare nouă)
  useEffect(() => {
    if (edit || clientId) return setMatches([]);
    const digits = phone.replace(/\D/g, "");
    const q = (digits.length >= 3 ? phone.trim() : name.trim()).replace(/[%,()*]/g, "");
    if (q.length < 2) return setMatches([]);
    const h = setTimeout(async () => {
      const { data } = await supabase
        .from("clients")
        .select("id,name,phone")
        .eq("salon_id", salonId)
        .or(`name.ilike.%${q}%,phone.ilike.%${q}%`)
        .limit(5);
      setMatches((data as Found[]) ?? []);
    }, 250);
    return () => clearTimeout(h);
  }, [name, phone, clientId, edit, salonId]);

  async function save() {
    setMsg("");
    const svc = services.find((s) => s.id === serviceId);
    if (!staffId) return setMsg("Alege specialistul.");
    if (!svc) return setMsg("Alege serviciul.");
    if (!date || !time) return setMsg("Alege data și ora.");
    const [y, m, d] = date.split("-").map(Number);
    const [hh, mm] = time.split(":").map(Number);
    const start = new Date(y, m - 1, d, hh, mm);
    const end = new Date(start.getTime() + svc.duration_min * 60000);

    setBusy(true);
    let error;
    if (edit) {
      ({ error } = await supabase
        .from("appointments")
        .update({ staff_id: staffId, service_id: serviceId, starts_at: start.toISOString(), ends_at: end.toISOString() })
        .eq("id", edit.id));
    } else {
      let cid = clientId;
      if (!cid) {
        const ph = phone.trim();
        if (ph) {
          const { data: ex } = await supabase.from("clients").select("id").eq("salon_id", salonId).eq("phone", ph).limit(1);
          if (ex && ex.length) cid = ex[0].id;
        }
        if (!cid) {
          const ins = await supabase
            .from("clients")
            .insert({ salon_id: salonId, name: name.trim() || "Fără client", phone: ph || null })
            .select("id")
            .single();
          if (ins.error) {
            setBusy(false);
            return setMsg(
              ins.error.message.includes("null value")
                ? "Pentru programări fără telefon trebuie rulat un script în baza de date (sql/002-client-fara-telefon.sql). Scrie un telefon sau cere ajutor."
                : ins.error.message
            );
          }
          cid = ins.data.id as string;
        }
      }
      const stepDays = repeat === "none" ? 0 : Number(repeat);
      const total = stepDays ? Math.max(2, Math.min(26, Number(count) || 2)) : 1;
      const seriesId = stepDays ? crypto.randomUUID() : null;
      const skipped: string[] = [];
      let created = 0;
      for (let i = 0; i < total; i++) {
        const st = new Date(y, m - 1, d + i * stepDays, hh, mm);
        const en = new Date(st.getTime() + svc.duration_min * 60000);
        const r = await supabase.from("appointments").insert({
          salon_id: salonId,
          staff_id: staffId,
          service_id: serviceId,
          client_id: cid,
          starts_at: st.toISOString(),
          ends_at: en.toISOString(),
          source: "manual",
          ...(seriesId ? { series_id: seriesId } : {}),
        });
        if (r.error) {
          if (r.error.code === "23P01") {
            skipped.push(st.toLocaleDateString("ro-RO", { day: "numeric", month: "short" }));
            continue;
          }
          setBusy(false);
          const text = r.error.message.includes("series_id")
            ? "Pentru programări recurente trebuie rulat un script în baza de date (sql/003-serii.sql)."
            : r.error.message;
          if (created > 0) return setResult({ created, skipped: [...skipped, "restul, din cauza unei erori: " + text] });
          return setMsg(text);
        }
        created++;
      }
      setBusy(false);
      if (!stepDays) {
        if (created === 0) return setMsg("La ora aceasta specialistul are deja o programare. Alege altă oră.");
        return onSaved(date);
      }
      if (created === 0) return setMsg("Nu s-a creat nicio programare: toate orele sunt ocupate.");
      return setResult({ created, skipped });
    }
    setBusy(false);
    if (error) {
      return setMsg(
        error.code === "23P01"
          ? "La ora aceasta specialistul are deja o programare. Alege altă oră."
          : error.message
      );
    }
    onSaved(date);
  }

  if (result)
    return (
      <div className="fixed inset-0 z-40 flex items-end bg-black/40">
        <div className="mx-auto w-full max-w-md rounded-t-3xl bg-white p-5 pb-8">
          <h2 className="font-heading text-2xl font-semibold">
            {result.created} {result.created === 1 ? "programare creată" : "programări create"}
          </h2>
          {result.skipped.length > 0 && (
            <p className="mt-2 text-sm text-muted">
              Nu s-au putut crea pentru: {result.skipped.join(", ")}. La acele date specialistul avea deja o programare.
            </p>
          )}
          <button onClick={() => onSaved(date)} className="mt-5 w-full rounded-full bg-brand py-3.5 font-semibold text-white">
            Gata
          </button>
        </div>
      </div>
    );

  const weekdayName = (() => {
    const [yy, mo, dd] = date.split("-").map(Number);
    return new Date(yy, mo - 1, dd).toLocaleDateString("ro-RO", { weekday: "long" });
  })();

  return (
    <div className="fixed inset-0 z-40 flex items-end bg-black/40" onClick={onClose}>
      <div
        className="mx-auto max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 pb-8"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="font-heading text-2xl font-semibold">{edit ? "Mută sau modifică programarea" : "Programare nouă"}</h2>
        {edit && (
          <p className="mt-1 text-sm text-muted">
            {edit.client_name}
            {edit.client_phone ? ` · ${edit.client_phone}` : ""}
          </p>
        )}

        <div className="mt-4 space-y-3">
          <label className="block text-sm text-muted">
            Specialist
            <select className={field + " mt-1"} value={staffId} onChange={(e) => setStaffId(e.target.value)}>
              {staff.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-sm text-muted">
            Serviciu
            <select className={field + " mt-1"} value={serviceId} onChange={(e) => setServiceId(e.target.value)}>
              <option value="">Alege serviciul</option>
              {offered.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} · {s.duration_min} min · {Number(s.price_lei)} lei
                </option>
              ))}
            </select>
            {offered.length === 0 && <span className="mt-1 block text-xs">Acest specialist nu are servicii bifate în Setări.</span>}
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm text-muted">
              Data
              <input type="date" className={field + " mt-1"} value={date} onChange={(e) => setDate(e.target.value)} />
            </label>
            <label className="block text-sm text-muted">
              Ora
              <input type="time" step={300} className={field + " mt-1"} value={time} onChange={(e) => setTime(e.target.value)} />
            </label>
          </div>

          {!edit && (
            <div className="space-y-3 border-t border-line pt-4">
              <p className="text-sm font-semibold">Client</p>
              <input
                className={field}
                placeholder="Nume (opțional)"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setClientId(null);
                }}
              />
              <input
                className={field}
                type="tel"
                placeholder="Telefon (opțional)"
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  setClientId(null);
                }}
              />
              {matches.length > 0 && (
                <div className="overflow-hidden rounded-xl border border-line">
                  <p className="bg-canvas px-3 py-1.5 text-xs text-muted">Clienți existenți, atinge ca să alegi</p>
                  {matches.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => {
                        setClientId(c.id);
                        setName(c.name);
                        setPhone(c.phone ?? "");
                        setMatches([]);
                      }}
                      className="flex w-full justify-between gap-3 border-t border-line px-3 py-2.5 text-left text-sm"
                    >
                      <span className="font-semibold">{c.name}</span>
                      <span className="text-muted">{c.phone}</span>
                    </button>
                  ))}
                </div>
              )}
              {clientId && <p className="text-xs font-semibold text-brand">Client existent selectat.</p>}
            </div>
          )}

          {!edit && (
            <div className="space-y-3 border-t border-line pt-4">
              <label className="block text-sm text-muted">
                Repetare
                <select className={field + " mt-1"} value={repeat} onChange={(e) => setRepeat(e.target.value)}>
                  <option value="none">Nu se repetă</option>
                  <option value="7">În fiecare săptămână</option>
                  <option value="14">La două săptămâni</option>
                  <option value="28">La patru săptămâni</option>
                </select>
              </label>
              {repeat !== "none" && (
                <>
                  <label className="block text-sm text-muted">
                    Număr de programări (maxim 26)
                    <input
                      type="number"
                      inputMode="numeric"
                      min={2}
                      max={26}
                      className={field + " mt-1"}
                      value={count}
                      onChange={(e) => setCount(e.target.value)}
                    />
                  </label>
                  <p className="text-xs text-muted">
                    {repeat === "7" ? "În fiecare" : repeat === "14" ? "La două săptămâni, în" : "La patru săptămâni, în"} {weekdayName} la{" "}
                    {time}, de {Math.max(2, Math.min(26, Number(count) || 2))} ori. Datele ocupate se sar.
                  </p>
                </>
              )}
            </div>
          )}
        </div>

        {msg && <p className="mt-4 text-sm font-semibold text-danger">{msg}</p>}

        <div className="mt-5 flex gap-2">
          <button onClick={onClose} className="flex-1 rounded-full bg-canvas py-3.5 font-semibold">
            Renunță
          </button>
          <button
            onClick={save}
            disabled={busy}
            className="flex-[2] rounded-full bg-brand py-3.5 font-semibold text-white disabled:opacity-50"
          >
            {busy ? "Se salvează..." : edit ? "Salvează modificarea" : "Adaugă programarea"}
          </button>
        </div>
      </div>
    </div>
  );
}
