"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Salon = { id: string; name: string; city: string; address: string | null; phone: string | null };
type Service = { id: string; name: string; duration_min: number; price_lei: number };
type Staff = { id: string; name: string };
type Link = { staff_id: string; service_id: string };
type Hours = { staff_id: string; weekday: number; start_time: string; end_time: string };
type Slot = { t: number; ids: string[] };
type Mine = { token: string; service_name: string; staff_name: string; starts_at: string; ends_at: string; status: string };
type Done = { service: string; who: string; t: number; price: number; token: string | null };

const STEP_MIN = 30;
const DAYS_AHEAD = 21;

const field =
  "w-full rounded-xl border border-line bg-white px-4 py-3.5 text-base text-ink placeholder:text-muted focus:border-brand";
const card = "rounded-2xl bg-white p-5 shadow-[0_1px_2px_rgba(20,35,42,0.06)]";

function toDateInput(d: Date) {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}
const hhmm = (t: number) =>
  new Date(t).toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit" });
const initials = (n: string) =>
  n
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-canvas">
      <div className="mx-auto max-w-md px-4 pb-20 pt-6">{children}</div>
    </main>
  );
}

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
  const [done, setDone] = useState<Done | null>(null);
  const [busy, setBusy] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [mine, setMine] = useState<Mine[]>([]);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const formRef = useRef<HTMLDivElement>(null);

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

  // Programările făcute de pe acest telefon (le păstrăm în browser, ca să poată fi anulate fără link)
  useEffect(() => {
    if (!salon) return;
    (async () => {
      let tokens: string[] = [];
      try {
        tokens = JSON.parse(localStorage.getItem(`bk:${slug}`) ?? "[]");
      } catch {}
      const out: Mine[] = [];
      for (const t of tokens) {
        const { data } = await supabase.rpc("get_booking", { p_token: t });
        const r = (data as Mine[] | null)?.[0];
        if (r && r.status === "confirmed" && new Date(r.starts_at).getTime() > Date.now()) out.push({ ...r, token: t });
      }
      out.sort((a, b) => a.starts_at.localeCompare(b.starts_at));
      setMine(out);
      try {
        localStorage.setItem(`bk:${slug}`, JSON.stringify(out.map((x) => x.token)));
      } catch {}
    })();
  }, [salon, slug]);

  async function cancelMine(token: string) {
    const { data, error } = await supabase.rpc("cancel_booking", { p_token: token });
    setConfirming(null);
    if (error || data !== "cancelled") {
      setNote(error ? error.message : "Programarea nu a putut fi anulată. Sună la salon.");
      return;
    }
    fetch("/api/notify", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token, event: "cancel" }),
    }).catch(() => {});
    setMine((m) => m.filter((x) => x.token !== token));
    setNote("Programarea a fost anulată. Ora s-a eliberat.");
    try {
      const left = (JSON.parse(localStorage.getItem(`bk:${slug}`) ?? "[]") as string[]).filter((x) => x !== token);
      localStorage.setItem(`bk:${slug}`, JSON.stringify(left));
    } catch {}
  }

  // Doar serviciile pe care le face cineva
  const offered = useMemo(
    () => services.filter((s) => links.some((l) => l.service_id === s.id)),
    [services, links]
  );
  const eligibleStaff = useMemo(
    () => staff.filter((p) => links.some((l) => l.staff_id === p.id && l.service_id === serviceId)),
    [staff, links, serviceId]
  );

  // Zilele din bandă
  const days = useMemo(() => {
    const out: { key: string; wd: string; num: number }[] = [];
    const base = new Date();
    for (let i = 0; i < DAYS_AHEAD; i++) {
      const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i);
      out.push({
        key: toDateInput(d),
        wd: d.toLocaleDateString("ro-RO", { weekday: "short" }).replace(".", "").slice(0, 3),
        num: d.getDate(),
      });
    }
    return out;
  }, []);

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

  function pick(s: Slot) {
    setPicked(s);
    setMsg("");
    setTimeout(() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }), 60);
  }

  async function book() {
    setMsg("");
    if (!salon || !picked) return setMsg("Alege o oră disponibilă.");
    if (name.trim().length < 2) return setMsg("Scrie numele tău.");
    if (phone.replace(/\D/g, "").length < 9) return setMsg("Scrie un număr de telefon valid.");
    setBusy(true);
    const staffId = picked.ids[0];
    const { data: token, error } = await supabase.rpc("book_appointment", {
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
    if (typeof token === "string") {
      fetch("/api/notify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, event: "new" }),
      }).catch(() => {});
      try {
        const old = JSON.parse(localStorage.getItem(`bk:${slug}`) ?? "[]") as string[];
        localStorage.setItem(`bk:${slug}`, JSON.stringify([...old, token]));
      } catch {}
    }
    const svc = services.find((s) => s.id === serviceId);
    setDone({
      service: svc?.name ?? "",
      who: staff.find((p) => p.id === staffId)?.name ?? "",
      t: picked.t,
      price: Number(svc?.price_lei ?? 0),
      token: typeof token === "string" ? token : null,
    });
    window.scrollTo({ top: 0 });
  }

  if (loading)
    return (
      <Shell>
        <p className="pt-10 text-muted">Se încarcă...</p>
      </Shell>
    );

  if (!salon)
    return (
      <Shell>
        <div className={card + " mt-10"}>
          <h1 className="font-heading text-2xl font-semibold">Salonul nu a fost găsit</h1>
          <p className="mt-2 text-muted">Verifică adresa din link și încearcă din nou.</p>
        </div>
      </Shell>
    );

  if (done)
    return (
      <Shell>
        <div className="pt-6 text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-brand text-3xl text-white">✓</div>
          <h1 className="mt-4 font-heading text-3xl font-semibold">Programarea ta e confirmată</h1>
          <p className="mt-1 text-muted">Te așteptăm la {salon.name}.</p>
        </div>

        <div className={card + " mt-6"}>
          <p className="font-heading text-5xl font-semibold leading-none">{hhmm(done.t)}</p>
          <p className="mt-2 text-lg capitalize">
            {new Date(done.t).toLocaleDateString("ro-RO", { weekday: "long", day: "numeric", month: "long" })}
          </p>
          <dl className="mt-5 divide-y divide-line border-t border-line text-sm">
            <div className="flex justify-between gap-4 py-3">
              <dt className="text-muted">Serviciu</dt>
              <dd className="text-right font-semibold">{done.service}</dd>
            </div>
            <div className="flex justify-between gap-4 py-3">
              <dt className="text-muted">Specialist</dt>
              <dd className="text-right font-semibold">{done.who}</dd>
            </div>
            <div className="flex justify-between gap-4 py-3">
              <dt className="text-muted">De plată la salon</dt>
              <dd className="text-right font-semibold">{done.price} lei</dd>
            </div>
            <div className="flex justify-between gap-4 py-3">
              <dt className="text-muted">Adresa</dt>
              <dd className="text-right font-semibold">
                {salon.address ? `${salon.address}, ` : ""}
                {salon.city}
              </dd>
            </div>
          </dl>
        </div>

        {done.token && (
          <div className={card + " mt-4"}>
            <p className="font-semibold">Nu mai poți ajunge?</p>
            <p className="mt-1 text-sm text-muted">
              Deschide din nou această pagină de pe acest telefon și vei vedea programarea ta, cu butonul <b>Anulează</b>.
            </p>
            <button
              onClick={async () => {
                await navigator.clipboard.writeText(`${window.location.origin}/anuleaza/${done.token}`);
                setLinkCopied(true);
                setTimeout(() => setLinkCopied(false), 2000);
              }}
              className="mt-3 text-sm text-muted underline"
            >
              {linkCopied ? "Link copiat" : "Vrei să anulezi de pe alt telefon? Copiază linkul de rezervă"}
            </button>
          </div>
        )}

        {salon.phone && (
          <a
            href={`tel:${salon.phone.replace(/\s/g, "")}`}
            className="mt-4 block rounded-full bg-brand-soft py-3.5 text-center font-semibold text-brand"
          >
            Sună la salon: {salon.phone}
          </a>
        )}
        <button
          onClick={() => window.location.reload()}
          className="mt-3 w-full rounded-full border border-line bg-white py-3.5 font-semibold"
        >
          Fă o altă programare
        </button>
      </Shell>
    );

  const groups = [
    { label: "Dimineața", items: slots.filter((s) => new Date(s.t).getHours() < 12) },
    { label: "După-amiaza", items: slots.filter((s) => new Date(s.t).getHours() >= 12 && new Date(s.t).getHours() < 17) },
    { label: "Seara", items: slots.filter((s) => new Date(s.t).getHours() >= 17) },
  ].filter((g) => g.items.length);

  const [py, pm, pd] = date.split("-").map(Number);
  const dateLabel = new Date(py, pm - 1, pd).toLocaleDateString("ro-RO", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  return (
    <Shell>
      <header className={card}>
        <h1 className="font-heading text-3xl font-semibold leading-tight">{salon.name}</h1>
        <p className="mt-1 text-muted">
          {salon.address ? `${salon.address}, ` : ""}
          {salon.city}
        </p>
        {salon.phone && (
          <a
            href={`tel:${salon.phone.replace(/\s/g, "")}`}
            className="mt-4 inline-block rounded-full bg-brand-soft px-5 py-2.5 text-sm font-semibold text-brand"
          >
            Sună la {salon.phone}
          </a>
        )}
      </header>

      {note && <p className="mt-4 rounded-xl bg-brand-soft px-4 py-3 text-sm font-semibold text-brand">{note}</p>}

      {mine.length > 0 && (
        <section className={card + " mt-4"}>
          <h2 className="font-heading text-xl font-semibold">{mine.length === 1 ? "Programarea ta" : "Programările tale"}</h2>
          <ul className="mt-3 space-y-3">
            {mine.map((m) => {
              const st = new Date(m.starts_at);
              return (
                <li key={m.token} className="rounded-xl bg-canvas p-4">
                  <p className="font-heading text-3xl font-semibold leading-none">{hhmm(st.getTime())}</p>
                  <p className="mt-1 capitalize">
                    {st.toLocaleDateString("ro-RO", { weekday: "long", day: "numeric", month: "long" })}
                  </p>
                  <p className="mt-1 text-sm text-muted">
                    {m.service_name} · {m.staff_name}
                  </p>
                  {confirming === m.token ? (
                    <div className="mt-3 flex gap-2">
                      <button onClick={() => cancelMine(m.token)} className="flex-1 rounded-full bg-danger py-2.5 text-sm font-semibold text-white">
                        Da, anulează
                      </button>
                      <button onClick={() => setConfirming(null)} className="flex-1 rounded-full border border-line bg-white py-2.5 text-sm font-semibold">
                        Nu, păstrez
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => {
                        setNote("");
                        setConfirming(m.token);
                      }}
                      className="mt-3 rounded-full border border-danger px-5 py-2 text-sm font-semibold text-danger"
                    >
                      Anulează programarea
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {offered.length === 0 ? (
        <p className="mt-8 text-muted">Salonul nu a configurat încă serviciile pentru rezervări online.</p>
      ) : (
        <div className="mt-4 space-y-4">
          <section className={card}>
            <h2 className="font-heading text-xl font-semibold">Alege serviciul</h2>
            <div className="mt-3 space-y-2" role="radiogroup">
              {offered.map((s) => {
                const on = serviceId === s.id;
                return (
                  <button
                    key={s.id}
                    role="radio"
                    aria-checked={on}
                    onClick={() => {
                      setServiceId(s.id);
                      setStaffChoice("any");
                    }}
                    className={
                      "flex w-full items-center gap-3 rounded-xl border px-4 py-3.5 text-left transition-colors " +
                      (on ? "border-brand bg-brand-soft" : "border-line hover:border-brand/50")
                    }
                  >
                    <span
                      className={
                        "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 " +
                        (on ? "border-brand" : "border-line")
                      }
                    >
                      {on && <span className="h-2.5 w-2.5 rounded-full bg-brand" />}
                    </span>
                    <span className="flex-1">
                      <span className="block font-semibold">{s.name}</span>
                      <span className="block text-sm text-muted">{s.duration_min} min</span>
                    </span>
                    <span className="font-semibold">{Number(s.price_lei)} lei</span>
                  </button>
                );
              })}
            </div>
          </section>

          {serviceId && (
            <>
              {eligibleStaff.length > 1 && (
                <section className={card}>
                  <h2 className="font-heading text-xl font-semibold">Specialist</h2>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {[{ id: "any", name: "Oricine este liber" }, ...eligibleStaff].map((p) => {
                      const on = staffChoice === p.id;
                      return (
                        <button
                          key={p.id}
                          onClick={() => setStaffChoice(p.id)}
                          aria-pressed={on}
                          className={
                            "flex items-center gap-2 rounded-full border py-1.5 pl-1.5 pr-4 text-sm font-semibold transition-colors " +
                            (on ? "border-brand bg-brand text-white" : "border-line hover:border-brand/50")
                          }
                        >
                          <span
                            className={
                              "flex h-7 w-7 items-center justify-center rounded-full text-xs " +
                              (on ? "bg-white/20 text-white" : "bg-brand-soft text-brand")
                            }
                          >
                            {p.id === "any" ? "★" : initials(p.name)}
                          </span>
                          {p.name}
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              <section className={card}>
                <h2 className="font-heading text-xl font-semibold">Data și ora</h2>
                <p className="mt-1 text-sm capitalize text-muted">{dateLabel}</p>
                <div className="no-scrollbar -mx-5 mt-3 flex gap-1 overflow-x-auto px-5 pb-1">
                  {days.map((d) => {
                    const on = date === d.key;
                    return (
                      <button
                        key={d.key}
                        onClick={() => setDate(d.key)}
                        aria-pressed={on}
                        className="flex w-12 shrink-0 flex-col items-center gap-1 py-1"
                      >
                        <span className="text-xs capitalize text-muted">{d.wd}</span>
                        <span
                          className={
                            "flex h-10 w-10 items-center justify-center rounded-full text-base font-semibold transition-colors " +
                            (on ? "bg-brand text-white" : "hover:bg-brand-soft")
                          }
                        >
                          {d.num}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-5 space-y-5 border-t border-line pt-5">
                  {loadingSlots ? (
                    <p className="text-sm text-muted">Se caută orele libere...</p>
                  ) : groups.length === 0 ? (
                    <p className="text-sm text-muted">Nu mai sunt ore libere în ziua aceasta. Alege altă zi.</p>
                  ) : (
                    groups.map((g) => (
                      <div key={g.label}>
                        <p className="mb-2 text-sm font-semibold text-muted">{g.label}</p>
                        <div className="grid grid-cols-4 gap-2">
                          {g.items.map((s) => {
                            const on = picked?.t === s.t;
                            return (
                              <button
                                key={s.t}
                                onClick={() => pick(s)}
                                aria-pressed={on}
                                className={
                                  "rounded-full border py-2.5 text-sm font-semibold transition-colors " +
                                  (on ? "border-brand bg-brand text-white" : "border-line hover:border-brand")
                                }
                              >
                                {hhmm(s.t)}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </section>

              {picked && (
                <section ref={formRef} className={card}>
                  <h2 className="font-heading text-xl font-semibold">Datele tale</h2>
                  <div className="mt-3 space-y-3">
                    <input
                      className={field}
                      placeholder="Numele tău"
                      autoComplete="name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                    <input
                      className={field}
                      type="tel"
                      placeholder="Telefon (07xx xxx xxx)"
                      autoComplete="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                    />
                    <button
                      onClick={book}
                      disabled={busy}
                      className="w-full rounded-full bg-brand py-4 text-base font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                    >
                      {busy ? "Se confirmă..." : `Confirmă programarea la ${hhmm(picked.t)}`}
                    </button>
                  </div>
                </section>
              )}
            </>
          )}
          {msg && <p className="px-1 font-semibold text-danger">{msg}</p>}
        </div>
      )}
    </Shell>
  );
}