import type { Metadata } from "next";
import { Funnel_Display, Funnel_Sans, Martian_Mono } from "next/font/google";
import { AppShell } from "@/components/shell/AppShell";
import "./globals.css";

/*
 * Type system: Funnel Display for titles, Funnel Sans for reading and UI text,
 * Martian Mono for identifiers, labels and measured values, Departure Mono (globals.css) for big numerals.
 * All self-hosted by next/font at build time: no runtime font requests.
 */
const display = Funnel_Display({
  variable: "--font-display-face",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

const sans = Funnel_Sans({
  variable: "--font-sans-face",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  style: ["normal", "italic"],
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
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
