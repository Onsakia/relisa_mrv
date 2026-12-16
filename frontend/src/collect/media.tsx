/** GPS capture and photos for the survey form: automatic GPS fixes, the camera, and on-device photo storage. */
import { useEffect, useRef, useState } from "react";
import { getPhoto, putPhoto } from "./store";
import type { Geo } from "./xform";

export const GPS_LIMIT = 10; // metres; the platform does not approve surveys at 10 m or worse

/** One GPS fix with the same settings as the field app: high accuracy, 15 s timeout, no cached position. */
export function captureGps(): Promise<Geo> {
  return new Promise((res, rej) => {
    if (!("geolocation" in navigator)) return rej(new Error("This browser has no GPS access."));
    if (!window.isSecureContext) return rej(new Error("GPS needs the page on https:// or localhost."));
    navigator.geolocation.getCurrentPosition(
      (p) => res({ lat: p.coords.latitude, lng: p.coords.longitude, alt: p.coords.altitude ?? null, acc: p.coords.accuracy ?? null, at: new Date(p.timestamp).toISOString() }),
      (e) => rej(new Error(e.code === 1 ? "Location permission was refused. Allow location for this site in the browser settings." :
        e.code === 3 ? "No GPS fix within 15 seconds. Move into the open and try again." : e.message || "Position unavailable.")),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  });
}

/** A quick position for geotagging a photo (accepts a fix up to a minute old). */
function quickPosition(): Promise<Geo | null> {
  return new Promise((res) => {
    if (!("geolocation" in navigator) || !window.isSecureContext) return res(null);
    navigator.geolocation.getCurrentPosition(
      (p) => res({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy }),
      () => res(null),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 },
    );
  });
}

/** Shrink to at most 1600 px on the long side, as JPEG, so photos sync on a weak connection. */
export async function shrink(file: Blob, max = 1600): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Could not process the photo."))), "image/jpeg", 0.85));
}

export const touchDevice = () => typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;

function useObjectUrl(key: string | null | undefined) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let u: string | null = null;
    let live = true;
    if (key?.startsWith("local:")) {
      getPhoto(key).then((p) => { if (p && live) { u = URL.createObjectURL(p.blob); setUrl(u); } });
    } else setUrl(null);
    return () => { live = false; if (u) URL.revokeObjectURL(u); };
  }, [key]);
  return url;
}

/** Webcam window for computers without a phone camera. */
function Webcam({ onShot, onClose }: { onShot: (b: Blob) => void; onClose: () => void }) {
  const v = useRef<HTMLVideoElement>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    let stream: MediaStream | null = null;
    if (!navigator.mediaDevices?.getUserMedia) { setErr("This browser cannot open the camera. Use Choose file instead."); return; }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 } }, audio: false })
      .then((s) => { stream = s; if (v.current) { v.current.srcObject = s; v.current.play().catch(() => undefined); } })
      .catch((e) => setErr(e?.name === "NotAllowedError" ? "Camera permission was refused. Allow the camera for this site, or use Choose file." :
        window.isSecureContext ? "No camera found. Use Choose file instead." : "The camera needs the page on https:// or localhost."));
    return () => stream?.getTracks().forEach((t) => t.stop());
  }, []);
  const snap = () => {
    const el = v.current;
    if (!el || !el.videoWidth) return;
    const c = document.createElement("canvas");
    c.width = el.videoWidth;
    c.height = el.videoHeight;
    c.getContext("2d")!.drawImage(el, 0, 0);
    c.toBlob((b) => b && onShot(b), "image/jpeg", 0.92);
  };
  return (
    <div className="camwrap" role="dialog" aria-label="Camera">
      <div className="cam">
        {err ? <p className="msg err">{err}</p> : <video ref={v} playsInline muted />}
        <div className="formbar">
          {!err && <button className="btn p" onClick={snap}>Capture</button>}
          <button className="btn" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

/**
 * Photo question. On phones and tablets "Take photo" opens the rear camera; on computers it opens the webcam.
 * The photo is shrunk, stamped with position and time, and kept on the device until the survey syncs.
 * Value: "local:<key>".
 */
export function PhotoInput({ value, onChange, instanceId, label }: { value: any; onChange: (v: string | null) => void; instanceId: string; label: string }) {
  const cam = useRef<HTMLInputElement>(null);
  const pick = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [webcam, setWebcam] = useState(false);
  const [meta, setMeta] = useState<{ lat?: number | null; lng?: number | null; takenAt?: string } | null>(null);
  const url = useObjectUrl(typeof value === "string" ? value : null);
  const remote = typeof value === "string" && value.startsWith("photo:");

  useEffect(() => {
    if (typeof value === "string" && value.startsWith("local:")) getPhoto(value).then((p) => p && setMeta(p));
    else setMeta(null);
  }, [value]);

  const save = async (file: Blob) => {
    setBusy(true);
    setErr("");
    try {
      const [blob, pos] = await Promise.all([shrink(file), quickPosition()]);
      const key = `local:${instanceId}:${Date.now()}:${Math.random().toString(36).slice(2, 7)}`;
      await putPhoto({ key, instanceId, blob, lat: pos?.lat, lng: pos?.lng, acc: pos?.acc, takenAt: new Date().toISOString() });
      onChange(key);
    } catch (e: any) {
      setErr(e?.message || "Could not save the photo.");
    } finally {
      setBusy(false);
    }
  };
  const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (f) save(f);
  };
  const take = () => (touchDevice() ? cam.current?.click() : setWebcam(true));

  return (
    <div className="photo">
      {url ? (
        <figure>
          <img src={url} alt={label} />
          <figcaption>
            {meta?.lat != null ? `${meta.lat.toFixed(6)}, ${meta.lng?.toFixed(6)}` : "No position"} · {meta?.takenAt ? new Date(meta.takenAt).toLocaleString() : ""}
          </figcaption>
        </figure>
      ) : remote ? <p className="sub">Photo stored on the server.</p> : null}
      <div className="formbar">
        <button type="button" className="btn p" disabled={busy} onClick={take}>{busy ? "Saving…" : url || remote ? "Retake" : "Take photo"}</button>
        <button type="button" className="btn" disabled={busy} onClick={() => pick.current?.click()}>Choose file</button>
        {(url || remote) && <button type="button" className="btn" onClick={() => onChange(null)}>Remove</button>}
      </div>
      <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={onFile} />
      <input ref={pick} type="file" accept="image/*" hidden onChange={onFile} />
      {err && <p className="msg err">{err}</p>}
      {webcam && <Webcam onClose={() => setWebcam(false)} onShot={(b) => { setWebcam(false); save(b); }} />}
    </div>
  );
}

/** Location question: "Capture GPS" fills latitude, longitude, altitude and accuracy; coordinates can also be typed. */
export function GeoInput({ value, onChange, onFix }: { value: Geo | null | undefined; onChange: (v: Geo | null) => void; onFix?: (g: Geo) => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [manual, setManual] = useState(false);
  const get = async () => {
    setBusy(true);
    setErr("");
    try {
      const g = await captureGps();
      onChange(g);
      onFix?.(g);
    } catch (e: any) {
      setErr(e.message);
      setManual(true);
    } finally {
      setBusy(false);
    }
  };
  const g = value && typeof value === "object" ? value : null;
  const bad = g?.acc != null && g.acc >= GPS_LIMIT;
  return (
    <div className="geo">
      {g ? (
        <div className={`gfix ${bad ? "bad" : ""}`}>
          <b>{bad ? "GPS captured: accuracy too low" : "GPS captured"}</b>
          <span>Lat {Number(g.lat).toFixed(6)} · Lng {Number(g.lng).toFixed(6)}</span>
          {g.alt != null && <span>Alt {Number(g.alt).toFixed(1)} m</span>}
          {g.acc != null && <span>Acc ± {Number(g.acc).toFixed(1)} m{bad ? ` (must be below ${GPS_LIMIT} m to approve)` : ""}</span>}
        </div>
      ) : null}
      <div className="formbar">
        <button type="button" className={`btn ${g ? "" : "p"}`} disabled={busy} onClick={get}>
          {busy ? "Getting GPS fix…" : g ? "Update" : "Capture GPS Location"}
        </button>
        <button type="button" className="btn" onClick={() => setManual(!manual)}>{manual ? "Hide coordinates" : "Type coordinates"}</button>
        {g && <button type="button" className="btn" onClick={() => onChange(null)}>Clear</button>}
      </div>
      {manual && (
        <span className="gps">
          <input type="number" step="any" placeholder="Latitude" aria-label="Latitude" value={g?.lat ?? ""}
            onChange={(e) => onChange(e.target.value === "" ? null : { ...(g || { lng: 0 }), lat: Number(e.target.value), acc: g?.acc ?? null } as Geo)} />
          <input type="number" step="any" placeholder="Longitude" aria-label="Longitude" value={g?.lng ?? ""}
            onChange={(e) => onChange(e.target.value === "" ? null : { ...(g || { lat: 0 }), lng: Number(e.target.value), acc: g?.acc ?? null } as Geo)} />
          <input type="number" step="any" placeholder="Accuracy (m)" aria-label="Accuracy in metres" value={g?.acc ?? ""}
            onChange={(e) => g && onChange({ ...g, acc: e.target.value === "" ? null : Number(e.target.value) })} />
        </span>
      )}
      {err && <p className="msg err">{err}</p>}
    </div>
  );
}
