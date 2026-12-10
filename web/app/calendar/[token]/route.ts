import { supabase } from "@/lib/supabase";

type Row = {
  appt_id: string | null;
  starts_at: string | null;
  ends_at: string | null;
  status: string | null;
  service_name: string | null;
  client_name: string | null;
  client_phone: string | null;
  staff_name: string;
  salon_name: string;
};

// Escapare pentru text în format iCal
const esc = (s: string) =>
  s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

// Liniile lungi se împart (cerința formatului iCal)
function fold(line: string) {
  const out: string[] = [];
  let rest = line;
  while (rest.length > 60) {
    out.push(rest.slice(0, 60));
    rest = " " + rest.slice(60);
  }
  out.push(rest);
  return out.join("\r\n");
}

const stamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const clean = token.replace(/\.ics$/i, "");
  if (!/^[0-9a-f-]{36}$/i.test(clean)) return new Response("Not found", { status: 404 });

  const { data, error } = await supabase.rpc("get_calendar", { p_token: clean });
  const rows = (data as Row[] | null) ?? [];
  if (error || rows.length === 0) return new Response("Not found", { status: 404 });

  const now = stamp(new Date().toISOString());
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Programari Salon//RO",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${esc(`${rows[0].salon_name} – ${rows[0].staff_name}`)}`,
    "REFRESH-INTERVAL;VALUE=DURATION:PT15M",
    "X-PUBLISHED-TTL:PT15M",
  ];

  for (const r of rows) {
    if (!r.appt_id || !r.starts_at || !r.ends_at) continue;
    const desc = [
      `Client: ${r.client_name ?? ""}`,
      `Telefon: ${r.client_phone ?? ""}`,
      `Specialist: ${r.staff_name}`,
    ].join("\n");
    lines.push(
      "BEGIN:VEVENT",
      `UID:${r.appt_id}@programari`,
      `DTSTAMP:${now}`,
      `DTSTART:${stamp(r.starts_at)}`,
      `DTEND:${stamp(r.ends_at)}`,
      `SUMMARY:${esc(`${r.service_name ?? "Programare"} – ${r.client_name ?? ""}`)}`,
      `DESCRIPTION:${esc(desc)}`,
      "END:VEVENT"
    );
  }
  lines.push("END:VCALENDAR");

  return new Response(lines.map(fold).join("\r\n") + "\r\n", {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}