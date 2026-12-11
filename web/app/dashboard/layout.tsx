"use client";

import Link from "next/link";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { fillSeries, horizonDate, ymd, type Series } from "@/lib/recurring";

const svg = "h-6 w-6";
const tabs = [
  {
    href: "/dashboard/calendar",
    label: "Calendar",
    icon: (
      <svg viewBox="0 0 24 24" className={svg} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3.5" y="5" width="17" height="15" rx="3" />
        <path d="M3.5 10h17M8 3v4M16 3v4" />
      </svg>
    ),
  },
  {
    href: "/dashboard/programari",
    label: "Programări",
    icon: (
      <svg viewBox="0 0 24 24" className={svg} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M9 6h11M9 12h11M9 18h11" />
        <circle cx="4.5" cy="6" r="1" />
        <circle cx="4.5" cy="12" r="1" />
        <circle cx="4.5" cy="18" r="1" />
      </svg>
    ),
  },
  {
    href: "/dashboard/clienti",
    label: "Clienți",
    icon: (
      <svg viewBox="0 0 24 24" className={svg} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="9" cy="8" r="3.5" />
        <path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.4c2.2.6 3.5 2.4 3.5 5.6" />
      </svg>
    ),
  },
  {
    href: "/dashboard",
    label: "Setări",
    icon: (
      <svg viewBox="0 0 24 24" className={svg} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
        <circle cx="16" cy="7" r="2" />
        <circle cx="8" cy="17" r="2" />
      </svg>
    ),
  },
];

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const path = usePathname();

  // programările confirmate al căror timp a trecut devin „efectuate" și în baza de date
  useEffect(() => {
    let stop = false;
    async function run() {
      const { data } = await supabase.auth.getUser();
      if (!data.user || stop) return;
      const { data: s } = await supabase.from("salons").select("id").eq("owner_id", data.user.id).limit(1);
      if (!s || !s.length || stop) return;
      await supabase
        .from("appointments")
        .update({ status: "completed" })
        .eq("salon_id", s[0].id)
        .eq("status", "confirmed")
        .lt("ends_at", new Date().toISOString());

      // seriile recurente active: pregătim programările până la ~6 luni înainte
      const until = horizonDate();
      const { data: ser, error } = await supabase
        .from("recurring_series")
        .select("*")
        .eq("salon_id", s[0].id)
        .eq("active", true)
        .lt("generated_until", ymd(until));
      if (error || !ser || !ser.length || stop) return;
      const { data: svcs } = await supabase.from("services").select("id,duration_min").eq("salon_id", s[0].id);
      for (const row of ser as Series[]) {
        const dur = (svcs ?? []).find((x: { id: string }) => x.id === row.service_id)?.duration_min;
        if (!dur || stop) continue;
        const r = await fillSeries(row, dur, until, row.generated_until);
        if (!r.error) await supabase.from("recurring_series").update({ generated_until: ymd(until) }).eq("id", row.id);
      }
    }
    run();
    const h = setInterval(run, 5 * 60 * 1000);
    return () => {
      stop = true;
      clearInterval(h);
    };
  }, []);

  return (
    <>
      {children}
      <nav className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-white pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto flex max-w-md">
          {tabs.map((t) => {
            const active = t.href === "/dashboard" ? path === "/dashboard" : path.startsWith(t.href);
            return (
              <Link
                key={t.href}
                href={t.href}
                aria-current={active ? "page" : undefined}
                className={
                  "flex flex-1 flex-col items-center gap-1 py-2.5 text-xs font-semibold " +
                  (active ? "text-brand" : "text-muted")
                }
              >
                {t.icon}
                {t.label}
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}