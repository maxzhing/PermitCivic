import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { MotionProvider } from "@/components/MotionProvider";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const jetbrains = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains", display: "swap" });

const title = "PermitClear: can you build an ADU on your lot?";
const description =
  "Free check of a backyard cottage, basement apartment or garage conversion against the published ADU rules of D.C., Maryland and Virginia localities and 20 state laws. Every rule links to its source.";

export const metadata: Metadata = {
  metadataBase: new URL("https://permit-civic.vercel.app"),
  title,
  description,
  applicationName: "PermitClear",
  alternates: { canonical: "/" },
  openGraph: { title, description, type: "website", url: "/", siteName: "PermitClear" },
  twitter: { card: "summary", title, description },
};

export const viewport: Viewport = {
  themeColor: "#FAF9F6",
};

const LINKED_PLACE = `(function(){var q=new URLSearchParams(location.search),r=q.get("ruleset");if(q.get("state")||(r&&r!=="md-montgomery-county"))document.documentElement.setAttribute("data-linked-place","")})()`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning className={`${inter.variable} ${jetbrains.variable}`}>
      <body className="min-h-dvh font-sans antialiased">
        {/* A link to another place must not flash the Montgomery County form before the page wakes up. */}
        <script dangerouslySetInnerHTML={{ __html: LINKED_PLACE }} />
        <MotionProvider>{children}</MotionProvider>
      </body>
    </html>
  );
}
