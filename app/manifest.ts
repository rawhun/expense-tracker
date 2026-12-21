import type { MetadataRoute } from "next"

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "HabitCoach",
    short_name: "HabitCoach",
    description: "A private spending ledger, savings tracker and optional financial habit coach.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#0c1219",
    theme_color: "#0c1219",
    icons: [
      { src: "/app-icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/app-icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/app-icon-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Review payment text", url: "/payments", description: "Review a completed payment alert" },
      { name: "Savings goals", url: "/goals", description: "Check savings progress" },
    ],
  }
}
