import { createClient } from "@supabase/supabase-js";

// Pagină de test: verifică dacă aplicația se poate conecta la Supabase.
export const dynamic = "force-dynamic";

export default async function Home() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_KEY;

  let status = "";
  let ok = false;

  if (!url || !key) {
    status = "Lipsesc setările din fișierul .env.local.";
  } else {
    const supabase = createClient(url, key);
     const { data, error, status: http } = await supabase
      .from("salons")
      .select("id")
      .limit(5);

    if (error) {
      status = `Eroare (${http}): ${error.message} ${error.code ?? ""}`;
    } else {
      ok = true;
      status = `Conexiune reușită. Saloane în baza de date: ${data.length}.`;
    }
  }

  return (
    <main
      style={{
        maxWidth: 560,
        margin: "80px auto",
        padding: 16,
        fontFamily: "system-ui, sans-serif",
      }}
    >
      <h1>Programări salon</h1>
      <p style={{ color: ok ? "#2e7d4f" : "#b3392f", fontWeight: 600 }}>
        {status}
      </p>
    </main>
  );
}