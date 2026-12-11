"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

const PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

function keyToBytes(b64: string) {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

type State = "loading" | "unsupported" | "ios-install" | "unconfigured" | "off" | "denied" | "on";

export default function PushSetup({ salonId }: { salonId: string }) {
  const [state, setState] = useState<State>("loading");
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      const ua = navigator.userAgent;
      const ios = /iPad|iPhone|iPod/.test(ua);
      const standalone =
        (navigator as unknown as { standalone?: boolean }).standalone === true ||
        window.matchMedia("(display-mode: standalone)").matches;
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        return setState(ios && !standalone ? "ios-install" : "unsupported");
      }
      if (!PUBLIC_KEY) return setState("unconfigured");
      if (Notification.permission === "denied") return setState("denied");
      const reg = await navigator.serviceWorker.getRegistration("/sw.js");
      const sub = await reg?.pushManager.getSubscription();
      setState(sub && Notification.permission === "granted" ? "on" : "off");
    })();
  }, []);

  async function enable() {
    setMsg(null);
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setBusy(false);
        return setState("denied");
      }
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(PUBLIC_KEY) }));
      const j = sub.toJSON();
      const { error } = await supabase.from("push_subscriptions").upsert(
        { salon_id: salonId, endpoint: sub.endpoint, p256dh: j.keys?.p256dh, auth: j.keys?.auth, label: navigator.userAgent.slice(0, 90) },
        { onConflict: "endpoint" }
      );
      if (error) {
        setBusy(false);
        return setMsg({
          text: error.message.includes("push_subscriptions")
            ? "Lipsește un script în baza de date (sql/006-notificari.sql)."
            : error.message,
          ok: false,
        });
      }
      setState("on");
      setMsg({ text: "Notificările sunt active pe acest telefon.", ok: true });
    } catch (e) {
      setMsg({ text: "Nu s-au putut activa notificările: " + (e as Error).message, ok: false });
    }
    setBusy(false);
  }

  async function disable() {
    setBusy(true);
    const reg = await navigator.serviceWorker.getRegistration("/sw.js");
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await supabase.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
      await sub.unsubscribe();
    }
    setBusy(false);
    setState("off");
    setMsg({ text: "Notificările au fost oprite pe acest telefon.", ok: true });
  }

  async function test() {
    setMsg(null);
    const reg = await navigator.serviceWorker.getRegistration("/sw.js");
    const sub = await reg?.pushManager.getSubscription();
    if (!sub) return setMsg({ text: "Activează mai întâi notificările.", ok: false });
    const j = sub.toJSON();
    const r = await fetch("/api/notify", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ event: "test", sub: { endpoint: sub.endpoint, p256dh: j.keys?.p256dh, auth: j.keys?.auth } }),
    }).then((x) => x.json()).catch(() => null);
    setMsg(
      r?.ok
        ? { text: "Trimis. Ar trebui să apară în câteva secunde.", ok: true }
        : { text: r?.reason === "not_configured" ? "Serverul nu are încă cheile de notificare (VAPID)." : "Nu s-a putut trimite.", ok: false }
    );
  }

  const btn = "rounded-full bg-brand px-5 py-3 font-semibold text-white disabled:opacity-50";

  return (
    <div>
      {state === "loading" && <p className="text-sm text-muted">Se verifică...</p>}
      {state === "unsupported" && (
        <p className="text-sm text-muted">Acest browser nu suportă notificări. Încearcă Chrome pe Android sau Safari pe iPhone, cu aplicația adăugată pe ecranul principal.</p>
      )}
      {state === "ios-install" && (
        <div className="text-sm text-muted">
          <p className="font-semibold text-ink">Pe iPhone, adaugă mai întâi aplicația pe ecranul principal:</p>
          <ol className="mt-2 list-decimal space-y-1 pl-5">
            <li>În Safari, apasă butonul <b>Distribuie</b> (pătratul cu săgeată în sus).</li>
            <li>Alege <b>Adaugă pe ecranul principal</b>, apoi <b>Adaugă</b>.</li>
            <li>Deschide aplicația din iconița nouă (nu din Safari), intră la Setări și activează notificările aici.</li>
          </ol>
        </div>
      )}
      {state === "unconfigured" && <p className="text-sm text-muted">Notificările nu sunt încă configurate pe server.</p>}
      {state === "denied" && (
        <p className="text-sm text-muted">Ai blocat notificările pentru acest site. Le poți permite din setările telefonului sau ale browserului, apoi revii aici.</p>
      )}
      {state === "off" && (
        <button onClick={enable} disabled={busy} className={btn}>
          {busy ? "Se activează..." : "Activează notificările pe acest telefon"}
        </button>
      )}
      {state === "on" && (
        <div className="flex flex-wrap gap-2">
          <button onClick={test} className="rounded-full bg-brand-soft px-5 py-3 text-sm font-semibold text-brand">
            Trimite o notificare de test
          </button>
          <button onClick={disable} disabled={busy} className="rounded-full border border-line px-5 py-3 text-sm font-semibold">
            Oprește pe acest telefon
          </button>
        </div>
      )}
      {msg && <p className={"mt-3 text-sm font-semibold " + (msg.ok ? "text-brand" : "text-danger")}>{msg.text}</p>}
    </div>
  );
}
