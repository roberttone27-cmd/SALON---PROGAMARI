"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(mode: "login" | "signup") {
    setMsg("");
    if (!email.includes("@") || password.length < 8) {
      setMsg("Scrie un email valid și o parolă de cel puțin 8 caractere.");
      return;
    }
    setBusy(true);
    const { data, error } =
      mode === "login"
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({ email, password });
    setBusy(false);

    if (error) {
      setMsg(error.message);
      return;
    }
    if (data.session) {
      router.push("/dashboard");
    } else {
      setMsg("Cont creat. Verifică emailul pentru confirmare, apoi intră în cont.");
    }
  }

  const input = "w-full rounded border border-gray-400 bg-white p-2 text-black";

  return (
    <main className="mx-auto mt-16 max-w-sm p-4">
      <h1 className="mb-1 text-2xl font-bold">Programări salon</h1>
      <p className="mb-6 opacity-70">Intră în contul salonului sau creează unul nou.</p>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit("login");
        }}
        className="space-y-3"
      >
        <input
          className={input}
          type="email"
          placeholder="Email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <input
          className={input}
          type="password"
          placeholder="Parolă (minimum 8 caractere)"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <div className="flex gap-2">
          <button
            type="submit"
            disabled={busy}
            className="flex-1 rounded bg-black px-4 py-2 text-white disabled:opacity-50"
          >
            Intră în cont
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => submit("signup")}
            className="flex-1 rounded border border-gray-500 px-4 py-2 disabled:opacity-50"
          >
            Creează cont
          </button>
        </div>
      </form>

      {msg && <p className="mt-4 font-semibold text-red-600">{msg}</p>}
    </main>
  );
}