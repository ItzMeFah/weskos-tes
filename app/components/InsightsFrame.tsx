import type { ReactNode } from "react";
import SiteHeader from "@/app/components/SiteHeader";
import { PageText } from "@/app/components/PageContent";

export default function InsightsFrame({ eyebrow, title, intro, children }: { eyebrow: string; title: string; intro: string; children: ReactNode }) {
  return <main className="insights-page">
    <SiteHeader />
    <header className="insights-hero">
      <p className="eyebrow"><PageText id="eyebrow">{eyebrow}</PageText></p>
      <h1><PageText id="title">{title}</PageText></h1>
      <p><PageText id="intro">{intro}</PageText></p>
    </header>
    {children}
    <footer className="insights-footer"><a href="/"><PageText id="footerHome">← Weskos Legal Co.</PageText></a><a href="/insights/product"><PageText id="footerProduct">Product</PageText></a><a href="/insights/surf"><PageText id="footerSurf">Surf</PageText></a></footer>
  </main>;
}
