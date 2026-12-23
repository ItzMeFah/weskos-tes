"use client";

import { createContext, useContext, useEffect, useRef, useState, type ImgHTMLAttributes, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import type { HomeContent } from "@/lib/home-content";
import { DEFAULT_HOME_CONTENT, normalizeHomeContent } from "@/lib/home-content";
import { previewDestination } from "@/lib/visual-navigation";

const PageTextContext = createContext<{ path: string; text: HomeContent["pageText"]; home: HomeContent; ready: boolean }>({ path: "", text: {}, home: DEFAULT_HOME_CONTENT, ready: false });
export function usePageHomeContent() { return useContext(PageTextContext).home; }
export function usePageContentReady() { return useContext(PageTextContext).ready; }

export function PageContentProvider({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [text, setText] = useState<HomeContent["pageText"]>({});
  const [home, setHome] = useState(DEFAULT_HOME_CONTENT);
  const [ready, setReady] = useState(false);
  const latest = useRef(text);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (!params.has("admin-preview")) {
      void fetch("/api/home-content", { cache: "no-store" }).then((response) => response.ok ? response.json() : null)
        .then((data) => {
          if (!data) return;
          if (data.content) { const content = normalizeHomeContent(data.content); setHome(content); latest.current = content.pageText; setText(latest.current); }
          setReady(true);
        }).catch(() => {});
      return;
    }
    const receive = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== window.parent || event.data?.type !== "weskos-admin-preview") return;
      latest.current = event.data.content?.pageText ?? {};
      if (event.data.content) { setHome(event.data.content as HomeContent); setReady(true); }
      setText(latest.current);
    };
    window.addEventListener("message", receive);
    window.parent.postMessage({ type: "weskos-preview-ready" }, window.location.origin);
    return () => window.removeEventListener("message", receive);
  }, [path]);
  useEffect(() => {
    if (path === "/" || !new URLSearchParams(window.location.search).has("visual-edit")) return;
    document.documentElement.dataset.visualEdit = "true";
    let timer: number | undefined;
    let editor: HTMLTextAreaElement | null = null;
    let field = "";
    let homeField = false;
    let original = "";
    const finish = (cancel = false) => {
      if (!editor) return;
      const currentEditor = editor;
      const value = currentEditor.value.trim();
      editor = null;
      currentEditor.remove();
      if (!cancel && value !== original) {
        if (homeField) {
          window.parent.postMessage({ type: "weskos-visual-edit", field, value }, window.location.origin);
          window.parent.postMessage({ type: "weskos-editing", editing: false }, window.location.origin);
          return;
        }
        latest.current = { ...latest.current, [path]: { ...latest.current[path], [field]: value } };
        setText(latest.current);
        window.parent.postMessage({ type: "weskos-page-edit", path, field, value }, window.location.origin);
      }
      window.parent.postMessage({ type: "weskos-editing", editing: false }, window.location.origin);
    };
    const edit = (target: HTMLElement) => {
      if (editor) finish();
      homeField = Boolean(target.dataset.cmsField);
      field = target.dataset.cmsField ?? target.dataset.cmsPageField ?? "";
      if (!field) return;
      const rect = target.getBoundingClientRect();
      editor = document.createElement("textarea");
      editor.className = "visual-text-editor";
      editor.setAttribute("aria-label", "Edit page text");
      editor.value = target.innerText;
      original = editor.value.trim();
      const width = Math.min(window.innerWidth - 8, Math.max(180, rect.width));
      const height = Math.min(window.innerHeight - 8, Math.max(60, rect.height + 12));
      Object.assign(editor.style, { width: `${width}px`, height: `${height}px`, left: `${Math.max(4, Math.min(rect.left, window.innerWidth - width - 4))}px`, top: `${Math.max(4, Math.min(rect.top, window.innerHeight - height - 4))}px` });
      document.body.appendChild(editor);
      editor.addEventListener("blur", () => finish(), { once: true });
      editor.focus(); editor.select();
      window.parent.postMessage({ type: "weskos-editing", editing: true }, window.location.origin);
    };
    const click = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest(".visual-text-editor")) return;
      const link = target?.closest("a[href]");
      const image = target?.closest<HTMLImageElement>("img[data-cms-page-image]");
      const text = target?.closest<HTMLElement>("[data-cms-page-field], [data-cms-field]") ?? link?.querySelector<HTMLElement>("[data-cms-page-field], [data-cms-field]");
      if (link || text || image) event.preventDefault();
      if (image && event.detail === 1) {
        const field = image.dataset.cmsPageImage;
        const picker = document.createElement("input");
        picker.type = "file";
        picker.accept = "image/*";
        picker.style.display = "none";
        document.body.appendChild(picker);
        picker.addEventListener("change", () => {
          const file = picker.files?.[0];
          const ratio = image.clientHeight ? image.clientWidth / image.clientHeight : 1;
          if (file && field) window.parent.postMessage({ type: "weskos-page-image-pick", path, field, file, ratio }, window.location.origin);
          picker.remove();
        }, { once: true });
        picker.addEventListener("cancel", () => picker.remove(), { once: true });
        picker.click();
        return;
      }
      if ((!text && !image) || event.detail > 1) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (text) edit(text);
      }, 320);
    };
    const doubleClick = (event: MouseEvent) => {
      window.clearTimeout(timer);
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!link) return;
      event.preventDefault();
      const destination = previewDestination(link.href);
      if (destination) window.parent.postMessage({ type: "weskos-preview-navigate", destination }, window.location.origin);
    };
    const key = (event: KeyboardEvent) => {
      if (event.target !== editor) return;
      if (event.key === "Escape" || (event.key === "Enter" && !event.shiftKey)) { event.preventDefault(); finish(event.key === "Escape"); }
    };
    const flush = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== window.parent || event.data?.type !== "weskos-flush-draft") return;
      finish(); window.parent.postMessage({ type: "weskos-draft-flushed" }, window.location.origin);
    };
    document.addEventListener("click", click, true);
    document.addEventListener("dblclick", doubleClick, true);
    document.addEventListener("keydown", key);
    window.addEventListener("message", flush);
    window.addEventListener("scroll", finishOnScroll, true);
    function finishOnScroll() { finish(); }
    return () => {
      window.clearTimeout(timer); finish(true);
      delete document.documentElement.dataset.visualEdit;
      document.removeEventListener("click", click, true); document.removeEventListener("dblclick", doubleClick, true);
      document.removeEventListener("keydown", key); window.removeEventListener("message", flush); window.removeEventListener("scroll", finishOnScroll, true);
    };
  }, [path]);
  return <PageTextContext.Provider value={{ path, text, home, ready }}>{children}</PageTextContext.Provider>;
}

export function PageText({ id, children }: { id: string; children: string }) {
  const { path, text } = useContext(PageTextContext);
  return <span data-cms-page-field={id}>{text[path]?.[id] ?? children}</span>;
}

export function PageBody({ id, children }: { id: string; children: ReactNode }) {
  const { path, text } = useContext(PageTextContext);
  return <div data-cms-page-field={id} style={{ whiteSpace: text[path]?.[id] !== undefined ? "pre-line" : undefined }}>{text[path]?.[id] ?? children}</div>;
}

export function PageImage({ id, src, ...props }: Omit<ImgHTMLAttributes<HTMLImageElement>, "src"> & { id: string; src: string }) {
  const { path, home } = useContext(PageTextContext);
  return <img {...props} src={home.pageImages[path]?.[id] ?? src} data-cms-page-image={id}/>;
}
