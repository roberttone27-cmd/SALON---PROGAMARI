import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Programări salon",
    short_name: "Programări",
    description: "Calendarul și programările salonului tău.",
    start_url: "/dashboard/calendar",
    scope: "/",
    display: "standalone",
    background_color: "#f5f6f6",
    theme_color: "#0f5c5c",
    lang: "ro",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
