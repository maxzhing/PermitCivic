import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { MotionProvider } from "@/components/MotionProvider";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const jetbrains = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains", display: "swap" });

export const metadata: Metadata = {
  title: "PermitClear: ADU zoning diagnostic for Montgomery County, MD",
  description:
    "Check a backyard cottage, basement apartment or garage conversion against Montgomery County's October 2026 ADU rules (ZTA 26-06). Open dataset, exact citations, agency-by-agency checklist.",
  applicationName: "PermitClear",
  openGraph: {
    title: "PermitClear",
    description: "Open-source ADU zoning diagnostic and dataset for Montgomery County, Maryland (ZTA 26-06).",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: "#FAF9F6",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrains.variable}`}>
      <body className="min-h-dvh font-sans antialiased">
        <MotionProvider>{children}</MotionProvider>
      </body>
    </html>
  );
}
