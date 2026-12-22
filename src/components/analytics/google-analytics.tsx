"use client";

import Script from "next/script";
import { usePathname } from "next/navigation";
import { useEffect } from "react";

/** Staff screens are not traffic: no tracking there. */
const PRIVATE = /^\/(admin|kitchen|rider|login|files|api)(\/|$)/;

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

/**
 * Google Analytics 4 for guest pages. Loads only when the owner has set an ID
 * in Admin, and sends a page view on every in-app navigation (Next.js does
 * not reload the page, so GA's automatic page view would only see the first).
 */
export function GoogleAnalytics({ id }: { id: string }) {
  const path = usePathname() ?? "/";
  const off = PRIVATE.test(path);

  useEffect(() => {
    if (off || !window.gtag) return;
    window.gtag("event", "page_view", { page_path: path, page_location: window.location.href, page_title: document.title });
  }, [path, off]);

  if (off) return null;
  return (
    <>
      <Script src={`https://www.googletagmanager.com/gtag/js?id=${id}`} strategy="afterInteractive" />
      <Script id="ga-init" strategy="afterInteractive">
        {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}window.gtag=gtag;gtag('js',new Date());gtag('config','${id}',{send_page_view:false});gtag('event','page_view',{page_path:location.pathname,page_location:location.href,page_title:document.title});`}
      </Script>
    </>
  );
}

/**
 * Google Tag Manager for guest pages, when the ID in Admin is a GTM- one.
 * Tags (GA, Meta, Ads) are then set up in Tag Manager itself. Each in-app
 * navigation pushes a `page_view` event, as Next.js doesn't reload the page.
 */
export function GoogleTagManager({ id }: { id: string }) {
  const path = usePathname() ?? "/";
  const off = PRIVATE.test(path);

  useEffect(() => {
    if (off || !window.dataLayer) return;
    window.dataLayer.push({ event: "page_view", page_path: path, page_location: window.location.href, page_title: document.title });
  }, [path, off]);

  if (off) return null;
  return (
    <Script id="gtm-init" strategy="afterInteractive">
      {`(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${id}');`}
    </Script>
  );
}
