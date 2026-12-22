"use client";
/**
 * "Change photo" / "Remove photo" for the signed-in person's own profile photo (docs/contracts/profile-photos.sql).
 * JPG / PNG / WebP up to 5 MB; centre-cropped to a 512px square in the browser (canvas, no extra library) and saved as
 * JPEG. Live: a one-time private upload link from the server, then save. Localhost preview: memory only.
 */
import { useRef, useState } from "react";
import { toast } from "@/components/ui/toast";
import { refreshOwnPhoto, setPreviewOwnPhoto } from "@/lib/shared/own-photo";

const MAX_BYTES = 5 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp"];

async function squareJpeg(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("bad image"));
      i.src = url;
    });
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    if (!side) throw new Error("bad image");
    const out = Math.min(512, side);
    const canvas = document.createElement("canvas");
    canvas.width = out;
    canvas.height = out;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no canvas");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, out, out);
    ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, out, out);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
    if (!blob) throw new Error("no blob");
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function post(app: "admin" | "client", action: string, body: Record<string, unknown>) {
  const res = await fetch(`/api/${app}/profile-photo/${action}`, { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return ((await res.json().catch(() => null)) ?? {}) as Record<string, unknown>;
}

/** Upload the signed-in person's own photo (used by account setup right after it finishes). Throws on failure. */
export async function uploadOwnPhoto(app: "admin" | "client", file: File): Promise<void> {
  const blob = await squareJpeg(file);
  const begin = await post(app, "begin", { ext: "jpg" });
  if (begin.ok !== true || typeof begin.uploadUrl !== "string") throw new Error("begin");
  const put = await fetch(begin.uploadUrl, { method: "PUT", headers: { "Content-Type": "image/jpeg" }, body: blob });
  if (!put.ok) throw new Error("upload");
  const saved = await post(app, "save", { key: begin.key });
  if (saved.ok !== true) throw new Error("save");
  await refreshOwnPhoto(app);
}

export function ProfilePhotoControl({ app, live, hasPhoto }: { app: "admin" | "client"; live: boolean; hasPhoto: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const fail = (title: string, description = "Please try again.") => toast.add({ type: "error", title, description });

  async function choose(file: File | undefined) {
    if (!file) return;
    if (!TYPES.includes(file.type)) return fail("Choose a JPG, PNG or WebP picture");
    if (file.size > MAX_BYTES) return fail("That picture is over 5 MB", "Choose a smaller one.");
    setBusy(true);
    try {
      const blob = await squareJpeg(file);
      if (!live) {
        setPreviewOwnPhoto(app, URL.createObjectURL(blob));
        toast.add({ type: "success", title: "Photo updated", description: "Preview only: it is not saved." });
        return;
      }
      const begin = await post(app, "begin", { ext: "jpg" });
      if (begin.ok !== true || typeof begin.uploadUrl !== "string") return fail("Your photo could not be uploaded");
      const put = await fetch(begin.uploadUrl, { method: "PUT", headers: { "Content-Type": "image/jpeg" }, body: blob }).catch(() => null);
      if (!put?.ok) return fail("Your photo could not be uploaded", "Check your connection and try again.");
      const saved = await post(app, "save", { key: begin.key });
      if (saved.ok !== true) return fail("Your photo could not be saved");
      await refreshOwnPhoto(app);
      toast.add({ type: "success", title: "Photo updated", description: "It shows wherever your name appears." });
    } catch {
      fail("That picture could not be read", "Choose another JPG, PNG or WebP picture.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  async function remove() {
    setBusy(true);
    try {
      if (!live) {
        setPreviewOwnPhoto(app, null);
        return;
      }
      const r = await post(app, "remove", {});
      if (r.ok !== true) return fail("Your photo could not be removed");
      await refreshOwnPhoto(app);
      toast.add({ type: "success", title: "Photo removed" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-2 flex flex-wrap gap-2">
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => void choose(e.target.files?.[0])} />
      <button type="button" disabled={busy} onClick={() => input.current?.click()} className="ap-btn ap-btn-s ap-btn-sm">
        {busy ? "Saving..." : hasPhoto ? "Change photo" : "Add photo"}
      </button>
      {hasPhoto ? (
        <button type="button" disabled={busy} onClick={() => void remove()} className="ap-btn ap-btn-sm text-(--ap-rose)!">
          Remove photo
        </button>
      ) : null}
    </div>
  );
}
