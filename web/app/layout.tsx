import type { Metadata, Viewport } from "next";
import { Figtree, Literata } from "next/font/google";
import "./globals.css";

const figtree = Figtree({
  subsets: ["latin", "latin-ext"],
  variable: "--font-figtree",
});

const literata = Literata({
  subsets: ["latin", "latin-ext"],
  weight: ["500", "600", "700"],
  variable: "--font-literata",
});

export const metadata: Metadata = {
  title: "Programări online",
  description: "Programează-te online la salon, în câteva secunde.",
};

export const viewport: Viewport = {
  themeColor: "#f5f6f6",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ro" className={`${figtree.variable} ${literata.variable}`}>
      <body>{children}</body>
    </html>
  );
}