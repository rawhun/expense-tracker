import type { Metadata, Viewport } from "next";
import "@fontsource-variable/dm-sans";
import "./globals.css";
import { Providers } from "@/components/providers";
import { Toaster } from "@/components/ui/sonner";

export const metadata: Metadata = {
  title: "HabitCoach",
  description: "Record expenses, review spending by category and plan savings.",
  applicationName: "HabitCoach",
  appleWebApp: { capable: true, title: "HabitCoach", statusBarStyle: "default" },
  // The app is not a public marketing or content site. Avoid indexing
  // application routes and payment handoffs.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: [{ media: "(prefers-color-scheme: dark)", color: "#0c1219" }, { media: "(prefers-color-scheme: light)", color: "#f5f4f3" }],
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="font-sans antialiased">
        <Providers>
          {children}
          <Toaster />
        </Providers>
      </body>
    </html>
  );
}
