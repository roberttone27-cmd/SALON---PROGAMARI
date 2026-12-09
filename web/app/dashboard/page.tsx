"use client";

import { useEffect, useState } from "react";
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
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
}

export default function Dashboard() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);
  const [salon, setSalon] = useState<Salon | null>(null);
  const [msg, setMsg] = useState("");
  const [form, setForm] = useState({
    name: "",
    slug: "",
    city: "Craiova",
    address: "",
    phone: "",
  });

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
      setSalon(rows && rows.length ? (rows[0] as Salon) : null);
      setLoading(false);
    })();
  }, [router]);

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
      return setMsg(
        error.code === "23505" ? "Adresa aceasta e deja folosită. Alege alta." : error.message
      );
    }
    setSalon(data as Salon);
  }

  async function logout() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  if (loading) return <main className="mx-auto mt-16 max-w-md p-4">Se încarcă...</main>;

  return (
    <main className="mx-auto mt-16 max-w-md p-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">{salon ? salon.name : "Creează-ți salonul"}</h1>
        <button onClick={logout} className="text-sm underline">
          Ieși din cont
        </button>
      </div>

      {salon ? (
        <div className="mt-6 space-y-2">
          <p>Salonul este creat. Adresa lui publică va fi:</p>
          <p className="font-mono">/{salon.slug}</p>
          <p className="text-sm opacity-70">
            {salon.city}
            {salon.address ? `, ${salon.address}` : ""}
          </p>
          <p className="pt-4 text-sm opacity-70">
            Urmează serviciile, specialiștii și pagina de rezervare.
          </p>
        </div>
      ) : (
        <div className="mt-6 space-y-3">
          {fields.map((f) => (
            <label key={f.key} className="block text-sm">
              {f.label}
              <input
                className="mt-1 w-full rounded border border-gray-400 bg-white p-2 text-black"
                placeholder={f.ph}
                value={form[f.key]}
                onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
              />
            </label>
          ))}
          <button onClick={createSalon} className="rounded bg-black px-4 py-2 text-white">
            Creează salonul
          </button>
          {msg && <p className="font-semibold text-red-600">{msg}</p>}
        </div>
      )}
    </main>
  );
}