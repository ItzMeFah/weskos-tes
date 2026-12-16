"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import SiteHeader from "@/app/components/SiteHeader";
import SiteFooter from "@/app/components/SiteFooter";
import HomeHero from "@/app/components/HomeHero";
import { instagramUrl, whatsappUrl } from "@/lib/contact-links";
import { DEFAULT_HOME_CONTENT, normalizeHomeContent, type HomeContent } from "@/lib/home-content";
import { previewDestination } from "@/lib/visual-navigation";

const map = "https://maps.app.goo.gl/4bhoLfCscugu52SW7?g_st=ipc";
const Arrow = () => <span aria-hidden="true">↗</span>;

function VisualImageActions({ heroImageCount }: { heroImageCount: number }) {
  const [image, setImage] = useState<{ area: string; index: number; top: number; left: number } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const pickedArea = useRef<{ area: string; index: number } | null>(null);

  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has("visual-edit")) return;
    const updateImage = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof HTMLElement && target.closest(".visual-image-actions")) return;
      let element = target instanceof HTMLElement ? target.closest<HTMLImageElement>("img[data-cms-image-area]") : null;
      if (!element && target instanceof HTMLElement && !target.closest("[data-cms-field], a, button")) {
        const hero = target.closest(".hero-carousel");
        element = hero?.querySelector<HTMLImageElement>(".hero-slide.is-visible img[data-cms-image-area]") ?? null;
      }
      if (!element) { setImage(null); return; }
      const rect = element.dataset.cmsImageArea === "hero" ? element.closest(".hero-carousel")!.getBoundingClientRect() : element.getBoundingClientRect();
      const area = element.dataset.cmsImageArea ?? "";
      const toolbarWidth = area === "logo" || area === "footerLogo" ? 120 : 80;
      const next = { area, index: Number(element.dataset.cmsImageIndex ?? 0), top: Math.max(8, rect.top + 8), left: Math.max(8, Math.min(rect.right - toolbarWidth, window.innerWidth - toolbarWidth)) };
      setImage((current) => current && current.area === next.area && current.index === next.index && current.top === next.top && current.left === next.left ? current : next);
    };
    const onDoubleClick = (event: MouseEvent) => {
      const target = event.target instanceof HTMLElement ? event.target : null;
      const logo = target?.closest<HTMLImageElement>('img[data-cms-image-area="logo"], img[data-cms-image-area="footerLogo"]');
      if (!logo) return;
      event.preventDefault();
      event.stopPropagation();
      const rect = logo.getBoundingClientRect();
      const toolbarWidth = 120;
      setImage({ area: logo.dataset.cmsImageArea ?? "logo", index: 0, top: Math.max(8, rect.top + 8), left: Math.max(8, Math.min(rect.right - toolbarWidth, window.innerWidth - toolbarWidth)) });
    };
    const openLogoPicker = (event: Event) => {
      const area = (event as CustomEvent<string>).detail;
      if (area !== "logo" && area !== "footerLogo") return;
      pickedArea.current = { area, index: 0 };
      fileInput.current?.click();
    };
    window.addEventListener("weskos-edit-logo", openLogoPicker);
    const reposition = () => {
      const hovered = document.querySelector<HTMLImageElement>("img[data-cms-image-area]:hover");
      if (!hovered) return;
      const rect = hovered.getBoundingClientRect();
      setImage((current) => {
        if (!current) return current;
        const toolbarWidth = current.area === "logo" || current.area === "footerLogo" ? 120 : 80;
        return { ...current, top: Math.max(8, rect.top + 8), left: Math.max(8, Math.min(rect.right - toolbarWidth, window.innerWidth - toolbarWidth)) };
      });
    };
    document.addEventListener("pointermove", updateImage);
    document.addEventListener("dblclick", onDoubleClick);
    window.addEventListener("scroll", reposition, true);
    window.addEventListener("resize", reposition);
    return () => {
      document.removeEventListener("pointermove", updateImage);
      document.removeEventListener("dblclick", onDoubleClick);
      window.removeEventListener("weskos-edit-logo", openLogoPicker);
      window.removeEventListener("scroll", reposition, true);
      window.removeEventListener("resize", reposition);
    };
  }, []);

  const replaceImage = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    const selection = pickedArea.current ?? image;
    if (file && selection) window.parent.postMessage(selection.area === "logo" || selection.area === "footerLogo" ? { type: "weskos-visual-logo-upload", file, area: selection.area } : { type: "weskos-visual-photo-drop", file, area: selection.area, index: selection.index }, window.location.origin);
    pickedArea.current = null;
    event.currentTarget.value = "";
  };
  const openPicker = () => {
    if (image) pickedArea.current = { area: image.area, index: image.index };
    fileInput.current?.click();
  };
  const picker = <input ref={fileInput} className="visual-image-file-picker" type="file" accept="image/*" onChange={replaceImage} aria-label="Choose a replacement image"/>;
  if (!image?.area) return picker;
  const isLogo = image.area === "logo" || image.area === "footerLogo";
  const cannotDelete = image.area === "hero" && heroImageCount <= 1;
  const deleteImage = () => {
    window.parent.postMessage({ type: "weskos-visual-photo-delete", area: image.area, index: image.index }, window.location.origin);
    setImage(null);
  };

  return <>{picker}<div className="visual-image-actions" style={{ top: image.top, left: image.left }}>
    <button className={`visual-image-action${isLogo ? " visual-image-action-logo" : ""}`} type="button" aria-label={isLogo ? "Edit logo" : "Replace photo"} title={isLogo ? "Edit logo" : "Replace photo"} onClick={openPicker}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/></svg>{isLogo && <span>Edit logo</span>}</button>
    {!isLogo && <button className="visual-image-action visual-image-delete" type="button" aria-label="Delete photo" title={cannotDelete ? "Keep at least one hero photo" : "Delete photo"} disabled={cannotDelete} onClick={deleteImage}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m4 4v6m6-6v6"/></svg></button>}
  </div></>;
}

export default function Home() {
  const [content, setContent] = useState<HomeContent>(DEFAULT_HOME_CONTENT);
  const [contentReady, setContentReady] = useState(false);
  const email = content.contact.email;
  const whatsapp = whatsappUrl(content.contact.phone, "Hello Weskos Legal Co., I would like to ask about your legal services.");
  const instagram = instagramUrl(content.contact.instagram);
  const sectionPosition = (section: HomeContent["sectionOrder"][number]) => content.sectionOrder.indexOf(section);
  const photoStoryPhotos = [
    ...content.photos.gallery.map((src, imageIndex) => ({ src, area: "gallery" as const, imageIndex })),
    ...(content.photos.coastAndLocation ?? []).map((src, imageIndex) => ({ src, area: "coastAndLocation" as const, imageIndex })),
  ];

  useEffect(() => {
    const isAdminPreview = new URLSearchParams(window.location.search).has("admin-preview");
    if (!isAdminPreview) {
      void fetch("/api/home-content", { cache: "no-store" })
        .then((response) => response.ok ? response.json() : null)
        .then((data) => { if (data?.content) setContent(normalizeHomeContent(data.content)); })
        .catch(() => { /* Keep the fallback homepage available during an outage. */ })
        .finally(() => setContentReady(true));
    } else if (window.parent === window) {
      setContentReady(true);
    }
  }, []);

  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has("admin-preview")) return;
    const receiveDraft = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== window.parent || event.data?.type !== "weskos-admin-preview") return;
      // The editor sends a complete draft. Preserve its exact values while
      // previewing, including empty text and previously used default phrases.
      if (event.data.content && typeof event.data.content === "object") {
        setContent(event.data.content as HomeContent);
        setContentReady(true);
      }
    };
    window.addEventListener("message", receiveDraft);
    window.parent.postMessage({ type: "weskos-preview-ready" }, window.location.origin);
    return () => window.removeEventListener("message", receiveDraft);
  }, []);

  useEffect(() => {
    const visualEdit = new URLSearchParams(window.location.search).has("visual-edit");
    if (!visualEdit) return;
    document.documentElement.dataset.visualEdit = "true";
    let activeEditor: { input: HTMLTextAreaElement; field: string } | null = null;
    let clickTimer: number | undefined;
    const onPreviewClick = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      const link = target?.closest<HTMLAnchorElement>("a[href]");
      const field = target?.closest<HTMLElement>("[data-cms-field]") ?? link?.querySelector<HTMLElement>("[data-cms-field]");
      const logo = target?.closest<HTMLElement>('[data-cms-image-area="logo"], [data-cms-image-area="footerLogo"]');
      if (link || field || logo) event.preventDefault();
      if ((!field && !logo) || event.detail > 1 || activeEditor) return;
      window.clearTimeout(clickTimer);
      clickTimer = window.setTimeout(() => {
        if (field) openTextEditor(field);
        else if (logo) {
          window.dispatchEvent(new CustomEvent("weskos-edit-logo", { detail: logo.dataset.cmsImageArea }));
        }
      }, 320);
    };
    const onPreviewSubmit = (event: Event) => event.preventDefault();
    const openTextEditor = (target: HTMLElement) => {
      if (!target.dataset.cmsField) return;
      if (activeEditor) return;
      const rect = target.getBoundingClientRect();
      const style = getComputedStyle(target);
      const input = document.createElement("textarea");
      input.className = "visual-text-editor";
      input.setAttribute("aria-label", "Edit page text");
      input.value = target.innerText;
      const width = Math.min(window.innerWidth - 8, Math.max(180, rect.width));
      const height = Math.min(window.innerHeight - 8, Math.max(42, rect.height + 12));
      Object.assign(input.style, { left: `${Math.max(4, Math.min(rect.left, window.innerWidth - width - 4))}px`, top: `${Math.max(4, Math.min(rect.top, window.innerHeight - height - 4))}px`, width: `${width}px`, height: `${height}px`, fontSize: style.fontSize, fontFamily: style.fontFamily, fontWeight: style.fontWeight, lineHeight: style.lineHeight, fontStyle: style.fontStyle });
      activeEditor = { input, field: target.dataset.cmsField };
      document.body.appendChild(input);
      input.focus();
      input.select();
      window.parent.postMessage({ type: "weskos-editing", editing: true }, window.location.origin);
      window.dispatchEvent(new Event("weskos-edit-start"));
    };
    const onDoubleClick = (event: MouseEvent) => {
      window.clearTimeout(clickTimer);
      const target = event.target instanceof Element ? event.target : null;
      const link = target?.closest<HTMLAnchorElement>("a[href]");
      if (link) {
        event.preventDefault();
        event.stopPropagation();
        const destination = previewDestination(link.href);
        if (destination) window.parent.postMessage({ type: "weskos-preview-navigate", destination }, window.location.origin);
      }
    };
    const commitEdit = (cancel = false) => {
      if (!activeEditor) return;
      const { input, field } = activeEditor;
      activeEditor = null;
      const value = input.value.replace(/\u00a0/g, " ").trim();
      input.remove();
      if (!cancel) window.parent.postMessage({ type: "weskos-visual-edit", field, value }, window.location.origin);
      window.parent.postMessage({ type: "weskos-editing", editing: false }, window.location.origin);
      window.dispatchEvent(new Event("weskos-edit-end"));
    };
    const onFocusOut = (event: FocusEvent) => {
      if (event.target === activeEditor?.input) commitEdit();
    };
    const onWindowBlur = () => commitEdit();
    const onFlushDraft = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== window.parent || event.data?.type !== "weskos-flush-draft") return;
      onWindowBlur();
      window.parent.postMessage({ type: "weskos-draft-flushed" }, window.location.origin);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (!activeEditor || event.target !== activeEditor.input) return;
      if (event.key === "Escape") {
        event.preventDefault();
        commitEdit(true);
      } else if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        commitEdit();
      }
    };
    const onDragOver = (event: DragEvent) => {
      const image = event.target instanceof HTMLElement ? event.target.closest<HTMLElement>("[data-cms-image-area]") : null;
      if (!image || !event.dataTransfer?.types.includes("Files")) return;
      event.preventDefault();
      image.classList.add("cms-drop-target");
    };
    const onDragLeave = (event: DragEvent) => {
      if (event.target instanceof HTMLElement) event.target.closest<HTMLElement>("[data-cms-image-area]")?.classList.remove("cms-drop-target");
    };
    const onDrop = (event: DragEvent) => {
      const image = event.target instanceof HTMLElement ? event.target.closest<HTMLElement>("[data-cms-image-area]") : null;
      const file = event.dataTransfer?.files?.[0];
      if (!image || !file || !file.type.startsWith("image/")) return;
      event.preventDefault();
      image.classList.remove("cms-drop-target");
      const area = image.dataset.cmsImageArea;
      window.parent.postMessage(area === "logo" || area === "footerLogo" ? { type: "weskos-visual-logo-upload", file, area } : { type: "weskos-visual-photo-drop", file, area, index: Number(image.dataset.cmsImageIndex ?? 0) }, window.location.origin);
    };
    document.addEventListener("click", onPreviewClick, true);
    document.addEventListener("submit", onPreviewSubmit, true);
    document.addEventListener("dblclick", onDoubleClick, true);
    document.addEventListener("focusout", onFocusOut, true);
    window.addEventListener("blur", onWindowBlur);
    window.addEventListener("scroll", onWindowBlur, true);
    window.addEventListener("message", onFlushDraft);
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("dragover", onDragOver);
    document.addEventListener("dragleave", onDragLeave);
    document.addEventListener("drop", onDrop);
    return () => {
      window.clearTimeout(clickTimer);
      commitEdit(true);
      delete document.documentElement.dataset.visualEdit;
      document.removeEventListener("click", onPreviewClick, true);
      document.removeEventListener("submit", onPreviewSubmit, true);
      document.removeEventListener("dblclick", onDoubleClick, true);
      document.removeEventListener("focusout", onFocusOut, true);
      window.removeEventListener("blur", onWindowBlur);
      window.removeEventListener("scroll", onWindowBlur, true);
      window.removeEventListener("message", onFlushDraft);
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("dragover", onDragOver);
      document.removeEventListener("dragleave", onDragLeave);
      document.removeEventListener("drop", onDrop);
    };
  }, []);

  useEffect(() => {
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion || !("IntersectionObserver" in window)) return;

    const revealTargets = document.querySelectorAll<HTMLElement>([
      ".intro-tag", ".intro-copy", ".intro-text", ".section-heading", ".legal-service-card",
      ".photo-story-heading", ".photo-item", ".manifesto-image", ".manifesto-copy",
      ".visit-copy-block", ".visit-photo", ".visit-contacts > a",
    ].join(","));

    revealTargets.forEach((element) => {
      element.classList.add("scroll-reveal");
      if (element.matches(".photo-item, .manifesto-image, .visit-photo, .intro-tag")) {
        element.classList.add("scroll-reveal-image");
      }
      const index = Array.prototype.indexOf.call(revealTargets, element) as number;
      element.style.setProperty("--reveal-delay", `${(index % 4) * 60}ms`);
    });

    document.documentElement.classList.add("scroll-reveal-ready");
    const observer = new IntersectionObserver((entries, currentObserver) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-revealed");
        currentObserver.unobserve(entry.target);
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -7% 0px" });

    revealTargets.forEach((element) => observer.observe(element));
    return () => {
      observer.disconnect();
      document.documentElement.classList.remove("scroll-reveal-ready");
    };
  }, []);

  return <main data-home-loading={!contentReady ? "true" : undefined}>
    <VisualImageActions heroImageCount={content.heroImages.length}/>
    <SiteHeader content={content}/><HomeHero content={content} /><div className="homepage-sections"><section className="intro section-pad" id="about" data-home-section="intro" style={{order: sectionPosition("intro")}}><div className="intro-tag"><img className="passport-stack" src="/images/passport-stack.webp" alt=""/><span><span data-cms-field="copy.introTagLine1">{content.copy.introTagLine1}</span><br/><span data-cms-field="copy.introTagLine2">{content.copy.introTagLine2}</span></span></div><div className="intro-copy"><p className="eyebrow" data-cms-field="copy.introEyebrow">{content.copy.introEyebrow}</p><h2 data-cms-field="introTitle">{content.introTitle}</h2></div><div className="intro-text"><p data-cms-field="introBody">{content.introBody}</p><a className="text-link" href={instagram}><span data-cms-field="copy.introLinkText">{content.copy.introLinkText}</span> <Arrow /></a></div></section>
    <section className="legal-services" id="services" data-home-section="services" style={{order: sectionPosition("services")}}><div className="section-heading"><div><p className="eyebrow" data-cms-field="copy.servicesEyebrow">{content.copy.servicesEyebrow}</p><h2><span data-cms-field="copy.servicesHeadingLine1">{content.copy.servicesHeadingLine1}</span><br/><span data-cms-field="copy.servicesHeadingLine2">{content.copy.servicesHeadingLine2}</span></h2></div><p data-cms-field="copy.servicesLead">{content.copy.servicesLead}</p></div><div className="legal-service-grid">
      <article className="legal-service-card" id="service-business"><span className="legal-service-number">01</span><p className="eyebrow"><span data-cms-field="services[0].category">{content.services[0].category}</span></p><h3><span data-cms-field="services[0].title">{content.services[0].title}</span></h3><p><span data-cms-field="services[0].description">{content.services[0].description}</span></p><a href="/services/company-formation"><span data-cms-field="copy.serviceLinkText">{content.copy.serviceLinkText}</span> <Arrow /></a></article>
      <article className="legal-service-card" id="service-permits"><span className="legal-service-number">02</span><p className="eyebrow"><span data-cms-field="services[1].category">{content.services[1].category}</span></p><h3><span data-cms-field="services[1].title">{content.services[1].title}</span></h3><p><span data-cms-field="services[1].description">{content.services[1].description}</span></p><a href="/services/business-permits"><span data-cms-field="copy.serviceLinkText">{content.copy.serviceLinkText}</span> <Arrow /></a></article>
      <article className="legal-service-card" id="service-visa"><span className="legal-service-number">03</span><p className="eyebrow"><span data-cms-field="services[2].category">{content.services[2].category}</span></p><h3><span data-cms-field="services[2].title">{content.services[2].title}</span></h3><p><span data-cms-field="services[2].description">{content.services[2].description}</span></p><a href="/services/visa-immigration"><span data-cms-field="copy.serviceLinkText">{content.copy.serviceLinkText}</span> <Arrow /></a></article>
      <article className="legal-service-card" id="service-due-diligence"><span className="legal-service-number">04</span><p className="eyebrow"><span data-cms-field="services[3].category">{content.services[3].category}</span></p><h3><span data-cms-field="services[3].title">{content.services[3].title}</span></h3><p><span data-cms-field="services[3].description">{content.services[3].description}</span></p><a href="/services/property-due-diligence"><span data-cms-field="copy.serviceLinkText">{content.copy.serviceLinkText}</span> <Arrow /></a></article>
      <article className="legal-service-card" id="service-acquisition"><span className="legal-service-number">05</span><p className="eyebrow"><span data-cms-field="services[4].category">{content.services[4].category}</span></p><h3><span data-cms-field="services[4].title">{content.services[4].title}</span></h3><p><span data-cms-field="services[4].description">{content.services[4].description}</span></p><a href="/services/property-acquisition"><span data-cms-field="copy.serviceLinkText">{content.copy.serviceLinkText}</span> <Arrow /></a></article>
      <article className="legal-service-card legal-service-feature" id="service-legal"><span className="legal-service-number">06</span><p className="eyebrow"><span data-cms-field="services[5].category">{content.services[5].category}</span></p><h3><span data-cms-field="services[5].title">{content.services[5].title}</span></h3><p><span data-cms-field="services[5].description">{content.services[5].description}</span></p><a href="/services/legal-consulting"><span data-cms-field="copy.serviceLinkText">{content.copy.serviceLinkText}</span> <Arrow /></a></article>
    </div></section>
    <section className="photo-story" data-home-section="photoStory" style={{order: sectionPosition("photoStory")}}><div className="photo-story-heading"><div><p className="eyebrow" data-cms-field="copy.photoStoryEyebrow">{content.copy.photoStoryEyebrow}</p><h2><span data-cms-field="copy.photoStoryTitleStart">{content.copy.photoStoryTitleStart}</span> <em data-cms-field="copy.photoStoryTitleEm">{content.copy.photoStoryTitleEm}</em></h2></div></div><div className="photo-grid">{photoStoryPhotos.map(({src, area, imageIndex}, index) => <figure className={`photo-item photo-item-${index + 1}`} key={`${src}-${index}`}><img data-cms-image-area={area} data-cms-image-index={imageIndex} src={src} alt={`${content.copy.photoStoryAltPrefix} ${index + 1}`} loading="lazy" decoding="async"/><figcaption data-cms-field="copy.photoStoryCaption">{content.copy.photoStoryCaption}</figcaption></figure>)}</div></section>
    <section className="manifesto" data-home-section="manifesto" style={{order: sectionPosition("manifesto")}}><div className="manifesto-image" data-service-reveal="image">{content.photos.manifesto && <img src={content.photos.manifesto} alt={content.copy.manifestoImageAlt} data-cms-image-area="manifesto" data-cms-image-index={0} loading="lazy" decoding="async"/>}<span className="image-caption"><span data-cms-field="copy.manifestoImageCaption">{content.copy.manifestoImageCaption}</span></span></div><div className="manifesto-copy"><p className="eyebrow light" data-cms-field="manifesto.eyebrow">{content.manifesto.eyebrow}</p><h2 data-cms-field="manifesto.title">{content.manifesto.title.split("\n").map((line, index) => <span key={`${line}-${index}`}>{index > 0 && <br/>}{line}</span>)}</h2><p data-cms-field="manifesto.body">{content.manifesto.body}</p><a className="button button-outline" href={whatsapp}><span data-cms-field="manifesto.buttonText">{content.manifesto.buttonText}</span> <Arrow /></a><div className="manifesto-stamp">{content.copy.manifestoStamp.map((line, index) => <span key={index} data-cms-field={"copy.manifestoStamp[" + index + "]"}>{line}</span>)}</div></div></section>
    <section className="visit section-pad" id="contact" data-home-section="contact" style={{order: sectionPosition("contact")}}><div className="visit-layout"><div className="visit-copy-block"><p className="eyebrow" data-cms-field="contact.eyebrow">{content.contact.eyebrow}</p><h2 data-cms-field="contact.title">{content.contact.title.split("\n").map((line, index) => <span key={`${line}-${index}`}>{index > 0 && <br/>}{line}</span>)}</h2><p className="visit-copy" data-cms-field="contact.body">{content.contact.body}</p><p className="visit-address" data-cms-field="contact.address">{content.contact.address}</p><a className="button button-dark" href={whatsapp}><span data-cms-field="contact.buttonText">{content.contact.buttonText}</span> <Arrow /></a></div><a className="visit-photo" href={map} aria-label={content.copy.mapAriaLabel}>{content.photos.storefront && <img src={content.photos.storefront} alt={content.copy.mapPhotoAlt} data-cms-image-area="storefront" data-cms-image-index={0} loading="lazy" decoding="async"/>}<span className="map-chip"><small data-cms-field="copy.mapEyebrow">{content.copy.mapEyebrow}</small><b><span data-cms-field="copy.mapTitle">{content.copy.mapTitle}</span> <Arrow /></b></span></a></div><div className="visit-contacts"><a href={whatsapp}><span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 11.8a8.5 8.5 0 0 1-12.6 7.4L3 20.5l1.3-4.7a8.5 8.5 0 1 1 16.2-4Z"/><path d="M8 8c.3-.5.6-.6.9-.6h.5l1 2c.1.3 0 .5-.1.7l-.6.6c.6 1.2 1.5 2 2.7 2.6l.7-.7c.2-.2.4-.2.7-.1l1.8.9c.3.2.4.3.3.6-.1.7-.8 1.3-1.5 1.5-1 .3-2.2-.2-3.4-.8-1.9-1-3.2-2.8-3.6-4.1-.3-1.1.1-2 .6-2.6Z"/></svg></span><b data-cms-field="copy.contactWhatsappLabel">{content.copy.contactWhatsappLabel}</b><small data-cms-field="contact.phone">{content.contact.phone}</small></a><a href={`mailto:${email}`}><span><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="1"/><path d="m4 7 8 6 8-6"/></svg></span><b data-cms-field="copy.contactEmailLabel">{content.copy.contactEmailLabel}</b><small data-cms-field="contact.email">{email}</small></a><a href={instagram} target="_blank" rel="noreferrer"><span><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.7" cy="6.7" r=".8"/></svg></span><b data-cms-field="copy.contactInstagramLabel">{content.copy.contactInstagramLabel}</b><small data-cms-field="contact.instagram">{content.contact.instagram}</small></a></div></section></div>
    <SiteFooter contact={content.contact} copy={content.copy} footerLogo={content.footerLogo} footerColumns={content.footerColumns} />
  </main>;
}

