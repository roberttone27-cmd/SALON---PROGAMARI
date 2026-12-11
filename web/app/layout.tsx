import type { Metadata, Viewport } from "next";
import "@fontsource-variable/figtree";
import "@fontsource-variable/literata";
import "./globals.css";

export const metadata: Metadata = {
  title: "Programări online",
  description: "Programează-te online la salon, în câteva secunde.",
  icons: { apple: "/icons/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "Programări", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#f5f6f6",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ro">
      <body>{children}</body>
    </html>
  );
}
