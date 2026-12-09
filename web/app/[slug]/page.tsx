"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Salon = { id: string; name: string; city: string; address: string | null; phone: string | null };
type Service = { id: string; name: string; duration_min: number; price_lei: number };
type Staff = { id: string; name: string };
type Link = { staff_id: string; service_id: string };
type Hours = { staff_id: string; weekday: number; start_time: string; end_time: string };
type Slot = { t: number; ids: string[] };

const input = "w-full rounded border border-gray-400 bg-white p-2 text-black";
const STEP_MIN = 30;

function toDateInput(d: Date) {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}
const hhmm = (t: number) =>
  new Date(t).toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit" });

export default function SalonPublicPage() {
  const params = useParams<{ slug: string }>();
  const slug = params.slug;

  const [loading, setLoading] = useState(true);
  const [salon, setSalon] = useState<Salon | null>(null);
  const [services, setServices] = useState<Service[]>([]);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [links, setLinks] = useState<Link[]>([]);
  const [hours, setHours] = useState<Hours[]>([]);

  const [serviceId, setServiceId] = useState("");
  const [staffChoice, setStaffChoice] = useState("any");
  const [date, setDate] = useState(toDateInput(new Date()));
  const [slots, setSlots] = useState<Slot[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [picked, setPicked] = useState<Slot | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [msg, setMsg] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);

  // Încarcă salonul și datele lui publice
  useEffect(() => {
    (async () => {
      const { data: s } = await supabase.from("salons").select("id,name,city,address,phone").eq("slug", slug).limit(1);
      if (!s || !s.length) {
        setLoading(false);
        return;
      }
      const sal = s[0] as Salon;
      setSalon(sal);
      const [a, b, c, d] = await Promise.all([
        supabase.from("services").select("id,name,duration_min,price_lei").eq("salon_id", sal.id).order("name"),
        supabase.from("staff").select("id,name").eq("salon_id", sal.id).order("name"),
        supabase.from("staff_services").select("staff_id,service_id").eq("salon_id", sal.id),
        supabase.from("working_hours").select("staff_id,weekday,start_time,end_time").eq("salon_id", sal.id),
      ]);
      setServices((a.data as Service[]) ?? []);
      setStaff((b.data as Staff[]) ?? []);
      setLinks((c.data as Link[]) ?? []);
      setHours((d.data as Hours[]) ?? []);
      setLoading(false);
    })();
  }, [slug]);

  // Doar serviciile pe care le face cineva
  const offered = useMemo(
    () => services.filter((s) => links.some((l) => l.service_id === s.id)),
    [services, links]
  );
  const eligibleStaff = useMemo(
    () => staff.filter((p) => links.some((l) => l.staff_id === p.id && l.service_id === serviceId)),
    [staff, links, serviceId]
  );

  // Calculează orele libere
  useEffect(() => {
    setPicked(null);
    const svc = services.find((s) => s.id === serviceId);
    if (!salon || !svc || !date) {
      setSlots([]);
      return;
    }
    let cancelled = false;
    (async () => {
      setLoadingSlots(true);
      const [y, m, d] = date.split("-").map(Number);
      const dayStart = new Date(y, m - 1, d, 0, 0);
      const dayEnd = new Date(y, m - 1, d + 1, 0, 0);
      const wd = dayStart.getDay() === 0 ? 7 : dayStart.getDay();
      const dur = svc.duration_min * 60000;
      const people = eligibleStaff.filter((p) => staffChoice === "any" || p.id === staffChoice);
      const map = new Map<number, string[]>();

      for (const p of people) {
        const hrs = hours.filter((h) => h.staff_id === p.id && h.weekday === wd);
        if (!hrs.length) continue;
        const { data } = await supabase.rpc("busy_slots", {
          p_staff: p.id,
          p_from: dayStart.toISOString(),
          p_to: dayEnd.toISOString(),
        });
        const busyRanges = ((data as { starts_at: string; ends_at: string }[]) ?? []).map(
          (b) => [new Date(b.starts_at).getTime(), new Date(b.ends_at).getTime()] as const
        );
        for (const h of hrs) {
          const [sh, sm] = h.start_time.split(":").map(Number);
          const [eh, em] = h.end_time.split(":").map(Number);
          const open = new Date(y, m - 1, d, sh, sm).getTime();
          const close = new Date(y, m - 1, d, eh, em).getTime();
          for (let t = open; t + dur <= close; t += STEP_MIN * 60000) {
            if (t <= Date.now()) continue;
            if (busyRanges.some(([bs, be]) => t < be && bs < t + dur)) continue;
            map.set(t, [...(map.get(t) ?? []), p.id]);
          }
        }
      }
      if (!cancelled) {
        setSlots([...map.entries()].sort((a, b) => a[0] - b[0]).map(([t, ids]) => ({ t, ids })));
        setLoadingSlots(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [salon, services, serviceId, staffChoice, date, hours, eligibleStaff]);

  async function book() {
    setMsg("");
    if (!salon || !picked) return setMsg("Alege o oră disponibilă.");
    if (name.trim().length < 2) return setMsg("Scrie numele tău.");
    if (phone.replace(/\D/g, "").length < 9) return setMsg("Scrie un număr de telefon valid.");
    setBusy(true);
    const staffId = picked.ids[0];
    const { error } = await supabase.rpc("book_appointment", {
      p_salon: salon.id,
      p_staff: staffId,
      p_service: serviceId,
      p_start: new Date(picked.t).toISOString(),
      p_name: name.trim(),
      p_phone: phone.trim(),
    });
    setBusy(false);
    if (error) {
      if (error.code === "23P01") {
        setMsg("Ora aceasta tocmai s-a ocupat. Alege alta.");
        setDate((d) => d + ""); // reîncarcă orele
        setPicked(null);
        return;
      }
      return setMsg(error.message);
    }
    const svc = services.find((s) => s.id === serviceId);
    const who = staff.find((p) => p.id === staffId)?.name;
    setDone(
      `Programarea ta este confirmată: ${svc?.name}, ${new Date(picked.t).toLocaleDateString("ro-RO", {
        weekday: "long",
        day: "numeric",
        month: "long",
      })}, ora ${hhmm(picked.t)}, cu ${who}.`
    );
  }

  if (loading) return <main className="mx-auto mt-16 max-w-md p-4">Se încarcă...</main>;
  if (!salon)
    return (
      <main className="mx-auto mt-16 max-w-md p-4">
        <h1 className="text-xl font-bold">Salonul nu a fost găsit</h1>
        <p className="mt-2 opacity-70">Verifică adresa și încearcă din nou.</p>
      </main>
    );

  if (done)
    return (
      <main className="mx-auto mt-16 max-w-md p-4">
        <h1 className="text-2xl font-bold">{salon.name}</h1>
        <p className="mt-4 font-semibold text-green-700">{done}</p>
        {salon.phone && <p className="mt-2 text-sm opacity-70">Dacă ai nevoie să modifici ceva, sună la {salon.phone}.</p>}
        <button onClick={() => window.location.reload()} className="mt-6 rounded border border-gray-500 px-4 py-2">
          Fă o altă programare
        </button>
      </main>
    );

  const max = new Date();
  max.setDate(max.getDate() + 60);

  return (
    <main className="mx-auto mt-10 max-w-md p-4 pb-20">
      <h1 className="text-2xl font-bold">{salon.name}</h1>
      <p className="text-sm opacity-70">
        {salon.city}
        {salon.address ? `, ${salon.address}` : ""}
        {salon.phone ? ` · ${salon.phone}` : ""}
      </p>

      {offered.length === 0 ? (
        <p className="mt-8 opacity-70">Salonul nu a configurat încă serviciile pentru rezervări online.</p>
      ) : (
        <div className="mt-6 space-y-4">
          <label className="block text-sm">
            Serviciu
            <select
              className={input + " mt-1"}
              value={serviceId}
              onChange={(e) => {
                setServiceId(e.target.value);
                setStaffChoice("any");
              }}
            >
              <option value="">Alege serviciul</option>
              {offered.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} · {s.duration_min} min · {Number(s.price_lei)} lei
                </option>
              ))}
            </select>
          </label>

          {serviceId && (
            <>
              <label className="block text-sm">
                Specialist
                <select className={input + " mt-1"} value={staffChoice} onChange={(e) => setStaffChoice(e.target.value)}>
                  <option value="any">Oricine este liber</option>
                  {eligibleStaff.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-sm">
                Ziua
                <input
                  type="date"
                  className={input + " mt-1"}
                  value={date}
                  min={toDateInput(new Date())}
                  max={toDateInput(max)}
                  onChange={(e) => setDate(e.target.value)}
                />
              </label>

              <div>
                <p className="mb-1 text-sm">Ora</p>
                {loadingSlots ? (
                  <p className="text-sm opacity-70">Se caută orele libere...</p>
                ) : slots.length === 0 ? (
                  <p className="text-sm opacity-70">Nu sunt ore libere în ziua aceasta. Încearcă altă zi.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {slots.map((s) => (
                      <button
                        key={s.t}
                        onClick={() => setPicked(s)}
                        className={
                          "rounded border px-3 py-2 text-sm " +
                          (picked?.t === s.t ? "border-black bg-black text-white" : "border-gray-400")
                        }
                      >
                        {hhmm(s.t)}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {picked && (
                <div className="space-y-3 border-t border-gray-300 pt-4">
                  <input className={input} placeholder="Numele tău" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
                  <input
                    className={input}
                    type="tel"
                    placeholder="Telefon (07xx xxx xxx)"
                    autoComplete="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                  <button onClick={book} disabled={busy} className="w-full rounded bg-black px-4 py-2 text-white disabled:opacity-50">
                    Confirmă programarea
                  </button>
                </div>
              )}
            </>
          )}
          {msg && <p className="font-semibold text-red-600">{msg}</p>}
        </div>
      )}
    </main>
  );
}