"use client";

import { usePageContentReady, usePageHomeContent } from "@/app/components/PageContent";
import { logoImageSource } from "@/lib/home-content";

export default function BackofficeLogo() {
  const home = usePageHomeContent();
  const ready = usePageContentReady();
  return <span className="backoffice-logo" aria-label="Weskos">
    {ready && <img src={logoImageSource(home.logo)} alt="Weskos" />}
  </span>;
}
