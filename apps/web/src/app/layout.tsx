import type { Metadata } from "next";
import { Funnel_Display, Geist, Martian_Mono } from "next/font/google";
import { AppShell } from "@/components/shell/AppShell";
import { DEV_GUARD } from "@/lib/devGuard";
import "./globals.css";
import "./path.css";
import "./live.css";

/*
 * Type system: Funnel Display for titles, Geist for reading and UI text,
 * Martian Mono for identifiers and measured values. Big numerals are Geist too (.pixel in globals.css).
 * All self-hosted by next/font at build time: no runtime font requests.
 */
const display = Funnel_Display({
  variable: "--font-display-face",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

// Variable font: one file covers every weight the interface uses.
const sans = Geist({
  variable: "--font-sans-face",
  subsets: ["latin"],
});

const mono = Martian_Mono({
  variable: "--font-mono-face",
  subsets: ["latin"],
  axes: ["wdth"],
});

export const metadata: Metadata = {
  title: { default: "Antibody", template: "%s | Antibody" },
  description: "Shared memory that heals itself.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${display.variable} ${sans.variable} ${mono.variable}`}>
      <head>{process.env.NODE_ENV === "development" && <script dangerouslySetInnerHTML={{ __html: DEV_GUARD }} />}</head>
      {/* Browser extensions add classes to the body before React loads; only its own attributes are let off. */}
      <body suppressHydrationWarning>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
