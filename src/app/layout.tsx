import type { Metadata } from "next";
import { currentOutlet, logo } from "@/lib/outlet";
import { HOME_OUTLET } from "@/lib/outlet-core";
import "@fontsource/anton/400.css";
import "@fontsource-variable/inter";
import "./globals.css";
import { GoogleAnalytics, GoogleTagManager } from "@/components/analytics/google-analytics";
import { gaMeasurementId } from "@/lib/analytics";
import { DEFAULT_DESCRIPTION, DEFAULT_TITLE, OG_IMAGE, SITE_NAME, SITE_URL } from "@/lib/seo";

// Built per request: the outlet (from the domain) decides the name, icons and share card.
export async function generateMetadata(): Promise<Metadata> {
  const o = await currentOutlet();
  const home = o.id === HOME_OUTLET;
  const title = home ? DEFAULT_TITLE : `${o.name} — ${o.tagline ?? "food delivery in " + o.city}`;
  const description = home ? DEFAULT_DESCRIPTION : `Order from ${o.name}: pizza, laffa rolls, burgers and more, delivered across ${o.city}.${o.vegOnly ? " 100% vegetarian." : ""}`;
  const og = home ? OG_IMAGE : logo(o, "og-image.png");
  const icon = (f: string) => logo(o, f);
  return {
    metadataBase: new URL(home ? SITE_URL : o.siteUrl ?? SITE_URL),
    // Pages give a plain title ("Help"); the outlet's name is added here.
    title: { default: title, template: `%s · ${o.name}` },
    description,
    applicationName: home ? SITE_NAME : o.name,
    openGraph: {
      type: "website",
      siteName: home ? SITE_NAME : o.name,
      locale: "en_IN",
      title,
      description,
      images: [{ url: og, width: 1200, height: 630, alt: `${o.name} — ${o.city}` }],
    },
    twitter: { card: "summary_large_image", title, description, images: [og] },
    // Search Console "HTML tag" verification. Prefer the DNS record (covers the
    // whole domain); set GOOGLE_SITE_VERIFICATION only if using the tag method.
    ...(home && process.env.GOOGLE_SITE_VERIFICATION ? { verification: { google: process.env.GOOGLE_SITE_VERIFICATION } } : {}),
    icons: {
      icon: [
        { url: icon("favicon.ico"), sizes: "any" },
        { url: icon("favicon-32.png"), type: "image/png", sizes: "32x32" },
        { url: icon("favicon-192.png"), type: "image/png", sizes: "192x192" },
        { url: icon("favicon-512.png"), type: "image/png", sizes: "512x512" },
      ],
      apple: [{ url: icon("favicon-180.png"), sizes: "180x180" }],
    },
  };
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const ga = await gaMeasurementId();
  return (
    <html lang="en">
      <body className="antialiased">
        {children}
        {ga && (ga.startsWith("GTM-") ? <GoogleTagManager id={ga} /> : <GoogleAnalytics id={ga} />)}
      </body>
    </html>
  );
}
