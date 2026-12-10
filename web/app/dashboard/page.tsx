"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Salon = {
  id: string;
  name: string;
  slug: string;
  city: string;
  address: string | null;
  phone: string | null;
};
type Service = { id: string; name: string; duration_min: number; price_lei: number };
type Staff = { id: string; name: string };
type Link = { staff_id: string; service_id: string };

const fields = [
  { key: "name", label: "Numele salonului", ph: "Salon Ana" },
  { key: "slug", label: "Adresa publică (opțional)", ph: "se completează din nume" },
  { key: "city", label: "Oraș", ph: "Craiova" },
  { key: "address", label: "Adresă", ph: "Strada și numărul" },
  { key: "phone", label: "Telefon", ph: "07xx xxx xxx" },
] as const;

function slugify(t: string) {
  return t
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
}

const input = "w-full rounded border border-gray-400 bg-white p-2 text-black";
const card = "mt-6 rounded border border-gray-300 p-4";

export default function Dashboard() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);
  const [salon, setSalon] = useState<Salon | null>(null);
  const [services, setServices] = useState<Service[]>([]);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [links, setLinks] = useState<Link[]>([]);
  const [msg, setMsg] = useState("");
  const [form, setForm] = useState({ name: "", slug: "", city: "Craiova", address: "", phone: "" });
  const [svc, setSvc] = useState({ name: "", dur: "", price: "" });
  const [stfName, setStfName] = useState("");
  const [calUrls, setCalUrls] = useState<Record<string, string>>({});
  const [copied, setCopied] = useState("");

  async function showCalendar(staffId: string) {
    if (!salon) return;
    setMsg("");
    const { data: existing } = await supabase
      .from("staff_calendar")
      .select("token")
      .eq("staff_id", staffId)
      .maybeSingle();
    let token = existing?.token as string | undefined;
    if (!token) {
      const { data, error } = await supabase
        .from("staff_calendar")
        .insert({ staff_id: staffId, salon_id: salon.id })
        .select("token")
        .single();
      if (error || !data) return setMsg(error?.message ?? "Nu s-a putut crea linkul.");
      token = data.token as string;
    }
    setCalUrls((c) => ({ ...c, [staffId]: `${window.location.origin}/calendar/${token}` }));
  }

  async function copyUrl(staffId: string) {
    try {
      await navigator.clipboard.writeText(calUrls[staffId]);
      setCopied(staffId);
      setTimeout(() => setCopied(""), 2000);
    } catch {
      setMsg("Nu am putut copia automat. Selectează linkul și copiază-l manual.");
    }
  }

  const loadData = useCallback(async (salonId: string) => {
    const [s, t, l] = await Promise.all([
      supabase.from("services").select("id,name,duration_min,price_lei").eq("salon_id", salonId).order("name"),
      supabase.from("staff").select("id,name").eq("salon_id", salonId).order("name"),
      supabase.from("staff_services").select("staff_id,service_id").eq("salon_id", salonId),
    ]);
    setServices((s.data as Service[]) ?? []);
    setStaff((t.data as Staff[]) ?? []);
    setLinks((l.data as Link[]) ?? []);
  }, []);

  useEffect(() => {
    (async () => {
      const { data } = await supabase.auth.getUser();
      if (!data.user) {
        router.replace("/login");
        return;
      }
      setUserId(data.user.id);
      const { data: rows } = await supabase
        .from("salons")
        .select("*")
        .eq("owner_id", data.user.id)
        .limit(1);
      if (rows && rows.length) {
        setSalon(rows[0] as Salon);
        await loadData(rows[0].id);
      }
      setLoading(false);
    })();
  }, [router, loadData]);

  async function createSalon() {
    setMsg("");
    const slug = form.slug.trim() || slugify(form.name);
    if (form.name.trim().length < 2) return setMsg("Scrie numele salonului.");
    if (!/^[a-z0-9-]{3,40}$/.test(slug)) {
      return setMsg("Adresa publică: 3-40 de caractere, litere mici, cifre și liniuțe.");
    }
    const { data, error } = await supabase
      .from("salons")
      .insert({
        owner_id: userId,
        name: form.name.trim(),
        slug,
        city: form.city.trim() || "Craiova",
        address: form.address.trim() || null,
        phone: form.phone.trim() || null,
      })
      .select()
      .single();
    if (error) {
      return setMsg(error.code === "23505" ? "Adresa aceasta e deja folosită. Alege alta." : error.message);
    }
    setSalon(data as Salon);
  }

  async function addService() {
    if (!salon) return;
    setMsg("");
    const dur = parseInt(svc.dur, 10);
    const price = parseFloat(svc.price.replace(",", "."));
    if (svc.name.trim().length < 2) return setMsg("Scrie numele serviciului.");
    if (!dur || dur < 5 || dur > 480) return setMsg("Durata trebuie să fie între 5 și 480 de minute.");
    if (isNaN(price) || price < 0) return setMsg("Scrie prețul în lei (poate fi 0).");
    const { error } = await supabase
      .from("services")
      .insert({ salon_id: salon.id, name: svc.name.trim(), duration_min: dur, price_lei: price });
    if (error) return setMsg(error.message);
    setSvc({ name: "", dur: "", price: "" });
    await loadData(salon.id);
  }

  async function deleteService(id: string) {
    if (!salon || !confirm("Ștergi serviciul? Programările existente cu el vor fi păstrate doar dacă nu are programări.")) return;
    setMsg("");
    const { error } = await supabase.from("services").delete().eq("id", id);
    if (error) {
      return setMsg("Serviciul are programări și nu poate fi șters. Poți doar să-l dezactivezi (urmează în versiunea următoare).");
    }
    await loadData(salon.id);
  }

  async function addStaff() {
    if (!salon) return;
    setMsg("");
    if (stfName.trim().length < 2) return setMsg("Scrie numele specialistului.");
    const { data, error } = await supabase
      .from("staff")
      .insert({ salon_id: salon.id, name: stfName.trim() })
      .select("id")
      .single();
    if (error || !data) return setMsg(error?.message ?? "Eroare la adăugare.");
    // Program implicit: luni-vineri, 09:00-18:00 (îl putem modifica ulterior)
    const hours = [1, 2, 3, 4, 5].map((d) => ({
      salon_id: salon.id,
      staff_id: data.id,
      weekday: d,
      start_time: "09:00",
      end_time: "18:00",
    }));
    await supabase.from("working_hours").insert(hours);
    setStfName("");
    await loadData(salon.id);
  }

  async function deleteStaff(id: string) {
    if (!salon || !confirm("Ștergi specialistul?")) return;
    setMsg("");
    const { error } = await supabase.from("staff").delete().eq("id", id);
    if (error) {
      return setMsg("Specialistul are programări și nu poate fi șters.");
    }
    await loadData(salon.id);
  }

  async function toggleLink(staffId: string, serviceId: string) {
    if (!salon) return;
    const has = links.some((l) => l.staff_id === staffId && l.service_id === serviceId);
    const { error } = has
      ? await supabase.from("staff_services").delete().eq("staff_id", staffId).eq("service_id", serviceId)
      : await supabase
          .from("staff_services")
          .insert({ staff_id: staffId, service_id: serviceId, salon_id: salon.id });
    if (error) return setMsg(error.message);
    await loadData(salon.id);
  }

  async function logout() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  if (loading) return <main className="mx-auto mt-16 max-w-md p-4">Se încarcă...</main>;

  return (
    <main className="mx-auto mt-10 max-w-xl p-4 pb-20">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">{salon ? salon.name : "Creează-ți salonul"}</h1>
        <button onClick={logout} className="text-sm underline">
          Ieși din cont
        </button>
      </div>

      {msg && <p className="mt-4 font-semibold text-red-600">{msg}</p>}

      {!salon ? (
        <div className="mt-6 space-y-3">
          {fields.map((f) => (
            <label key={f.key} className="block text-sm">
              {f.label}
              <input
                className={input + " mt-1"}
                placeholder={f.ph}
                value={form[f.key]}
                onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
              />
            </label>
          ))}
          <button onClick={createSalon} className="rounded bg-black px-4 py-2 text-white">
            Creează salonul
          </button>
        </div>
      ) : (
        <>
          <p className="mt-2 text-sm opacity-70">
            Adresa publică: <span className="font-mono">/{salon.slug}</span> · {salon.city}
            {salon.address ? `, ${salon.address}` : ""}
          </p>

          <section className={card}>
            <h2 className="mb-3 text-lg font-semibold">Servicii</h2>
            {services.length === 0 && (
              <p className="text-sm opacity-70">Nu ai niciun serviciu încă. Adaugă primul mai jos.</p>
            )}
            <ul className="divide-y divide-gray-200">
              {services.map((s) => (
                <li key={s.id} className="flex items-center justify-between py-2">
                  <span>
                    {s.name}
                    <span className="ml-2 text-sm opacity-70">
                      {s.duration_min} min · {Number(s.price_lei)} lei
                    </span>
                  </span>
                  <button onClick={() => deleteService(s.id)} className="text-sm text-red-600 underline">
                    Șterge
                  </button>
                </li>
              ))}
            </ul>
            <div className="mt-4 grid grid-cols-3 gap-2">
              <input
                className={input + " col-span-3"}
                placeholder="Nume serviciu (ex: Tuns damă)"
                value={svc.name}
                onChange={(e) => setSvc({ ...svc, name: e.target.value })}
              />
              <input
                className={input}
                placeholder="Minute"
                inputMode="numeric"
                value={svc.dur}
                onChange={(e) => setSvc({ ...svc, dur: e.target.value })}
              />
              <input
                className={input}
                placeholder="Preț (lei)"
                inputMode="decimal"
                value={svc.price}
                onChange={(e) => setSvc({ ...svc, price: e.target.value })}
              />
              <button onClick={addService} className="rounded bg-black px-3 py-2 text-white">
                Adaugă
              </button>
            </div>
          </section>

          <section className={card}>
            <h2 className="mb-1 text-lg font-semibold">Specialiști</h2>
            <p className="mb-3 text-sm opacity-70">
              Bifează ce servicii face fiecare. Programul implicit este luni-vineri, 09:00-18:00.
            </p>
            {staff.length === 0 && (
              <p className="text-sm opacity-70">Nu ai niciun specialist încă. Adaugă-te pe tine sau pe colegi.</p>
            )}
            <ul className="space-y-4">
              {staff.map((p) => (
                <li key={p.id}>
                  <div className="flex items-center justify-between">
                    <strong>{p.name}</strong>
                    <button onClick={() => deleteStaff(p.id)} className="text-sm text-red-600 underline">
                      Șterge
                    </button>
                  </div>
                  <div className="mt-1">
                    {calUrls[p.id] ? (
                      <div className="rounded border border-gray-300 p-2 text-sm">
                        <p className="mb-1 font-semibold">Calendar pentru {p.name}</p>
                        <input
                          readOnly
                          value={calUrls[p.id]}
                          onFocus={(e) => e.target.select()}
                          className={input + " text-xs"}
                        />
                        <div className="mt-2 flex flex-wrap items-center gap-3">
                          <button onClick={() => copyUrl(p.id)} className="underline">
                            {copied === p.id ? "Copiat" : "Copiază linkul"}
                          </button>
                          <a href={calUrls[p.id].replace(/^https?:/, "webcal:")} className="underline">
                            Adaugă în calendarul iPhone
                          </a>
                        </div>
                        <p className="mt-2 text-xs opacity-70">
                          Linkul e personal: oricine îl are vede programările acestui specialist, cu numele și
                          telefoanele clienților. Nu îl publica. Android: în Google Calendar (pe calculator)
                          alege „Alte calendare” → „Din URL” și lipește linkul. Telefoanele actualizează
                          calendarul abonat din când în când, deci o programare nouă poate apărea cu
                          întârziere, uneori de câteva ore la Google Calendar.
                        </p>
                      </div>
                    ) : (
                      <button onClick={() => showCalendar(p.id)} className="text-sm underline">
                        Link calendar telefon
                      </button>
                    )}
                  </div>
                  {services.length === 0 ? (
                    <p className="text-sm opacity-70">Adaugă mai întâi servicii.</p>
                  ) : (
                    <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
                      {services.map((s) => (
                        <label key={s.id} className="flex items-center gap-1 text-sm">
                          <input
                            type="checkbox"
                            checked={links.some((l) => l.staff_id === p.id && l.service_id === s.id)}
                            onChange={() => toggleLink(p.id, s.id)}
                          />
                          {s.name}
                        </label>
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ul>
            <div className="mt-4 flex gap-2">
              <input
                className={input}
                placeholder="Nume specialist"
                value={stfName}
                onChange={(e) => setStfName(e.target.value)}
              />
              <button onClick={addStaff} className="rounded bg-black px-4 py-2 text-white">
                Adaugă
              </button>
            </div>
          </section>

          <div className="mt-6 flex flex-col gap-2 text-sm">
            <a href="/dashboard/programari" className="underline">
              Vezi programările
            </a>
            <a href={`/${salon.slug}`} target="_blank" className="underline">
              Deschide pagina de rezervare a clienților
            </a>
          </div>
        </>
      )}
    </main>
  );
}