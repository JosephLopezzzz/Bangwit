import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { AppHeader } from "@/components/app-header";
import { BangwitProvider } from "@/components/bangwit-provider";
import { SerwistProvider } from "@serwist/turbopack/react";
import "./globals.css";

export const metadata: Metadata = {
  applicationName: "Bangwit",
  title: "Bangwit — Bawat huli, may kuwento.",
  description: "Kilalanin ang mga yamang-tubig at itala ang mga huli mo.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "Bangwit",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0c2033" },
  ],
};

const themeBootstrap = `try {
  const theme = localStorage.getItem("bangwit.theme");
  document.documentElement.dataset.theme =
    theme === "dark" || (theme !== "light" && matchMedia("(prefers-color-scheme: dark)").matches) ? "dark" : "light";
  const lang = localStorage.getItem("bangwit.lang") === "en" ? "en" : "fil";
  document.documentElement.lang = lang;
  document.documentElement.dataset.lang = lang;
} catch {
  document.documentElement.dataset.theme = "light";
  document.documentElement.lang = "fil";
}`;

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="tl" suppressHydrationWarning>
      <head>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: Static preference bootstrap reads fixed localStorage keys to prevent a first-paint flash. */}
        <script dangerouslySetInnerHTML={{ __html: themeBootstrap }} />
      </head>
      <body>
        <SerwistProvider swUrl="/serwist/sw.js" reloadOnOnline={false}>
          <BangwitProvider>
            <div className="app-shell">
              <AppHeader />
              <div className="app-shell-content">{children}</div>
            </div>
          </BangwitProvider>
        </SerwistProvider>
      </body>
    </html>
  );
}
