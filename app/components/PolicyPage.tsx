import type { ReactNode } from "react";
import SiteFooter from "@/app/components/SiteFooter";
import SiteHeader from "@/app/components/SiteHeader";
import { PageBody, PageText } from "@/app/components/PageContent";

export type PolicySection = { title: string; content: ReactNode };

export default function PolicyPage({ title, intro, sections }: {
  title: string;
  intro: string;
  sections: PolicySection[];
}) {
  return <main className="policy-page">
    <SiteHeader />
    <div className="policy-shell">
      <nav className="policy-breadcrumb" aria-label="Breadcrumb"><a href="/"><PageText id="breadcrumbHome">Home</PageText></a><span aria-hidden="true">/</span><a href="/terms-of-service"><PageText id="breadcrumbLegal">Legal</PageText></a><span aria-hidden="true">/</span><PageText id="breadcrumbTitle">{title}</PageText></nav>
      <header className="policy-header"><p className="eyebrow"><PageText id="eyebrow">WESKOS LEGAL CO. · KRUI, SUMATRA</PageText></p><h1><PageText id="title">{title}</PageText></h1><p className="policy-intro"><PageText id="intro">{intro}</PageText></p><p className="policy-date"><PageText id="date">LAST UPDATED · 27 OCTOBER 2026</PageText></p></header>
      <article className="policy-content">{sections.map((section, index) => <section key={index}><span className="policy-section-number">{String(index + 1).padStart(2, "0")}</span><div><h2><PageText id={`section-${index}-title`}>{section.title}</PageText></h2><PageBody id={`section-${index}-body`}>{section.content}</PageBody></div></section>)}</article>
      <aside className="policy-contact"><div><p className="eyebrow"><PageText id="contactLabel">QUESTIONS ABOUT THIS PAGE?</PageText></p><h2><PageText id="contactTitle">Talk to the Weskos team.</PageText></h2></div><a href="mailto:weskos.bventure@gmail.com"><PageText id="contactEmail">weskos.bventure@gmail.com</PageText> <span aria-hidden="true">↗</span></a></aside>
    </div>
    <SiteFooter />
  </main>;
}
