"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [checked, setChecked] = useState(false);
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // Linkul din email conectează temporar utilizatorul; așteptăm să fie recunoscut.
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY" || event === "SIGNED_IN") setReady(true);
    });
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) setReady(true);
    });
    const t = setTimeout(() => setChecked(true), 2500);
    return () => {
      sub.subscription.unsubscribe();
      clearTimeout(t);
    };
  }, []);

  async function save() {
    setMsg("");
    if (password.length < 8) return setMsg("Parola are cel puțin 8 caractere.");
    if (password !== again) return setMsg("Cele două parole nu sunt la fel.");
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) return setMsg(error.message);
    router.push("/dashboard");
  }

  const input = "w-full rounded border border-gray-400 bg-white p-2 text-black";

  return (
    <main className="mx-auto mt-16 max-w-sm p-4">
      <h1 className="mb-1 text-2xl font-bold">Parolă nouă</h1>

      {!ready && !checked && <p className="mt-4 opacity-70">Se verifică linkul...</p>}

      {!ready && checked && (
        <div className="mt-4">
          <p className="font-semibold text-red-600">Linkul nu este valid sau a expirat.</p>
          <a href="/login" className="mt-2 inline-block underline">
            Înapoi la login, ca să ceri un link nou
          </a>
        </div>
      )}

      {ready && (
        <div className="mt-4 space-y-3">
          <input
            className={input}
            type="password"
            placeholder="Parola nouă (minimum 8 caractere)"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <input
            className={input}
            type="password"
            placeholder="Repetă parola"
            autoComplete="new-password"
            value={again}
            onChange={(e) => setAgain(e.target.value)}
          />
          <button onClick={save} disabled={busy} className="rounded bg-black px-4 py-2 text-white disabled:opacity-50">
            Salvează parola
          </button>
          {msg && <p className="font-semibold text-red-600">{msg}</p>}
        </div>
      )}
    </main>
  );
}