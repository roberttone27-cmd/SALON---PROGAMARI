import * as webpush from "web-push";
import { supabase } from "@/lib/supabase";

export const runtime = "nodejs";

type Row = {
  endpoint: string;
  p256dh: string;
  auth: string;
  client_name: string;
  service_name: string;
  staff_name: string;
  starts_at: string;
};

const TZ = "Europe/Bucharest";

function when(iso: string) {
  const d = new Date(iso);
  const day = d.toLocaleDateString("ro-RO", { weekday: "long", day: "numeric", month: "long", timeZone: TZ });
  const time = d.toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
  return `${day}, ${time}`;
}

export async function POST(req: Request) {
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return Response.json({ ok: false, reason: "not_configured" });
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:contact@example.com", pub, priv);

  const body = (await req.json().catch(() => null)) as {
    token?: string;
    event?: string;
    sub?: { endpoint: string; p256dh: string; auth: string };
  } | null;
  if (!body) return Response.json({ ok: false }, { status: 400 });

  const send = async (s: { endpoint: string; p256dh: string; auth: string }, payload: object) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), {
        TTL: 60 * 60 * 12,
        urgency: "high",
      });
      return true;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await supabase.rpc("drop_push_subscription", { p_endpoint: s.endpoint });
      return false;
    }
  };

  // notificare de test către un singur telefon
  if (body.event === "test" && body.sub?.endpoint) {
    const ok = await send(body.sub, {
      title: "Notificările funcționează",
      body: "Așa vei afla de fiecare programare nouă.",
      url: "/dashboard/calendar",
      tag: "test",
    });
    return Response.json({ ok });
  }

  if (!body.token || !/^[0-9a-f-]{36}$/i.test(body.token) || (body.event !== "new" && body.event !== "cancel")) {
    return Response.json({ ok: false }, { status: 400 });
  }

  const { data, error } = await supabase.rpc("claim_notification", { p_token: body.token, p_event: body.event });
  if (error) return Response.json({ ok: false, reason: "rpc" });
  const rows = (data as Row[] | null) ?? [];

  let sent = 0;
  for (const r of rows) {
    const isNew = body.event === "new";
    const ok = await send(r, {
      title: isNew ? "Programare nouă" : "Programare anulată",
      body: `${r.client_name} · ${r.service_name}\n${when(r.starts_at)} · ${r.staff_name}`,
      url: "/dashboard/calendar",
      tag: `${body.event}-${body.token}`,
    });
    if (ok) sent++;
  }
  return Response.json({ ok: true, sent });
}
