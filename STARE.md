# Stare proiect (11 dec 2026)

Aplicatie de programari pentru saloane / frizerii (alternativa la MERO), abonament fix, fara comision. Oras pilot: Craiova.

## Unde e totul
- Site: https://programari-craiova.vercel.app (client: /masterf, panou: /dashboard)
- Cod: GitHub roberttone27-cmd/SALON---PROGAMARI, folder `web` (Next.js + Supabase). Push pe `main` = deploy automat Vercel (proiect `programari-craiova`).
- Baza de date: Supabase `wxtcrvbintapcwqdluge`. Scripturile `sql/002`–`006` sunt TOATE rulate (verificat 11 dec).
- Regula: eu scriu codul, tu faci doar `git pull`; nu edita aceleasi fisiere local. Cheile secrete (service_role, VAPID privat) nu intra niciodata in chat sau in GitHub.

## Gata
Design teal, pagina clientului, calendar pe specialisti, programari manuale + mutare, program de lucru cu pauza, Clienti, auto-"efectuata", programari recurente nelimitate, concedii (zile/ore), anulare de catre client, notificari push pentru frizer (cod publicat), PWA instalabila.

## In curs (luni, de aici)
1. Notificari: s-au adaugat in Vercel `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` si s-a dat Redeploy. DE TESTAT pe telefon: Setari -> Notificari pe telefon -> Activeaza -> Test (iPhone: mai intai "Adauga pe ecranul principal" si deschis din iconita). Apoi test real: programare noua + anulare de pe pagina clientului.
2. Conectorul Supabase e conectat: pot rula SQL direct.

## Urmeaza
Remindere pentru clienti (email/SMS, nevoie de furnizor + domeniu), pilot cu 3-5 saloane din Craiova, statistici, servicii multiple/programare, QR, GDPR/termeni, Stripe, domeniu propriu, Resend, aplicatie nativa (Capacitor; import contacte + push nativ).

## De rezolvat inainte de clienti reali
Repo-ul e public (fa-l privat), reactiveaza "Confirm email" in Supabase, verifica termenii Vercel Hobby pentru uz comercial, cod CAEN cu contabilul, ESLint are 10 erori (nu blocheaza build).
