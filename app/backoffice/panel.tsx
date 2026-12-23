"use client";

import BackofficeLogo from "@/app/components/BackofficeLogo";

import { useEffect, useRef, useState } from "react";
import { changedPaths, valueAtPath } from "@/lib/cms-diff";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { showBackofficeToast } from "@/lib/backoffice-toast";
import { convertImageToWebP, convertLogoToTransparentWebP } from "@/lib/image-conversion";
import { DEFAULT_HOME_CONTENT, HOME_CONTENT_KEY, normalizeHomeContent, type HomeContent } from "@/lib/home-content";

type AdminStatus = "checking" | "not-configured" | "signed-out" | "admin" | "not-admin";
type Revision = { id: number; published_at: string; published_by: string | null };
type LibraryFile = { name: string; path: string; url: string };
type CmsResult = { content: Partial<HomeContent>; version: number; history: Revision[]; error?: string };
type EditorTab = "hero" | "photos" | "copy" | "story" | "services" | "contact";
type CopyTextKey = Exclude<keyof HomeContent["copy"], "manifestoStamp">;
type PhotoArea = "hero" | "gallery" | "coastAndLocation" | "apparel" | "surfGoods" | "manifesto" | "storefront" | "boardArtwork";
type HomeSection = HomeContent["sectionOrder"][number];
const SECTION_LABELS: Record<HomeSection, string> = { intro: "Introduction", services: "Services", photoStory: "Photo story", manifesto: "Feature banner", contact: "Contact" };
const LOCAL_PREVIEW_KEY = "weskos-local-preview-content";
const PHOTO_CROP_RATIOS: Record<PhotoArea, number> = { hero: 16 / 9, gallery: 1, coastAndLocation: 1, apparel: 4 / 3, surfGoods: 4 / 3, manifesto: 4 / 3, storefront: 4 / 3, boardArtwork: 1 };

function setContentAtPath(content: HomeContent, path: string, value: string): HomeContent {
  if (!/^[\w.[\]-]+$/.test(path)) return content;
  const parts = path.replace(/\[(\d+)\]/g, ".$1").split(".").filter(Boolean);
  function replace(current: unknown, index: number): unknown {
    if (index >= parts.length) return value;
    const part = parts[index];
    if (Array.isArray(current)) {
      const arrayIndex = Number(part);
      if (!Number.isInteger(arrayIndex) || arrayIndex < 0 || arrayIndex >= current.length) return current;
      const copy = [...current];
      copy[arrayIndex] = replace(copy[arrayIndex], index + 1);
      return copy;
    }
    if (current && typeof current === "object" && Object.hasOwn(current, part)) {
      return { ...current, [part]: replace((current as Record<string, unknown>)[part], index + 1) };
    }
    return current;
  }
  return replace(content, 0) as HomeContent;
}

type CropArea = PhotoArea | "logo" | "footerLogo" | "pageImage";

function PhotoCropDialog({ file, area, pageRatio, onCancel, onConfirm }: { file: File; area: CropArea; pageRatio?: number; onCancel: () => void; onConfirm: (file: File) => void }) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const dragStart = useRef<{ x: number; y: number } | null>(null);
  const activePointers = useRef(new Map<number, { x: number; y: number }>());
  const pinchStart = useRef<{ distance: number; zoom: number; offset: { x: number; y: number }; anchor: { x: number; y: number } } | null>(null);
  const [imageSize, setImageSize] = useState({ width: 0, height: 0 });
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });
  const [previewUrl, setPreviewUrl] = useState("");
  const [cropError, setCropError] = useState("");
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const isLogo = area === "logo" || area === "footerLogo";
  const ratio = isLogo ? 4 : area === "pageImage" ? (pageRatio && pageRatio >= 0.25 && pageRatio <= 4 ? pageRatio : 1) : PHOTO_CROP_RATIOS[area];
  const coverScale = imageSize.width && imageSize.height && viewportSize.width && viewportSize.height
    ? Math.max(viewportSize.width / imageSize.width, viewportSize.height / imageSize.height) * zoom
    : 1;
  const renderedWidth = imageSize.width * coverScale;
  const renderedHeight = imageSize.height * coverScale;

  useEffect(() => {
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const observer = new ResizeObserver(() => setViewportSize({ width: viewport.clientWidth, height: viewport.clientHeight }));
    observer.observe(viewport);
    setViewportSize({ width: viewport.clientWidth, height: viewport.clientHeight });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") onCancel(); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onCancel]);

  const clampOffset = (nextZoom: number, nextOffset: { x: number; y: number }) => {
    const scale = imageSize.width && imageSize.height && viewportSize.width && viewportSize.height
      ? Math.max(viewportSize.width / imageSize.width, viewportSize.height / imageSize.height) * nextZoom
      : 1;
    const maxX = Math.max(0, (imageSize.width * scale - viewportSize.width) / 2);
    const maxY = Math.max(0, (imageSize.height * scale - viewportSize.height) / 2);
    return { x: Math.max(-maxX, Math.min(maxX, nextOffset.x)), y: Math.max(-maxY, Math.min(maxY, nextOffset.y)) };
  };
  const setZoomAround = (nextZoom: number, anchor = { x: 0, y: 0 }) => {
    const boundedZoom = Math.max(1, Math.min(3, nextZoom));
    const scale = boundedZoom / zoom;
    setOffset(clampOffset(boundedZoom, { x: anchor.x - (anchor.x - offset.x) * scale, y: anchor.y - (anchor.y - offset.y) * scale }));
    setZoom(boundedZoom);
  };
  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    activePointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (activePointers.current.size === 2) {
      const [first, second] = [...activePointers.current.values()];
      const rect = event.currentTarget.getBoundingClientRect();
      pinchStart.current = {
        distance: Math.hypot(second.x - first.x, second.y - first.y),
        zoom,
        offset: { ...offset },
        anchor: { x: (first.x + second.x) / 2 - rect.left - rect.width / 2, y: (first.y + second.y) / 2 - rect.top - rect.height / 2 },
      };
      dragStart.current = null;
    } else {
      dragStart.current = { x: event.clientX, y: event.clientY };
    }
  };
  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (activePointers.current.has(event.pointerId)) activePointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pinchStart.current && activePointers.current.size >= 2) {
      const [first, second] = [...activePointers.current.values()];
      const distance = Math.hypot(second.x - first.x, second.y - first.y);
      const nextZoom = Math.max(1, Math.min(3, pinchStart.current.zoom * distance / Math.max(1, pinchStart.current.distance)));
      const scale = nextZoom / pinchStart.current.zoom;
      const nextOffset = {
        x: pinchStart.current.anchor.x - (pinchStart.current.anchor.x - pinchStart.current.offset.x) * scale,
        y: pinchStart.current.anchor.y - (pinchStart.current.anchor.y - pinchStart.current.offset.y) * scale,
      };
      setZoom(nextZoom);
      setOffset(clampOffset(nextZoom, nextOffset));
      return;
    }
    if (!dragStart.current || !viewportSize.width || !viewportSize.height) return;
    const dx = event.clientX - dragStart.current.x;
    const dy = event.clientY - dragStart.current.y;
    dragStart.current = { x: event.clientX, y: event.clientY };
    setOffset((current) => clampOffset(zoom, { x: current.x + dx, y: current.y + dy }));
  };
  const stopDragging = (event: React.PointerEvent<HTMLDivElement>) => {
    activePointers.current.delete(event.pointerId);
    if (activePointers.current.size < 2) pinchStart.current = null;
    dragStart.current = activePointers.current.size === 1 ? [...activePointers.current.values()][0] : null;
  };
  const onWheelZoom = (event: WheelEvent) => {
    event.preventDefault();
    const viewport = viewportRef.current;
    if (!viewport) return;
    const rect = viewport.getBoundingClientRect();
    setZoomAround(zoom * (event.deltaY < 0 ? 1.08 : 1 / 1.08), { x: event.clientX - rect.left - rect.width / 2, y: event.clientY - rect.top - rect.height / 2 });
  };
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    viewport.addEventListener("wheel", onWheelZoom, { passive: false });
    return () => viewport.removeEventListener("wheel", onWheelZoom);
  }, [onWheelZoom]);

  async function confirmCrop() {
    try {
      if (!imageSize.width || !viewportSize.width || !viewportSize.height) return;
      const sourceWidth = Math.min(imageSize.width, viewportSize.width / coverScale);
      const sourceHeight = Math.min(imageSize.height, viewportSize.height / coverScale);
      const sourceX = Math.max(0, Math.min(imageSize.width - sourceWidth, (imageSize.width - sourceWidth) / 2 - offset.x / coverScale));
      const sourceY = Math.max(0, Math.min(imageSize.height - sourceHeight, (imageSize.height - sourceHeight) / 2 - offset.y / coverScale));
      const outputWidth = Math.max(1, Math.min(2000, Math.round(sourceWidth)));
      const outputHeight = Math.max(1, Math.round(outputWidth / ratio));
      const canvas = document.createElement("canvas");
      canvas.width = outputWidth;
      canvas.height = outputHeight;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Could not prepare this photo crop.");
      const bitmap = await createImageBitmap(file);
      try {
        context.drawImage(bitmap, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, outputWidth, outputHeight);
      } finally {
        bitmap.close();
      }
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((result) => result ? resolve(result) : reject(new Error("Could not create the cropped photo.")), "image/webp", 0.88));
      onConfirm(new File([blob], `${file.name.replace(/\.[^.]+$/, "") || "photo"}-framed.webp`, { type: "image/webp", lastModified: Date.now() }));
    } catch (error) {
      setCropError(error instanceof Error ? error.message : "Could not prepare this photo crop.");
    }
  }

  const maxFrameWidth = Math.min(640, 420 * ratio);
  return <div className="photo-crop-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onCancel(); }}>
    <section className="photo-crop-dialog" role="dialog" aria-modal="true" aria-labelledby="photo-crop-title">
      <header><div><h2 id="photo-crop-title">{isLogo ? "Adjust logo framing" : "Adjust photo framing"}</h2><p>Move the image inside the frame and set its size before applying.</p></div><button type="button" onClick={onCancel} aria-label="Close image framing editor">×</button></header>
      <div ref={viewportRef} className={`photo-crop-viewport${isLogo ? " photo-crop-viewport-logo" : ""}`} style={{ aspectRatio: ratio, maxWidth: `${maxFrameWidth}px` }} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={stopDragging} onPointerCancel={stopDragging}>
        {previewUrl && <img src={previewUrl} alt={isLogo ? "Logo framing preview" : "Photo crop preview"} draggable={false} onLoad={(event) => setImageSize({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })} style={{ width: renderedWidth, height: renderedHeight, transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))` }}/>}<span className="photo-crop-guide" aria-hidden="true"/>
      </div>
      <div className="photo-crop-zoom" aria-label="Image zoom controls"><button type="button" onClick={() => setZoomAround(zoom / 1.15)} aria-label="Zoom out" disabled={zoom <= 1}>−</button><output aria-live="polite">{Math.round(zoom * 100)}%</output><button type="button" onClick={() => setZoomAround(zoom * 1.15)} aria-label="Zoom in" disabled={zoom >= 3}>+</button><span>Drag to position · scroll or pinch to zoom</span></div>
      <p className="photo-crop-note">{isLogo ? "This wide frame fits the header and footer. Confirm the position before the background is removed." : "The frame shows exactly what will be kept. The rest of the photo will be removed."}</p>{cropError && <p className="photo-crop-error" role="alert">{cropError}</p>}
      <footer><button type="button" className="photo-crop-cancel" onClick={onCancel}>Cancel</button><button type="button" className="admin-button" onClick={() => void confirmCrop()} disabled={!imageSize.width}>{isLogo ? "Use this logo framing" : "Use this framing"}</button></footer>
    </section>
  </div>;
}

function PhotoRow({ src, label, index, count, busy, onUrl, onMove, onRemove, onFile, allowRemove = true }: {
  src: string; label: string; index: number; count: number; busy: boolean;
  onUrl: (value: string) => void; onMove: (direction: -1 | 1) => void; onRemove: () => void; onFile: (file?: File) => void; allowRemove?: boolean;
}) {
  return <div className="media-row">
    <div className="media-row-preview">{src ? <img src={src} alt={label}/> : <span>No photo</span>}</div>
    <div className="media-row-fields"><b>{label} · {String(index + 1).padStart(2, "0")}</b><input aria-label={`${label} image URL`} value={src} onChange={(event) => onUrl(event.target.value)} placeholder="Paste a photo URL"/><div className="media-row-actions"><label className="media-file-button">Replace photo<input type="file" accept="image/*" disabled={busy} onChange={(event) => { onFile(event.target.files?.[0]); event.currentTarget.value = ""; }}/></label><button type="button" onClick={() => onMove(-1)} disabled={busy || index === 0} aria-label="Move photo left">←</button><button type="button" onClick={() => onMove(1)} disabled={busy || index >= count - 1} aria-label="Move photo right">→</button><button type="button" className="media-remove" onClick={() => { onRemove(); showBackofficeToast("Photo removed from the homepage draft. Publish when ready.", "info"); }} disabled={busy || !allowRemove}>Remove</button></div></div>
  </div>;
}

function PasswordInput({ label, value, autoComplete, onChange, required = true, minLength }: {
  label: string; value: string; autoComplete: string; onChange: (value: string) => void; required?: boolean; minLength?: number;
}) {
  const [visible, setVisible] = useState(false);
  return <label className="password-field-label">{label}<span className="password-field-wrap"><input type={visible ? "text" : "password"} autoComplete={autoComplete} required={required} minLength={minLength} value={value} onChange={(event) => onChange(event.target.value)}/><button className="password-visibility-toggle" type="button" aria-label={visible ? "Hide password" : "Show password"} title={visible ? "Hide password" : "Show password"} onClick={() => setVisible((current) => !current)}><svg viewBox="0 0 24 24" aria-hidden="true">{visible ? <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></> : <><path d="M3 3 21 21"/><path d="M10.6 5.1A10.6 10.6 0 0 1 12 5c6.5 0 10 7 10 7a14.8 14.8 0 0 1-3.1 3.8M6.2 6.2C3.5 8 2 12 2 12s3.5 7 10 7a10.5 10.5 0 0 0 4.2-.9"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></>}</svg></button></span></label>;
}

export default function BackofficePanel() {
  const router = useRouter();
  const [status, setStatus] = useState<AdminStatus>("checking");
  const [content, setContent] = useState<HomeContent>(DEFAULT_HOME_CONTENT);
  const [pendingCrop, setPendingCrop] = useState<{ file: File; area: CropArea; index?: number; path?: string; field?: string; ratio?: number } | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [savedSnapshot, setSavedSnapshot] = useState(() => JSON.stringify(DEFAULT_HOME_CONTENT));
  const [editorMode, setEditorMode] = useState<"manual" | "visual">("manual");
  const [visualTextEditing, setVisualTextEditing] = useState(false);
  const [draggedSection, setDraggedSection] = useState<HomeSection | null>(null);
  const [previewMode, setPreviewMode] = useState<"desktop" | "mobile">("desktop");
  const [activeTab, setActiveTab] = useState<EditorTab>("hero");
  const [localPreview, setLocalPreview] = useState(false);
  const [officeSession, setOfficeSession] = useState(false);
  const visualFrame = useRef<HTMLIFrameElement>(null);
  const [previewPath, setPreviewPath] = useState("/?admin-preview=1&visual-edit=1");
  const previewHistory = useRef<string[]>([]);
  const flushDraft = useRef<(() => void) | null>(null);
  const contentRef = useRef<HomeContent>(DEFAULT_HOME_CONTENT);
  const devToken = useRef<string | null>(null);
  const draftToastShown = useRef(false);
  const suppressDraftToast = useRef(false);
  const draftVersion = useRef<number | null>(null);
  const persistedDraft = useRef("");
  const draftQueue = useRef<Promise<void>>(Promise.resolve());
  const [history, setHistory] = useState<Revision[]>([]);
  const [library, setLibrary] = useState<LibraryFile[]>([]);
  const [libraryOffset, setLibraryOffset] = useState<number | null>(null);
  const [libraryLoaded, setLibraryLoaded] = useState(false);
  const [libraryBusy, setLibraryBusy] = useState(false);
  const [libraryTarget, setLibraryTarget] = useState("hero:add");
  const [comparison, setComparison] = useState<{ id: number; before: unknown; after: unknown } | null>(null);
  const [draftStatus, setDraftStatus] = useState("Loading draft…");
  const [conflict, setConflict] = useState(false);
  contentRef.current = content;

  function notifyDraftEdit() {
    if (draftToastShown.current || suppressDraftToast.current) return;
    draftToastShown.current = true;
    showBackofficeToast("Changes are autosaved to the private draft.", "info");
  }

  async function loadContent() {
    const response = await authorizedFetch("/api/backoffice/content");
    const result = await response.json() as { content?: Partial<HomeContent>; error?: string };
    if (!response.ok) { setMessage(result.error || "Could not load homepage content."); setStatus("not-admin"); showBackofficeToast(result.error || "Could not load homepage content.", "error"); return; }
    const normalized = normalizeHomeContent(result.content);
    draftVersion.current = (result as CmsResult).version;
    persistedDraft.current = JSON.stringify(result.content ?? {});
    setHistory((result as CmsResult).history ?? []);
    setDraftStatus("Draft saved");
    setConflict(false);
    setContent(normalized);
    contentRef.current = normalized;
    setSavedSnapshot(JSON.stringify(normalized));
    setStatus("admin");
  }

  async function checkUser(userId: string | undefined) {
    if (!supabase || !userId) { setStatus("signed-out"); router.replace("/backoffice"); return; }
    const { data, error } = await supabase.from("admin_users").select("user_id").eq("user_id", userId).maybeSingle();
    if (error) { setMessage("Could not verify Dev access. Check the Supabase setup SQL and admin allowlist."); setStatus("not-admin"); router.replace("/backoffice"); return; }
    if (!data) { setMessage("This account is signed in but is not on the Weskos Dev list."); setStatus("not-admin"); router.replace("/backoffice"); return; }
    await loadContent();
  }

  useEffect(() => {
    const requestedLocalPreview = process.env.NODE_ENV === "development" && new URLSearchParams(window.location.search).has("local-preview");
    if (requestedLocalPreview) {
      setLocalPreview(true);
      try {
        const stored = window.localStorage.getItem(LOCAL_PREVIEW_KEY);
        const normalized = normalizeHomeContent(stored ? JSON.parse(stored) : DEFAULT_HOME_CONTENT);
        setContent(normalized);
        setSavedSnapshot(JSON.stringify(normalized));
        persistedDraft.current = JSON.stringify(normalized);
        setDraftStatus("Local draft");
      } catch {
        setContent(DEFAULT_HOME_CONTENT);
        setSavedSnapshot(JSON.stringify(DEFAULT_HOME_CONTENT));
        persistedDraft.current = JSON.stringify(DEFAULT_HOME_CONTENT);
        setDraftStatus("Local draft");
      }
      setStatus("admin");
      return;
    }
    let unsubscribe: (() => void) | undefined;
    let active = true;
    const authenticate = async () => {
      try {
        const officeResponse = await fetch("/api/backoffice/auth/session", { credentials: "include" });
        if (officeResponse.ok) {
          if (!active) return;
          setOfficeSession(true);
          await loadContent();
          return;
        }
        if (!supabase) { setStatus("not-configured"); router.replace("/backoffice"); return; }
        const { data, error } = await supabase.auth.getSession();
        if (error) { setMessage("Could not connect to Supabase Auth. Check the project URL and anon key."); setStatus("signed-out"); router.replace("/backoffice"); return; }
        devToken.current = data.session?.access_token ?? null;
        if (data.session?.user.id) await checkUser(data.session.user.id);
        else { setStatus("signed-out"); router.replace("/backoffice"); }
        let currentUserId = data.session?.user.id;
        const result = supabase.auth.onAuthStateChange((_event, session) => {
          devToken.current = session?.access_token ?? null;
          const nextUserId = session?.user.id;
          // Token refreshes must not reload the saved homepage over an open draft.
          if (nextUserId === currentUserId) return;
          currentUserId = nextUserId;
          window.setTimeout(() => { if (active) void checkUser(nextUserId); }, 0);
        });
        unsubscribe = () => result.data.subscription.unsubscribe();
      } catch {
        setMessage("Could not connect to the backoffice. Check the server configuration.");
        setStatus("signed-out");
      }
    };
    void authenticate();
    return () => { active = false; unsubscribe?.(); };
  }, []);

  async function authorizedFetch(input: RequestInfo | URL, init: RequestInit = {}) {
    const headers = new Headers(init.headers);
    if (devToken.current) headers.set("Authorization", `Bearer ${devToken.current}`);
    return fetch(input, { ...init, headers, credentials: "include" });
  }

  async function signOut() {
    if (officeSession) await fetch("/api/backoffice/auth/logout", { method: "POST", credentials: "include" });
    else await supabase?.auth.signOut();
    setStatus("signed-out"); setContent(DEFAULT_HOME_CONTENT);
    setSavedSnapshot(JSON.stringify(DEFAULT_HOME_CONTENT));
    router.replace("/backoffice");
  }

  function applyCmsResult(result: CmsResult) {
    draftVersion.current = result.version;
    setHistory(result.history ?? []);
  }

  async function cmsAction(action: "save" | "publish" | "restore", snapshot?: HomeContent, revision?: number) {
    const response = await authorizedFetch("/api/backoffice/content", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, content: snapshot, revision, version: draftVersion.current })
    });
    const result = await response.json() as CmsResult;
    if (response.status === 409) { setConflict(true); throw new Error(result.error || "Draft conflict."); }
    if (!response.ok) throw new Error(result.error || "CMS request failed.");
    applyCmsResult(result);
    return result;
  }

  function enqueueDraft(snapshot: HomeContent) {
    const serialized = JSON.stringify(snapshot);
    const task = draftQueue.current.then(async () => {
      if (serialized === persistedDraft.current) return;
      if (localPreview) {
        window.localStorage.setItem(LOCAL_PREVIEW_KEY, serialized);
      } else {
        if (draftVersion.current === null) throw new Error("Draft is not loaded.");
        await cmsAction("save", snapshot);
      }
      persistedDraft.current = serialized;
      setSavedSnapshot(serialized);
      setDraftStatus("Draft saved");
    });
    draftQueue.current = task.catch((error: unknown) => {
      setDraftStatus(error instanceof Error ? error.message : "Draft autosave failed.");
    });
    return task;
  }

  useEffect(() => {
    if (status !== "admin" || conflict || busy || JSON.stringify(content) === persistedDraft.current) return;
    setDraftStatus("Unsaved changes");
    const timer = window.setTimeout(() => {
      void enqueueDraft(contentRef.current).catch(() => {});
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [content, savedSnapshot, status, conflict, busy, localPreview]);

  async function finishVisualEdit() {
    if (editorMode !== "visual" || !visualFrame.current?.contentWindow) return;
    await new Promise<void>((resolve) => {
      const timeout = window.setTimeout(() => { flushDraft.current = null; resolve(); }, 1500);
      flushDraft.current = () => { window.clearTimeout(timeout); flushDraft.current = null; resolve(); };
      visualFrame.current?.contentWindow?.postMessage({ type: "weskos-flush-draft" }, window.location.origin);
    });
  }

  async function saveContent() {
    setBusy(true); setMessage("");
    try {
      await finishVisualEdit();
      await enqueueDraft(contentRef.current);
      showBackofficeToast("Draft saved.", "success");
    } catch (error) {
      showBackofficeToast(error instanceof Error ? error.message : "Could not save draft.", "error");
    } finally { setBusy(false); }
  }

  async function publishContent() {
    setBusy(true); setMessage("");
    try {
      await finishVisualEdit();
      await enqueueDraft(contentRef.current);
      if (localPreview) {
        window.localStorage.setItem(LOCAL_PREVIEW_KEY + "-published", JSON.stringify(contentRef.current));
        setMessage("Published in local preview only.");
      } else {
        await cmsAction("publish");
        setMessage("Homepage published.");
      }
      showBackofficeToast(localPreview ? "Local preview published." : "Homepage published.", "success");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Publish failed.";
      setMessage(message); showBackofficeToast(message, "error");
    } finally { setBusy(false); }
  }

  async function loadLibrary(offset = 0) {
    if (localPreview || libraryBusy) return;
    setLibraryBusy(true);
    try {
      const response = await authorizedFetch("/api/backoffice/media/library?offset=" + offset);
      const result = await response.json() as { files?: LibraryFile[]; nextOffset?: number | null; error?: string };
      if (!response.ok || !result.files) throw new Error(result.error || "Could not load media library.");
      const files = result.files;
      setLibrary(current => offset ? [...current, ...files] : files);
      setLibraryOffset(result.nextOffset ?? null);
      setLibraryLoaded(true);
    } catch (error) {
      showBackofficeToast(error instanceof Error ? error.message : "Could not load media library.", "error");
    } finally { setLibraryBusy(false); }
  }

  function useLibraryPhoto(url: string) {
    const [area, position] = libraryTarget.split(":");
    const current = contentRef.current;
    const changeList = (list: string[]) => position === "add" ? [...list, url] : list.map((item, i) => i === Number(position) ? url : item);
    let next: HomeContent;
    if (area === "hero") next = { ...current, heroImages: changeList(current.heroImages) };
    else if (area === "gallery" || area === "coastAndLocation") next = { ...current, photos: { ...current.photos, [area]: changeList(current.photos[area]) } };
    else if (area === "apparel" || area === "surfGoods" || area === "manifesto" || area === "storefront" || area === "boardArtwork") next = { ...current, photos: { ...current.photos, [area]: url } };
    else return;
    notifyDraftEdit();
    contentRef.current = next;
    setContent(next);
    visualFrame.current?.contentWindow?.postMessage({ type: "weskos-admin-preview", content: next }, window.location.origin);
    showBackofficeToast("Photo added to draft. Publish when ready.", "success");
  }

  async function compareRevision(id: number) {
    try {
      const response = await authorizedFetch("/api/backoffice/content/revision?id=" + id);
      const result = await response.json() as { revision?: { content: unknown }; live?: unknown; error?: string };
      if (!response.ok || !result.revision) throw new Error(result.error || "Could not compare revision.");
      setComparison({ id, before: result.revision.content, after: result.live });
    } catch (error) {
      showBackofficeToast(error instanceof Error ? error.message : "Could not compare revision.", "error");
    }
  }

  async function restoreRevision(id: number) {
    if (!window.confirm("Replace the current draft with this revision? The live website will remain unchanged.")) return;
    setBusy(true);
    try {
      await finishVisualEdit();
      await draftQueue.current;
      const result = await cmsAction("restore", undefined, id);
      const normalized = normalizeHomeContent(result.content);
      persistedDraft.current = JSON.stringify(normalized);
      setSavedSnapshot(persistedDraft.current);
      contentRef.current = normalized;
      setContent(normalized);
      setDraftStatus("Draft restored");
      showBackofficeToast("Revision restored to draft. Publish when ready.", "success");
    } catch (error) {
      showBackofficeToast(error instanceof Error ? error.message : "Restore failed.", "error");
    } finally { setBusy(false); }
  }
  function uploadPhoto(file: File | undefined, area: PhotoArea, index?: number) {
    if (!file) return;
    setPendingCrop({ file, area, index });
    showBackofficeToast("Adjust the photo framing before it uploads.", "info");
  }

  async function savePhoto(file: File, area: PhotoArea | "pageImage", index?: number, page?: { path: string; field: string }) {
    setBusy(true); setMessage("");
    try {
      const webp = file.type === "image/webp" ? file : await convertImageToWebP(file);
      let photoUrl: string;
      if (localPreview) {
        photoUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error("Could not read this photo."));
          reader.readAsDataURL(webp);
        });
      }
      else {
        if (status !== "admin") throw new Error("Sign in with an approved Weskos admin account to upload media.");
        const form = new FormData();
        form.append("file", webp);
        const response = await authorizedFetch("/api/backoffice/media", { method: "POST", body: form });
        const result = await response.json() as { url?: string; error?: string };
        if (!response.ok || !result.url) throw new Error(result.error || "Photo upload failed.");
        photoUrl = result.url;
      }
      suppressDraftToast.current = true;
      const current = contentRef.current;
      const replaceOrAppend = (photos: string[]) => index === undefined ? [...photos, photoUrl] : photos.map((photo, i) => i === index ? photoUrl : photo);
      const next = area === "pageImage" && page ? { ...current, pageImages: { ...current.pageImages, [page.path]: { ...current.pageImages[page.path], [page.field]: photoUrl } } }
        : area === "hero" ? { ...current, heroImages: replaceOrAppend(current.heroImages) }
        : area === "gallery" || area === "coastAndLocation" ? { ...current, photos: { ...current.photos, [area]: replaceOrAppend(current.photos[area] ?? []) } }
          : { ...current, photos: { ...current.photos, [area]: photoUrl } };
      contentRef.current = next;
      setContent(next);
      visualFrame.current?.contentWindow?.postMessage({ type: "weskos-admin-preview", content: next }, window.location.origin);
      suppressDraftToast.current = false;
      setMessage(localPreview ? "Photo added to local preview. Save draft to keep it in this browser." : "Photo updated. Publish when ready.");
      showBackofficeToast(localPreview ? "Photo added to the local draft." : "Photo uploaded. Publish when ready.", "success");
    } catch (error) {
      suppressDraftToast.current = false;
      const errorText = error instanceof Error ? error.message : "Upload failed. Check your storage settings.";
      setMessage(errorText);
      showBackofficeToast(errorText, "error");
    }
    setBusy(false);
  }

  function uploadLogo(file: File | undefined, target: "logo" | "footerLogo" = "logo") {
    if (!file) return;
    setPendingCrop({ file, area: target });
    showBackofficeToast("Adjust the logo framing before it uploads.", "info");
  }

  async function saveLogo(file: File, target: "logo" | "footerLogo") {
    const label = target === "footerLogo" ? "Footer logo" : "Header logo";
    setBusy(true); setMessage("Processing the logo and removing its light background…");
    showBackofficeToast(`${label} selected. Removing the background…`, "info");
    try {
      const webp = await convertLogoToTransparentWebP(file);
      let logoUrl: string;
      if (localPreview) {
        logoUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error("Could not read the new logo."));
          reader.readAsDataURL(webp);
        });
      } else {
        if (status !== "admin") throw new Error("Sign in with an approved Weskos admin account to upload a logo.");
        const form = new FormData();
        form.append("file", webp);
        const response = await authorizedFetch("/api/backoffice/media", { method: "POST", body: form });
        const result = await response.json() as { url?: string; error?: string };
        if (!response.ok || !result.url) throw new Error(result.error || "Logo upload failed.");
        logoUrl = result.url;
      }
      suppressDraftToast.current = true;
      const updatedContent = { ...contentRef.current, [target]: logoUrl };
      contentRef.current = updatedContent;
      setContent(updatedContent);
      visualFrame.current?.contentWindow?.postMessage({ type: "weskos-admin-preview", content: updatedContent }, window.location.origin);
      suppressDraftToast.current = false;
      setMessage(localPreview ? `${label} added to the local draft. Save draft to keep it in this browser.` : `${label} uploaded. Publish when ready.`);
      showBackofficeToast(localPreview ? `${label} added to the local draft.` : `${label} uploaded with a transparent background. Publish when ready.`, "success");
    } catch (error) {
      suppressDraftToast.current = false;
      const errorText = error instanceof Error ? error.message : "Logo upload failed.";
      setMessage(errorText);
      showBackofficeToast(errorText, "error");
    }
    setBusy(false);
  }

  const update = <K extends keyof HomeContent>(field: K, value: HomeContent[K]) => { notifyDraftEdit(); setMessage(""); setContent((current) => ({ ...current, [field]: value })); };
  const updatePhoto = <K extends keyof HomeContent["photos"]>(field: K, value: HomeContent["photos"][K]) => { notifyDraftEdit(); setMessage(""); setContent((current) => ({ ...current, photos: { ...current.photos, [field]: value } })); };
  const removeVisualPhoto = (area: PhotoArea, index: number) => {
    if (area === "hero") {
      if (content.heroImages.length <= 1) { setMessage("Keep at least one hero photo. Add another photo before deleting this one."); return; }
      suppressDraftToast.current = true; update("heroImages", content.heroImages.filter((_, photoIndex) => photoIndex !== index)); suppressDraftToast.current = false;
    } else if (area === "gallery" || area === "coastAndLocation") {
      const photos = content.photos[area] ?? [];
      if (index < 0 || index >= photos.length) return;
      suppressDraftToast.current = true; updatePhoto(area, photos.filter((_, photoIndex) => photoIndex !== index)); suppressDraftToast.current = false;
    } else if (area === "apparel" || area === "surfGoods" || area === "manifesto" || area === "storefront") {
      suppressDraftToast.current = true; updatePhoto(area, ""); suppressDraftToast.current = false;
    }
    setMessage("Photo removed from the homepage draft. Publish when ready.");
    showBackofficeToast("Photo removed from the homepage draft. Publish when ready.", "info");
  };
  const updateService = (index: number, field: "category" | "title" | "description", value: string) => { notifyDraftEdit(); setMessage(""); setContent((current) => ({ ...current, services: current.services.map((service, i) => i === index ? { ...service, [field]: value } : service) })); };
  const updateCopy = <K extends CopyTextKey>(field: K, value: HomeContent["copy"][K]) => { notifyDraftEdit(); setMessage(""); setContent((current) => ({ ...current, copy: { ...current.copy, [field]: value } })); };
  const updateManifestoStamp = (index: number, value: string) => { notifyDraftEdit(); setMessage(""); setContent((current) => ({ ...current, copy: { ...current.copy, manifestoStamp: current.copy.manifestoStamp.map((line, i) => i === index ? value : line) } })); };
  const updateManifesto = <K extends keyof HomeContent["manifesto"]>(field: K, value: HomeContent["manifesto"][K]) => { notifyDraftEdit(); setMessage(""); setContent((current) => ({ ...current, manifesto: { ...current.manifesto, [field]: value } })); };
  const updateContact = <K extends keyof HomeContent["contact"]>(field: K, value: HomeContent["contact"][K]) => { notifyDraftEdit(); setMessage(""); setContent((current) => ({ ...current, contact: { ...current.contact, [field]: value } })); };
  const movePhoto = (area: "hero" | "gallery" | "coastAndLocation", index: number, direction: -1 | 1) => {
    const photos = [...(area === "hero" ? content.heroImages : (content.photos[area] ?? []))];
    const target = index + direction;
    if (target < 0 || target >= photos.length) return;
    [photos[index], photos[target]] = [photos[target], photos[index]];
    suppressDraftToast.current = true;
    if (area === "hero") update("heroImages", photos); else updatePhoto(area, photos);
    suppressDraftToast.current = false;
    showBackofficeToast("Photo order updated in the homepage draft. Publish when ready.", "info");
  };

  const copyFieldGroups: { title: string; fields: [CopyTextKey, string][] }[] = [
    { title: "Navigation & header", fields: [["navHome", "Home link"], ["navServices", "Services link"], ["navAbout", "About link"], ["navInsights", "Insights link"], ["navContact", "Contact link"], ["navProduct", "Product link"], ["navSurf", "Surf link"], ["navWhatsappLabel", "WhatsApp icon label"], ["navInstagramLabel", "Instagram icon label"], ["navEmailLabel", "Email icon label"], ["homeAriaLabel", "Logo accessibility label"], ["navAriaLabel", "Navigation accessibility label"], ["servicesMenuAriaLabel", "Services menu accessibility label"], ["insightsMenuAriaLabel", "Insights menu accessibility label"], ["headerActionsAriaLabel", "Header actions accessibility label"]] },
    { title: "Hero button & location", fields: [["heroCta", "Hero button text"], ["heroLocation", "Hero location text"]] },
    { title: "Introduction", fields: [["introEyebrow", "Section label"], ["introTagLine1", "Image tag line 1"], ["introTagLine2", "Image tag line 2"], ["introLinkText", "Introduction link text"]] },
    { title: "Services section", fields: [["servicesEyebrow", "Section label"], ["servicesHeadingLine1", "Heading line 1"], ["servicesHeadingLine2", "Heading line 2"], ["servicesLead", "Section description"], ["serviceLinkText", "Service card link text"]] },
    { title: "Photo story", fields: [["photoStoryEyebrow", "Section label"], ["photoStoryTitleStart", "Heading first part"], ["photoStoryTitleEm", "Heading emphasized part"], ["photoStoryCaption", "Photo caption"], ["photoStoryAltPrefix", "Image description prefix"]] },
    { title: "Feature image & map", fields: [["manifestoImageAlt", "Feature image description"], ["manifestoImageCaption", "Feature image caption"], ["mapAriaLabel", "Map link accessibility label"], ["mapPhotoAlt", "Location photo description"], ["mapEyebrow", "Map label"], ["mapTitle", "Map link text"]] },
    { title: "Contact labels", fields: [["contactWhatsappLabel", "WhatsApp label"], ["contactEmailLabel", "Email label"], ["contactInstagramLabel", "Instagram label"]] },
    { title: "Footer", fields: [["footerBrandText", "Brand description"], ["footerVisitLabel", "Visit link text"], ["footerServicesHeading", "Services column title"], ["footerExploreHeading", "Explore column title"], ["footerAboutLabel", "About link"], ["footerSurfLabel", "Surf link"], ["footerProductsLabel", "Products link"], ["footerPhotoCreditsLabel", "Photo credits link"], ["footerLegalHeading", "Legal column title"], ["footerTermsLabel", "Terms link"], ["footerPrivacyLabel", "Privacy link"], ["footerCookiesLabel", "Cookies link"], ["footerContactHeading", "Contact column title"], ["footerDirectionsLabel", "Directions link"], ["footerInstagramLabel", "Instagram link"], ["footerCopyrightName", "Copyright name"], ["footerLocation", "Footer location"], ["footerAdminLabel", "Admin link"]] },
  ];
  const multilineCopyFields = new Set<CopyTextKey>(["servicesLead", "footerBrandText"]);
  const isDirty = JSON.stringify(content) !== savedSnapshot;
  const sendPreviewDraft = () => {
    const draft = { type: "weskos-admin-preview", content: contentRef.current };
    visualFrame.current?.contentWindow?.postMessage(draft, window.location.origin);
  };

  const moveSection = (from: number, to: number) => {
    if (to < 0 || to >= content.sectionOrder.length || from === to) return;
    notifyDraftEdit();
    setContent((current) => {
      const sectionOrder = [...current.sectionOrder];
      const [section] = sectionOrder.splice(from, 1);
      sectionOrder.splice(to, 0, section);
      return { ...current, sectionOrder };
    });
  };

  useEffect(() => {
    if (editorMode === "visual") sendPreviewDraft();
  }, [content, editorMode]);

  useEffect(() => {
    const receiveVisualEdit = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== visualFrame.current?.contentWindow) return;
      if (event.data?.type === "weskos-preview-ready") { sendPreviewDraft(); return; }
      if (event.data?.type === "weskos-preview-navigate" && typeof event.data.destination === "string") {
        const destination = event.data.destination;
        if (!/^\/(?:[?#]|$|(?:services\/[^/?#]+|insights(?:\/[^/?#]+)?|privacy-policy|terms-of-service|cookie-policy|photo-credits)(?:[/?#]|$))/.test(destination)) return;
        if (destination !== previewPath) { previewHistory.current.push(previewPath); setPreviewPath(destination); }
        return;
      }
      if (event.data?.type === "weskos-page-edit" && typeof event.data.path === "string" && typeof event.data.field === "string" && typeof event.data.value === "string") {
        notifyDraftEdit();
        const current = contentRef.current;
        const next = { ...current, pageText: { ...current.pageText, [event.data.path]: { ...current.pageText[event.data.path], [event.data.field]: event.data.value } } };
        contentRef.current = next;
        setContent(next);
        setMessage("");
        return;
      }
      if (event.data?.type === "weskos-page-image-pick" && event.data.file && typeof event.data.path === "string" && typeof event.data.field === "string") {
        setPendingCrop({ file: event.data.file as File, area: "pageImage", path: event.data.path, field: event.data.field, ratio: typeof event.data.ratio === "number" ? event.data.ratio : undefined });
        return;
      }
      if (event.data?.type === "weskos-editing") { setVisualTextEditing(Boolean(event.data.editing)); return; }
      if (event.data?.type === "weskos-draft-flushed") { flushDraft.current?.(); return; }
      if (event.data?.type === "weskos-visual-edit" && typeof event.data.field === "string" && typeof event.data.value === "string") {
        notifyDraftEdit();
        setMessage("");
        const next = setContentAtPath(contentRef.current, event.data.field, event.data.value);
        contentRef.current = next;
        setContent(next);
      }
      const droppedFile = event.data?.file;
      if (event.data?.type === "weskos-visual-photo-drop" && droppedFile && typeof droppedFile.type === "string" && typeof droppedFile.arrayBuffer === "function" && typeof event.data.area === "string") {
        void uploadPhoto(droppedFile as File, event.data.area as PhotoArea, typeof event.data.index === "number" ? event.data.index : undefined);
      }
      if (event.data?.type === "weskos-visual-photo-delete" && typeof event.data.area === "string" && typeof event.data.index === "number") {
        removeVisualPhoto(event.data.area as PhotoArea, event.data.index);
      }
      const logoFile = event.data?.file;
      if (event.data?.type === "weskos-visual-logo-upload" && logoFile && typeof logoFile.type === "string" && typeof logoFile.arrayBuffer === "function") {
        void uploadLogo(logoFile as File, event.data.area === "footerLogo" ? "footerLogo" : "logo");
      }
    };
    window.addEventListener("message", receiveVisualEdit);
    return () => window.removeEventListener("message", receiveVisualEdit);
  }, [content, localPreview, status, previewPath]);

  if (status !== "admin") return <main className="backoffice-shell"><div className="backoffice-loading" role="status">{status === "not-admin" && message ? <><p>{message}</p><button type="button" onClick={() => { setStatus("checking"); void loadContent().catch(() => { setStatus("not-admin"); setMessage("Could not reconnect to CMS drafts."); }); }}>Retry loading draft</button></> : "Checking your backoffice session…"}</div></main>;

  return <main className="backoffice-app"><aside className="admin-sidebar"><a href="/" className="admin-brand">← View website</a><BackofficeLogo /><p>BACKOFFICE</p><div className="admin-role-badge"><small>LOGGED IN AS</small><strong>{localPreview ? "Local preview" : officeSession ? "Admin Weskos" : "Dev"}</strong></div><nav aria-label="Backoffice navigation"><button type="button" className="admin-nav-active" onClick={() => { setEditorMode("manual"); setActiveTab("hero"); }}>⌂ &nbsp; Homepage</button>{!officeSession && <a href="/backoffice/dev">⚙ &nbsp; Dev panel</a>}<a href="/backoffice/account">♙ &nbsp; Account settings</a><a href="/#services">↗ &nbsp; View services</a></nav><div className="admin-sidebar-bottom">{localPreview ? <a href="/">Exit preview</a> : <button onClick={() => void signOut()}>Sign out</button>}</div></aside>
    <section className={`admin-main ${editorMode === "visual" ? "admin-main-visual" : ""}`}><div className="admin-topbar"><div><p className="eyebrow">CONTENT MANAGEMENT</p><h1>Homepage editor</h1><p>Update the first impression your visitors see.</p></div></div>
    <div className="admin-editor-modes" role="group" aria-label="Editing mode"><button type="button" className={editorMode === "manual" ? "is-active" : ""} aria-pressed={editorMode === "manual"} onClick={() => setEditorMode("manual")}>Manual</button><button type="button" className={editorMode === "visual" ? "is-active" : ""} aria-pressed={editorMode === "visual"} onClick={() => setEditorMode("visual")}>Visual</button></div>
    {localPreview && <p className="local-preview-note">Local preview: edits are saved only in this browser. Supabase and live website are untouched.</p>}
    {editorMode === "manual" && <nav className="admin-editor-tabs" role="tablist" aria-label="Homepage sections">{([ ["hero", "Hero"], ["photos", "Photos"], ["copy", "All text"], ["story", "Story"], ["services", "Services"], ["contact", "Contact"] ] as const).map(([tab, label], index) => <button key={tab} type="button" role="tab" id={`editor-tab-${tab}`} aria-selected={activeTab === tab} aria-controls="editor-panel" className={activeTab === tab ? "is-active" : ""} onClick={() => setActiveTab(tab)}><span>{String(index + 1).padStart(2, "0")}</span>{label}</button>)}</nav>}
    {editorMode === "manual" && <div className="admin-tab-content" id="editor-panel" role="tabpanel" aria-labelledby={`editor-tab-${activeTab}`}>
    {activeTab === "hero" && <div className="admin-editor" id="home-editor"><div className="editor-title"><span>01</span><div><h2>Hero section</h2><p>Edit the Hero message and the order and timing of its photos.</p></div></div>
      <label>Hero title<input value={content.heroTitle} onChange={(event) => update("heroTitle", event.target.value)}/></label>
      <label>Rotating phrases <small>One phrase per line · changes every {content.heroPhraseIntervalSeconds} seconds</small><textarea rows={4} value={content.heroPhrases.join("\n")} onChange={(event) => update("heroPhrases", event.target.value.split("\n").map((line) => line.trim()).filter(Boolean))}/></label>
      <label>Supporting text<textarea rows={3} value={content.heroLead} onChange={(event) => update("heroLead", event.target.value)}/></label>
      <div className="media-settings"><label>Hero photo interval <small>Time each photo stays on screen</small><span className="number-field"><input type="number" min={3} max={120} value={content.heroSlideIntervalSeconds} onChange={(event) => update("heroSlideIntervalSeconds", Number(event.target.value))}/><b>sec</b></span></label><label>Hero phrase interval <small>Time each phrase stays on screen</small><span className="number-field"><input type="number" min={1} max={60} value={content.heroPhraseIntervalSeconds} onChange={(event) => update("heroPhraseIntervalSeconds", Number(event.target.value))}/><b>sec</b></span></label></div>


      <div className="media-manager"><div className="media-manager-heading"><div><b>Hero photos</b><small>Hero images play in the order listed below.</small></div><label className="media-file-button media-add-button">+ Add photo<input type="file" accept="image/*" disabled={busy} onChange={(event) => { void uploadPhoto(event.target.files?.[0], "hero"); event.currentTarget.value = ""; }}/></label></div>
        <div className="media-list">{content.heroImages.map((src, index) => <PhotoRow key={`hero-${index}`} src={src} label="Hero" index={index} count={content.heroImages.length} busy={busy} onUrl={(value) => update("heroImages", content.heroImages.map((photo, i) => i === index ? value : photo))} onMove={(direction) => movePhoto("hero", index, direction)} onRemove={() => update("heroImages", content.heroImages.filter((_, i) => i !== index))} onFile={(file) => void uploadPhoto(file, "hero", index)} allowRemove={content.heroImages.length > 1}/>)}</div>
      </div>
    </div>}
    {activeTab === "photos" && <div className="admin-editor"><div className="editor-title"><span>02</span><div><h2>Website photos</h2><p>Replace, remove, and arrange every other homepage photo.</p></div></div>
      <div className="media-manager"><div className="media-manager-heading"><div><b>Header logo</b><small>Background is removed automatically; it switches between dark and white with the site theme.</small></div><div className="media-row-actions"><label className="media-file-button">Replace logo<input type="file" accept="image/*" disabled={busy} onChange={(event) => { void uploadLogo(event.target.files?.[0], "logo"); event.currentTarget.value = ""; }}/></label><button type="button" onClick={() => update("logo", DEFAULT_HOME_CONTENT.logo)} disabled={busy}>Restore original</button></div></div><div className="logo-draft-preview"><img src={content.logo} alt="Current header logo"/></div></div>
      <div className="media-manager"><div className="media-manager-heading"><div><b>Footer logo</b><small>Customizes the logo at the bottom independently from the header.</small></div><div className="media-row-actions"><label className="media-file-button">Replace logo<input type="file" accept="image/*" disabled={busy} onChange={(event) => { void uploadLogo(event.target.files?.[0], "footerLogo"); event.currentTarget.value = ""; }}/></label><button type="button" onClick={() => update("footerLogo", DEFAULT_HOME_CONTENT.footerLogo)} disabled={busy}>Restore original</button></div></div><div className="logo-draft-preview logo-draft-preview-footer"><img src={content.footerLogo} alt="Current footer logo"/></div></div>
      <div className="media-manager"><div className="media-manager-heading"><div><b>Coast, property & location photos</b><small>New photos are added to the homepage photo story.</small></div><label className="media-file-button media-add-button">+ Add photo<input type="file" accept="image/*" disabled={busy} onChange={(event) => { void uploadPhoto(event.target.files?.[0], "coastAndLocation"); event.currentTarget.value = ""; }}/></label></div><div className="media-list">{([["apparel", "Krui landscape · 01", content.photos.apparel], ["surfGoods", "Krui landscape · 02", content.photos.surfGoods], ["manifesto", "Coastal feature", content.photos.manifesto], ["storefront", "Weskos location", content.photos.storefront]] as const).map(([area, label, src]) => <PhotoRow key={area} src={src} label={label} index={0} count={1} busy={busy} onUrl={(value) => updatePhoto(area, value)} onMove={() => undefined} onRemove={() => updatePhoto(area, "")} onFile={(file) => void uploadPhoto(file, area)}/>)}</div><div className="media-list">{(content.photos.coastAndLocation ?? []).map((src, index, coastPhotos) => <PhotoRow key={index} src={src} label="Coast & location" index={index} count={coastPhotos.length} busy={busy} onUrl={(value) => updatePhoto("coastAndLocation", coastPhotos.map((photo, i) => i === index ? value : photo))} onMove={(direction) => movePhoto("coastAndLocation", index, direction)} onRemove={() => updatePhoto("coastAndLocation", coastPhotos.filter((_, i) => i !== index))} onFile={(file) => void uploadPhoto(file, "coastAndLocation", index)}/>)}</div><div className="media-add-row"><label className="media-file-button media-add-button">+ Add photo<input type="file" accept="image/*" disabled={busy} onChange={(event) => { void uploadPhoto(event.target.files?.[0], "coastAndLocation"); event.currentTarget.value = ""; }}/></label></div></div>
      <div className="media-manager"><div className="media-manager-heading"><div><b>Photo story gallery</b><small>Displayed in order on the homepage.</small></div><label className="media-file-button media-add-button">+ Add photo<input type="file" accept="image/*" disabled={busy} onChange={(event) => { void uploadPhoto(event.target.files?.[0], "gallery"); event.currentTarget.value = ""; }}/></label></div>
        <div className="media-list">{content.photos.gallery.map((src, index) => <PhotoRow key={`gallery-${index}`} src={src} label="Gallery" index={index} count={content.photos.gallery.length} busy={busy} onUrl={(value) => updatePhoto("gallery", content.photos.gallery.map((photo, i) => i === index ? value : photo))} onMove={(direction) => movePhoto("gallery", index, direction)} onRemove={() => updatePhoto("gallery", content.photos.gallery.filter((_, i) => i !== index))} onFile={(file) => void uploadPhoto(file, "gallery", index)}/>)}</div>
      </div>
    </div>}
    {activeTab === "copy" && <div className="admin-editor admin-copy-editor"><div className="editor-title"><span>03</span><div><h2>All landing page text</h2><p>These fields are saved in Supabase and shown on the live homepage after saving.</p></div></div>
      <details className="admin-copy-group" open><summary>Footer columns and links</summary>
        {content.footerColumns.map((column, columnIndex) => <div className="admin-service-fields" key={columnIndex}>
          <label>Column title<input value={column.title} onChange={(event) => update("footerColumns", content.footerColumns.map((item, i) => i === columnIndex ? { ...item, title: event.target.value } : item))}/></label>
          {column.links.map((link, linkIndex) => <div className="admin-copy-grid" key={linkIndex}>
            <label>Link text<input value={link.label} onChange={(event) => update("footerColumns", content.footerColumns.map((item, i) => i === columnIndex ? { ...item, links: item.links.map((entry, j) => j === linkIndex ? { ...entry, label: event.target.value } : entry) } : item))}/></label>
            <label>Link URL<input value={link.href} onChange={(event) => update("footerColumns", content.footerColumns.map((item, i) => i === columnIndex ? { ...item, links: item.links.map((entry, j) => j === linkIndex ? { ...entry, href: event.target.value } : entry) } : item))}/></label>
            <button type="button" onClick={() => update("footerColumns", content.footerColumns.map((item, i) => i === columnIndex ? { ...item, links: item.links.filter((_, j) => j !== linkIndex) } : item))}>Remove link</button>
          </div>)}
          <button type="button" onClick={() => update("footerColumns", content.footerColumns.map((item, i) => i === columnIndex ? { ...item, links: [...item.links, { label: "New link", href: "/" }] } : item))}>Add link</button>
          <button type="button" onClick={() => update("footerColumns", content.footerColumns.filter((_, i) => i !== columnIndex))}>Remove column</button>
        </div>)}
        <button type="button" onClick={() => update("footerColumns", [...content.footerColumns, { title: "New column", links: [] }])}>Add column</button>
      </details>
      {copyFieldGroups.map((group) => <details className="admin-copy-group" key={group.title} open={group.title === "Navigation & header"}><summary>{group.title}</summary><div className="admin-copy-grid">{group.fields.map(([field, label]) => <label key={field}>{label}{multilineCopyFields.has(field) ? <textarea rows={3} value={content.copy[field]} onChange={(event) => updateCopy(field, event.target.value)}/> : <input value={content.copy[field]} onChange={(event) => updateCopy(field, event.target.value)}/>}</label>)}</div>{group.title === "Feature image & map" && <div className="admin-copy-grid admin-copy-stamp">{content.copy.manifestoStamp.map((line, index) => <label key={index}>Feature stamp line {index + 1}<input value={line} onChange={(event) => updateManifestoStamp(index, event.target.value)}/></label>)}</div>}</details>)}
    </div>}
    {activeTab === "story" && <div className="admin-editor"><div className="editor-title"><span>04</span><div><h2>Our story</h2><p>Keep the introduction short and personal.</p></div></div><label>Section headline<input value={content.introTitle} onChange={(event) => update("introTitle", event.target.value)}/></label><label>Section description<textarea rows={4} value={content.introBody} onChange={(event) => update("introBody", event.target.value)}/></label></div>}
    {activeTab === "services" && <div className="admin-editor"><div className="editor-title"><span>05</span><div><h2>Services</h2><p>Change the category, title, and description shown on the homepage.</p></div></div>
      {content.services.map((service, index) => <div className="admin-service-fields" key={`service-${index}`}><b>{String(index + 1).padStart(2, "0")} · Service</b><label>Category<input value={service.category} onChange={(event) => updateService(index, "category", event.target.value)}/></label><label>Title<input value={service.title} onChange={(event) => updateService(index, "title", event.target.value)}/></label><label>Footer link text<input value={content.footerServiceLabels[index] ?? service.title} onChange={(event) => update("footerServiceLabels", content.footerServiceLabels.map((label, i) => i === index ? event.target.value : label))}/></label><label>Description<textarea rows={3} value={service.description} onChange={(event) => updateService(index, "description", event.target.value)}/></label></div>)}
    </div>}
    {activeTab === "contact" && <div className="admin-editor"><div className="editor-title"><span>06</span><div><h2>Contact & calls to action</h2><p>Update contact details and the closing messages on the homepage.</p></div></div>
      <div className="admin-contact-grid"><label>WhatsApp number<input value={content.contact.phone} onChange={(event) => updateContact("phone", event.target.value)}/></label><label>Contact email<input type="email" value={content.contact.email} onChange={(event) => updateContact("email", event.target.value)}/></label><label>Instagram username<input value={content.contact.instagram} onChange={(event) => updateContact("instagram", event.target.value)}/></label><label>Address<input value={content.contact.address} onChange={(event) => updateContact("address", event.target.value)}/></label></div>
      <div className="admin-subsection"><h3>Feature banner</h3><label>Eyebrow<input value={content.manifesto.eyebrow} onChange={(event) => updateManifesto("eyebrow", event.target.value)}/></label><label>Headline <small>Put each line on a new line.</small><textarea rows={2} value={content.manifesto.title} onChange={(event) => updateManifesto("title", event.target.value)}/></label><label>Description<textarea rows={3} value={content.manifesto.body} onChange={(event) => updateManifesto("body", event.target.value)}/></label><label>Button text<input value={content.manifesto.buttonText} onChange={(event) => updateManifesto("buttonText", event.target.value)}/></label></div>
      <div className="admin-subsection"><h3>Contact section</h3><label>Eyebrow<input value={content.contact.eyebrow} onChange={(event) => updateContact("eyebrow", event.target.value)}/></label><label>Headline <small>Put each line on a new line.</small><textarea rows={2} value={content.contact.title} onChange={(event) => updateContact("title", event.target.value)}/></label><label>Description<textarea rows={3} value={content.contact.body} onChange={(event) => updateContact("body", event.target.value)}/></label><label>Button text<input value={content.contact.buttonText} onChange={(event) => updateContact("buttonText", event.target.value)}/></label></div>
    </div>}
    </div>}
    {editorMode === "visual" && <div className="visual-editor-shell">
      <aside className="visual-section-panel">
        <h2>Page sections</h2>
        <p>Drag to reorder sections. Click text or logos to edit. Double-click links to open the destination here in the editor.</p>
        <div className="visual-section-list">{content.sectionOrder.map((section, index) => <div key={section} className={`visual-section-row ${draggedSection === section ? "is-dragging" : ""}`} draggable onDragStart={(event) => { setDraggedSection(section); event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", section); }} onDragEnd={() => setDraggedSection(null)} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); const dragged = event.dataTransfer.getData("text/plain") as HomeSection; const from = content.sectionOrder.indexOf(dragged); if (from >= 0) moveSection(from, index); setDraggedSection(null); }}><button type="button" aria-label={`Drag ${SECTION_LABELS[section]}`}>⠿ &nbsp;{SECTION_LABELS[section]}</button><span className="visual-section-actions"><button type="button" aria-label={`Move ${SECTION_LABELS[section]} up`} disabled={index === 0} onClick={() => moveSection(index, index - 1)}>↑</button><button type="button" aria-label={`Move ${SECTION_LABELS[section]} down`} disabled={index === content.sectionOrder.length - 1} onClick={() => moveSection(index, index + 1)}>↓</button></span></div>)}</div>
        <details className="visual-control-group" open>
          <summary>Hero rotation</summary>
          <label>Hero title<input value={content.heroTitle} onChange={(event) => update("heroTitle", event.target.value)}/></label>
          <label>Rotating phrases <small>One phrase per line</small><textarea rows={4} value={content.heroPhrases.join("\n")} onChange={(event) => update("heroPhrases", event.target.value.split("\n").map((line) => line.trim()).filter(Boolean))}/></label>


          <div className="visual-timing-grid">

            <label>Photo interval (sec)<input type="number" min={3} max={120} value={content.heroSlideIntervalSeconds} onChange={(event) => update("heroSlideIntervalSeconds", Number(event.target.value))}/></label>
            <label>Phrase interval (sec)<input type="number" min={1} max={60} value={content.heroPhraseIntervalSeconds} onChange={(event) => update("heroPhraseIntervalSeconds", Number(event.target.value))}/></label>
          </div>
          <label className="visual-add-photo">+ Add hero photo<input type="file" accept="image/*" disabled={busy} onChange={(event) => { void uploadPhoto(event.target.files?.[0], "hero"); event.currentTarget.value = ""; }}/></label>
          <ol className="visual-hero-photo-list">{content.heroImages.map((src, index) => <li key={`${src}-${index}`}><img src={src} alt=""/><span>{String(index + 1).padStart(2, "0")} · {src.split("/").pop()}</span><div><button type="button" aria-label={`Move hero photo ${index + 1} up`} disabled={index === 0 || busy} onClick={() => movePhoto("hero", index, -1)}>↑</button><button type="button" aria-label={`Move hero photo ${index + 1} down`} disabled={index === content.heroImages.length - 1 || busy} onClick={() => movePhoto("hero", index, 1)}>↓</button><button type="button" aria-label={`Delete hero photo ${index + 1}`} disabled={content.heroImages.length <= 1 || busy} onClick={() => removeVisualPhoto("hero", index)}>×</button></div></li>)}</ol>
        </details>
        <div className="visual-gallery-tools"><h3>Photo story gallery</h3><p>New photos are added to the end of the gallery.</p><label className="visual-add-photo">+ Add photo to gallery<input type="file" accept="image/*" disabled={busy} onChange={(event) => { void uploadPhoto(event.target.files?.[0], "gallery"); event.currentTarget.value = ""; }}/></label></div>
      </aside>
      <section className="visual-preview-pane" aria-label="Landing page preview">
        <div className="visual-preview-toolbar"><strong><button type="button" disabled={!previewHistory.current.length} onClick={() => { const previous = previewHistory.current.pop(); if (previous) setPreviewPath(previous); }}>← Back</button> {previewPath.split(/[?#]/)[0] === "/" ? "Homepage" : previewPath.split(/[?#]/)[0]}</strong><div role="group" aria-label="Preview size"><button type="button" aria-label="Desktop preview" aria-pressed={previewMode === "desktop"} className={previewMode === "desktop" ? "is-selected" : ""} onClick={() => setPreviewMode("desktop")}><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="13" rx="1"/><path d="M8 21h8m-4-4v4"/></svg>Desktop</button><button type="button" aria-label="Mobile preview" aria-pressed={previewMode === "mobile"} className={previewMode === "mobile" ? "is-selected" : ""} onClick={() => setPreviewMode("mobile")}><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/></svg>Mobile</button></div></div>
        <div className={`visual-frame-wrap visual-frame-${previewMode}`}><iframe ref={visualFrame} src={previewPath} title="Visual website editor" onLoad={sendPreviewDraft}/></div>
      </section>
    </div>}
    <section className="admin-editor cms-library">
      <details onToggle={event => { if (event.currentTarget.open && !libraryLoaded && !localPreview) void loadLibrary(); }}>
        <summary>Media library</summary>
        <p>Reuse uploaded photos from Supabase Storage in the homepage draft.</p>
        {localPreview ? <p>Storage is unavailable in local preview.</p> : <>
          <label>Place photo in<select value={libraryTarget} onChange={event => setLibraryTarget(event.target.value)}>
            <optgroup label="Hero"><option value="hero:add">Add to hero</option>{content.heroImages.map((_, i) => <option key={i} value={"hero:" + i}>Replace hero {i + 1}</option>)}</optgroup>
            <optgroup label="Photo story"><option value="gallery:add">Add to gallery</option>{content.photos.gallery.map((_, i) => <option key={i} value={"gallery:" + i}>Replace gallery {i + 1}</option>)}</optgroup>
            <optgroup label="Coast & location"><option value="coastAndLocation:add">Add photo</option>{content.photos.coastAndLocation.map((_, i) => <option key={i} value={"coastAndLocation:" + i}>Replace photo {i + 1}</option>)}</optgroup>
            <optgroup label="Other images">{(["apparel", "surfGoods", "manifesto", "storefront", "boardArtwork"] as const).map(key => <option key={key} value={key}>{key}</option>)}</optgroup>
          </select></label>
          <div className="cms-library-grid">{library.map(file => <div key={file.path}><img src={file.url} alt={file.name} loading="lazy"/><button type="button" onClick={() => useLibraryPhoto(file.url)}>Use photo</button></div>)}</div>
          {libraryLoaded && !library.length && <p>No uploaded photos yet.</p>}
          {!libraryLoaded && !libraryBusy && <button type="button" onClick={() => void loadLibrary()}>Retry</button>}
          {libraryOffset !== null && <button type="button" disabled={libraryBusy} onClick={() => void loadLibrary(libraryOffset)}>Load more</button>}
          {libraryBusy && <p>Loading photos…</p>}
        </>}
      </details>
    </section>
    <section className="admin-editor cms-history">
      <div className="editor-title"><span>07</span><div><h2>Publishing & history</h2><p>Drafts autosave privately. Publish to update the public website.</p></div></div>
      {localPreview ? <p>Revision history is available with Supabase.</p> : history.length ? <ul>{history.map((revision) => <li key={revision.id}><span>{new Date(revision.published_at).toLocaleString()} · {revision.published_by || "Unknown"}</span><button type="button" onClick={() => void compareRevision(revision.id)}>Compare with live</button><button type="button" disabled={busy || conflict} onClick={() => void restoreRevision(revision.id)}>Restore to draft</button></li>)}</ul> : <p>No published revisions yet.</p>}
      {comparison && <div className="cms-comparison"><h3>Revision {comparison.id} vs live</h3>
        <button type="button" onClick={() => setComparison(null)}>Close comparison</button>
        {changedPaths(comparison.before, comparison.after).length ? <ul>{changedPaths(comparison.before, comparison.after).map(path => <li key={path}><strong>{path}</strong><div>Revision <code>{JSON.stringify(valueAtPath(comparison.before, path))?.slice(0, 300) ?? "—"}</code></div><div>Live <code>{JSON.stringify(valueAtPath(comparison.after, path))?.slice(0, 300) ?? "—"}</code></div></li>)}</ul> : <p>No differences.</p>}
      </div>}
    </section>
    <div className="admin-savebar"><p role="status">{visualTextEditing ? "Editing text…" : message || draftStatus}</p><div className="cms-save-actions">
      {conflict && <button type="button" onClick={() => { if (window.confirm("Discard this unsaved draft and reload the server version?")) void loadContent(); }}>Reload server draft</button>}
      <button type="button" onClick={saveContent} disabled={busy || conflict || (!isDirty && !visualTextEditing)}>Save draft</button>
      <button className="admin-button" onClick={publishContent} disabled={busy || conflict}>{busy ? "Working…" : "Publish"}</button>
    </div></div>
    {pendingCrop && <PhotoCropDialog file={pendingCrop.file} area={pendingCrop.area} pageRatio={pendingCrop.ratio} onCancel={() => setPendingCrop(null)} onConfirm={(croppedFile) => { const { area, index, path, field } = pendingCrop; setPendingCrop(null); if (area === "logo" || area === "footerLogo") void saveLogo(croppedFile, area); else if (area === "pageImage") { if (path && field) void savePhoto(croppedFile, area, undefined, { path, field }); } else void savePhoto(croppedFile, area, index); }}/>}
    </section></main>;
}
