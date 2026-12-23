"use client";

import { DEFAULT_HOME_CONTENT, logoImageSource, type HomeContent } from "@/lib/home-content";
import { instagramUrl, whatsappUrl } from "@/lib/contact-links";
import { usePageHomeContent, usePageContentReady } from "@/app/components/PageContent";

const directions = "https://maps.app.goo.gl/4bhoLfCscugu52SW7?g_st=ipc";

export default function SiteFooter(props: Partial<Pick<HomeContent, "contact" | "copy" | "footerLogo" | "footerColumns">> = {}) {
  const home = usePageHomeContent();
  const sharedReady = usePageContentReady();
  const { contact, copy, footerLogo, footerColumns } = { ...DEFAULT_HOME_CONTENT, ...home, ...props };
  const instagram = instagramUrl(contact.instagram);
  const whatsapp = whatsappUrl(contact.phone);
  return <footer className="site-footer">
    <div className="site-footer-main">
      <div className="site-footer-brand"><a className="footer-logo" href="/#home" aria-label={`${copy.footerCopyrightName} home`}>{(props.footerLogo || sharedReady) && <img className="site-logo-custom" src={logoImageSource(footerLogo)} alt={copy.footerCopyrightName} data-cms-image-area="footerLogo" data-cms-image-index="0" />}</a><p data-cms-field="copy.footerBrandText">{copy.footerBrandText}</p><a className="site-footer-directions" href={directions} target="_blank" rel="noreferrer"><span data-cms-field="copy.footerVisitLabel">{copy.footerVisitLabel}</span> <span aria-hidden="true">↗</span></a></div>
      {footerColumns.map((column, columnIndex) => <div className="site-footer-column site-footer-services" key={columnIndex}><h2 data-cms-field={`footerColumns[${columnIndex}].title`}>{column.title}</h2>{column.links.map((link, linkIndex) => <a key={linkIndex} href={/^(\/(?!\/)|https?:\/\/|mailto:|tel:|#)/i.test(link.href) ? link.href : "#"}><span data-cms-field={`footerColumns[${columnIndex}].links[${linkIndex}].label`}>{link.label}</span></a>)}</div>)}
      <div className="site-footer-column"><h2 data-cms-field="copy.footerExploreHeading">{copy.footerExploreHeading}</h2><a href="/#about"><span data-cms-field="copy.footerAboutLabel">{copy.footerAboutLabel}</span></a><a href="/insights/surf"><span data-cms-field="copy.footerSurfLabel">{copy.footerSurfLabel}</span></a><a href="/insights/product"><span data-cms-field="copy.footerProductsLabel">{copy.footerProductsLabel}</span></a><a href="/photo-credits"><span data-cms-field="copy.footerPhotoCreditsLabel">{copy.footerPhotoCreditsLabel}</span></a></div>
      <nav className="site-footer-column site-footer-legal" aria-label={copy.footerLegalHeading}><h2 data-cms-field="copy.footerLegalHeading">{copy.footerLegalHeading}</h2><a href="/terms-of-service"><span data-cms-field="copy.footerTermsLabel">{copy.footerTermsLabel}</span></a><a href="/privacy-policy"><span data-cms-field="copy.footerPrivacyLabel">{copy.footerPrivacyLabel}</span></a><a href="/cookie-policy"><span data-cms-field="copy.footerCookiesLabel">{copy.footerCookiesLabel}</span></a></nav>
      <div className="site-footer-column site-footer-contact"><h2 data-cms-field="copy.footerContactHeading">{copy.footerContactHeading}</h2><a href={whatsapp} target="_blank" rel="noreferrer"><span data-cms-field="copy.contactWhatsappLabel">{copy.contactWhatsappLabel}</span> · <span data-cms-field="contact.phone">{contact.phone}</span></a><a href={`mailto:${contact.email}`}><span data-cms-field="contact.email">{contact.email}</span></a><p data-cms-field="contact.address">{contact.address}</p><a className="site-footer-directions" href={directions} target="_blank" rel="noreferrer"><span data-cms-field="copy.footerDirectionsLabel">{copy.footerDirectionsLabel}</span> <span aria-hidden="true">↗</span></a><a href={instagram} target="_blank" rel="noreferrer"><span data-cms-field="copy.footerInstagramLabel">{copy.footerInstagramLabel}</span> ↗</a></div>
    </div>
    <div className="site-footer-bottom"><span>© {new Date().getFullYear()} <span data-cms-field="copy.footerCopyrightName">{copy.footerCopyrightName}</span></span><span data-cms-field="copy.footerLocation">{copy.footerLocation}</span><a href="/backoffice"><span data-cms-field="copy.footerAdminLabel">{copy.footerAdminLabel}</span></a></div>
  </footer>;
}
