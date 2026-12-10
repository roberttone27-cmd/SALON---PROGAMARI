"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  function validEmail() {
    if (!email.includes("@")) {
      setMsg({ text: "Scrie un email valid.", ok: false });
      return false;
    }
    return true;
  }

  async function login() {
    setMsg(null);
    if (!validEmail()) return;
    if (password.length < 8) {
      setMsg({ text: "Parola are cel puțin 8 caractere.", ok: false });
      return;
    }
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) {
      const text =
        error.message === "Invalid login credentials"
          ? "Email sau parolă greșită. Dacă ai uitat parola, apasă „Am uitat parola”."
          : error.message === "Email not confirmed"
          ? "Emailul nu e confirmat. Verifică mesajul primit pe email, inclusiv în Spam."
          : error.message;
      setMsg({ text, ok: false });
      return;
    }
    router.push("/dashboard");
  }

  async function signup() {
    setMsg(null);
    if (!validEmail()) return;
    if (password.length < 8) {
      setMsg({ text: "Alege o parolă de cel puțin 8 caractere.", ok: false });
      return;
    }
    setBusy(true);
    const { data, error } = await supabase.auth.signUp({ email, password });
    setBusy(false);
    if (error) {
      setMsg({ text: error.message, ok: false });
      return;
    }
    // Supabase nu dă eroare pentru un email deja folosit: întoarce un utilizator fără identități
    if (data.user && data.user.identities && data.user.identities.length === 0) {
      setMsg({
        text: "Există deja un cont cu acest email. Apasă „Intră în cont” sau „Am uitat parola”.",
        ok: false,
      });
      return;
    }
    if (data.session) {
      router.push("/dashboard");
    } else {
      setMsg({
        text: "Cont creat. Verifică emailul pentru confirmare (și folderul Spam), apoi intră în cont.",
        ok: true,
      });
    }
  }

  async function forgot() {
    setMsg(null);
    if (!validEmail()) return;
    setBusy(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setBusy(false);
    if (error) {
      setMsg({ text: error.message, ok: false });
      return;
    }
    setMsg({
      text: "Dacă există un cont cu acest email, ai primit un link pentru parola nouă. Verifică și folderul Spam.",
      ok: true,
    });
  }

  const input = "w-full rounded border border-gray-400 bg-white p-2 text-black";

  return (
    <main className="mx-auto mt-16 max-w-sm p-4">
      <h1 className="mb-1 text-2xl font-bold">Programări salon</h1>
      <p className="mb-6 opacity-70">Intră în contul salonului sau creează unul nou.</p>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          login();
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
            onClick={signup}
            className="flex-1 rounded border border-gray-500 px-4 py-2 disabled:opacity-50"
          >
            Creează cont
          </button>
        </div>
        <button type="button" disabled={busy} onClick={forgot} className="text-sm underline disabled:opacity-50">
          Am uitat parola
        </button>
      </form>

      {msg && (
        <p className={"mt-4 font-semibold " + (msg.ok ? "text-green-700" : "text-red-600")}>{msg.text}</p>
      )}
    </main>
  );
}