import { supabase } from "@/lib/supabase";

// Programările unei serii se pregătesc cu cel mult atâtea zile înainte
export const HORIZON_DAYS = 182;

export type Series = {
  id: string;
  salon_id: string;
  staff_id: string;
  service_id: string;
  client_id: string;
  first_date: string; // YYYY-MM-DD
  start_time: string; // HH:MM[:SS]
  interval_days: number;
  generated_until: string; // YYYY-MM-DD
};

const pad = (n: number) => String(n).padStart(2, "0");
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseYmd = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};

export function horizonDate(): Date {
  const t = new Date();
  return new Date(t.getFullYear(), t.getMonth(), t.getDate() + HORIZON_DAYS);
}

/** Creează programările seriei între `after` (exclusiv, poate lipsi) și `until` (inclusiv), doar de azi încolo. */
export async function fillSeries(
  s: Series,
  durationMin: number,
  until: Date,
  after: string | null
): Promise<{ created: number; skipped: string[]; error?: string }> {
  const [fy, fm, fd] = s.first_date.split("-").map(Number);
  const [hh, mm] = s.start_time.split(":").map(Number);
  const today = new Date();
  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const afterT = after ? parseYmd(after).getTime() : -Infinity;
  const untilT = new Date(until.getFullYear(), until.getMonth(), until.getDate()).getTime();

  const offRes = await supabase
    .from("time_off")
    .select("starts_at,ends_at")
    .eq("staff_id", s.staff_id)
    .gte("ends_at", new Date().toISOString());
  const offs = ((offRes.data as { starts_at: string; ends_at: string }[]) ?? []).map(
    (o) => [new Date(o.starts_at).getTime(), new Date(o.ends_at).getTime()] as const
  );

  let created = 0;
  const skipped: string[] = [];
  for (let k = 0; k < 400; k++) {
    const day = new Date(fy, fm - 1, fd + k * s.interval_days);
    const dayT = day.getTime();
    if (dayT > untilT) break;
    if (dayT <= afterT || dayT < todayStart) continue;
    const st = new Date(fy, fm - 1, fd + k * s.interval_days, hh, mm);
    const en = new Date(st.getTime() + durationMin * 60000);
    if (offs.some(([a, b]) => st.getTime() < b && a < en.getTime())) {
      skipped.push(st.toLocaleDateString("ro-RO", { day: "numeric", month: "short" }));
      continue;
    }
    const r = await supabase.from("appointments").insert({
      salon_id: s.salon_id,
      staff_id: s.staff_id,
      service_id: s.service_id,
      client_id: s.client_id,
      starts_at: st.toISOString(),
      ends_at: en.toISOString(),
      source: "manual",
      series_id: s.id,
    });
    if (r.error) {
      if (r.error.code === "23P01") {
        skipped.push(st.toLocaleDateString("ro-RO", { day: "numeric", month: "short" }));
        continue;
      }
      return { created, skipped, error: r.error.message };
    }
    created++;
  }
  return { created, skipped };
}
