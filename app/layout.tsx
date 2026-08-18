import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { headers } from "next/headers";
import { TopNav } from "./components/TopNav";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export async function generateMetadata(): Promise<Metadata> {
  const requestHeaders = await headers();
  const requestedHost =
    requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host");
  const requestedProtocol =
    requestHeaders.get("x-forwarded-proto") ??
    (requestedHost?.startsWith("localhost") ? "http" : "https");
  const host =
    requestedHost && /^[a-z0-9.-]+(?::\d{1,5})?$/i.test(requestedHost)
      ? requestedHost
      : null;
  const protocol =
    requestedProtocol === "http" || requestedProtocol === "https"
      ? requestedProtocol
      : "https";
  let origin = "https://track-your-hours.pages.dev";
  if (host) {
    try {
      origin = new URL(`${protocol}://${host}`).origin;
    } catch {
      // Keep the canonical fallback when a proxy supplies a malformed host.
    }
  }
  const image = new URL("/og-v2.png", origin).toString();
  const title = "Track Your Hours — Keep showing up";
  const description =
    "A calm, account-free tracker for your hours, activities, and mantra chanting.";

  return {
    title,
    description,
    openGraph: { title, description, images: [{ url: image }] },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

export const viewport: Viewport = {
  themeColor: "#050505",
  colorScheme: "dark",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${geistSans.variable} ${geistMono.variable}`}>
        <TopNav />
        {children}
      </body>
    </html>
  );
}
