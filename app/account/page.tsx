"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { onAuthStateChanged, signOut, sendPasswordResetEmail } from "firebase/auth";
import { getClientAuth } from "@/lib/firebaseClient";
import { authedFetch } from "@/lib/clientApi";
import { PageLoader } from "@/components/PageLoader";
import { SiteFooter } from "@/components/SiteFooter";
import { ConfirmBar } from "@/components/ConfirmBar";
import { effectivePlan, getPlan, type PlanId } from "@/lib/plans";
import { whatsappLink } from "@/lib/contact";
import { LogoButton, UpgradeButton } from "@/components/dashboard/shared";
import { parseLatLng } from "@/lib/geo";

// Read an image file and downscale to a small PNG data URL (keeps uploads tiny).
function fileToPng(file: File, max = 480): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(max / img.width, max / img.height, 1);
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      URL.revokeObjectURL(url);
      if (!ctx) return reject(new Error("no canvas"));
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL("image/png"));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("bad image"));
    };
    img.src = url;
  });
}

function fmtDate(ts?: number | null): string {
  if (!ts) return "—";
  try {
    return new Date(ts).toLocaleDateString("es-ES", { day: "2-digit", month: "long", year: "numeric" });
  } catch {
    return "—";
  }
}

export default function AccountPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"cuenta" | "negocio" | "cajeros">("cuenta");
  const [role, setRole] = useState<"owner" | "cajero">("owner");
  const [cajeroName, setCajeroName] = useState("");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [hasBusiness, setHasBusiness] = useState(false);
  const [savingName, setSavingName] = useState(false);
  const [logo, setLogo] = useState<string | null>(null);
  const [description, setDescription] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [shopLocation, setShopLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [locationInput, setLocationInput] = useState("");
  const [locating, setLocating] = useState(false);
  const [savingLocation, setSavingLocation] = useState(false);
  const [emailsOn, setEmailsOn] = useState(true);
  const [plan, setPlan] = useState<PlanId | undefined>(undefined);
  const [planExpiresAt, setPlanExpiresAt] = useState<number | null>(null);
  const [resetting, setResetting] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [confirmText, setConfirmText] = useState("");
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(getClientAuth(), async (u) => {
      setReady(true);
      if (!u) {
        router.replace("/login");
        return;
      }
      setEmail(u.email || "");
      try {
        const res = await authedFetch("/api/business/me");
        const json = await res.json();
        if (res.ok && json.role === "cajero") {
          setRole("cajero");
          setCajeroName(json.staffName || "");
          setLoading(false);
          return;
        }
        if (res.ok && json.business) {
          setHasBusiness(true);
          setName(json.business.name || "");
          setDescription(json.business.description || "");
          setLogo(json.business.logoPng ? `data:image/png;base64,${json.business.logoPng}` : null);
          setShopLocation(json.business.shopLocation ?? null);
          setEmailsOn(json.business.ownerEmailsOff !== true);
          setPlan(json.business.plan);
          setPlanExpiresAt(json.business.planExpiresAt ?? null);
        }
      } catch {}
      setLoading(false);
    });
    return () => unsub();
  }, [router]);

  async function saveName() {
    if (!name.trim()) return setErr("Ingresa un nombre.");
    setErr("");
    setMsg("");
    setSavingName(true);
    const res = await authedFetch("/api/business/setup", {
      method: "POST",
      body: JSON.stringify({ businessName: name.trim() }),
    });
    const json = await res.json();
    setSavingName(false);
    if (!res.ok) return setErr(json.error || "No se pudo guardar.");
    setHasBusiness(true);
    setMsg("Guardado.");
  }

  async function onPickLogo(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setLogo(await fileToPng(file));
    } catch {
      setErr("No se pudo procesar la imagen.");
    }
  }

  async function saveProfile() {
    setErr("");
    setMsg("");
    setSavingProfile(true);
    const res = await authedFetch("/api/business/profile", {
      method: "POST",
      body: JSON.stringify({ logo: logo ?? "", description: description.trim() }),
    });
    const json = await res.json();
    setSavingProfile(false);
    if (!res.ok) return setErr(json.error || "No se pudo guardar.");
    setMsg("Guardado.");
  }

  async function saveLocation(loc: { lat: number; lng: number } | null) {
    setErr("");
    setMsg("");
    setSavingLocation(true);
    const res = await authedFetch("/api/business/profile", { method: "POST", body: JSON.stringify({ shopLocation: loc }) });
    const json = await res.json().catch(() => ({}));
    setSavingLocation(false);
    if (!res.ok) return setErr(json.error || "No se pudo guardar la ubicación.");
    setShopLocation(loc);
    setLocationInput("");
    setMsg(loc ? "Ubicación guardada. Las tarjetas de tus caseros se actualizan solas." : "Ubicación quitada.");
  }

  function useCurrentLocation() {
    if (!navigator.geolocation) return setErr("Tu navegador no permite obtener la ubicación.");
    setErr("");
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        saveLocation({ lat: Number(pos.coords.latitude.toFixed(6)), lng: Number(pos.coords.longitude.toFixed(6)) });
      },
      () => {
        setLocating(false);
        setErr("No pudimos obtener tu ubicación. Revisa el permiso de ubicación o pega un enlace de Google Maps.");
      },
      { enableHighAccuracy: true, timeout: 15000 }
    );
  }

  async function toggleEmails(on: boolean) {
    setErr("");
    setMsg("");
    setEmailsOn(on);
    const res = await authedFetch("/api/business/profile", { method: "POST", body: JSON.stringify({ ownerEmailsOff: !on }) });
    if (!res.ok) {
      setEmailsOn(!on);
      return setErr("No se pudo guardar tu preferencia de correos.");
    }
    setMsg(on ? "Recibirás consejos y tu resumen semanal." : "Ya no te enviaremos consejos ni el resumen semanal.");
  }

  function saveTypedLocation() {
    const loc = parseLatLng(locationInput);
    if (!loc) {
      return setErr(
        "No encontramos coordenadas. Abre tu local en Google Maps en la computadora y copia el enlace completo de la barra de direcciones, o escribe las coordenadas (ej: -17.7833, -63.1821)."
      );
    }
    saveLocation(loc);
  }

  async function resetPassword() {
    setErr("");
    setMsg("");
    setResetting(true);
    try {
      await sendPasswordResetEmail(getClientAuth(), email);
      setMsg("Te enviamos un correo para restablecer tu contraseña.");
    } catch {
      setErr("No se pudo enviar el correo de restablecimiento.");
    } finally {
      setResetting(false);
    }
  }

  async function deleteAccount() {
    setErr("");
    setDeleting(true);
    const res = await authedFetch("/api/account", { method: "DELETE", body: JSON.stringify({ confirm: confirmText }) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setDeleting(false);
      return setErr(json.error || "No se pudo eliminar la cuenta.");
    }
    await signOut(getClientAuth());
    router.replace("/");
  }

  if (!ready || loading) {
    return <PageLoader />;
  }

  const eff = effectivePlan({ plan, planExpiresAt });
  const storedPaid = plan === "cafe" || plan === "negocio";
  const expired = storedPaid && planExpiresAt != null && planExpiresAt < Date.now();
  const planNote = expired
    ? `Tu plan ${getPlan(plan).label} venció el ${fmtDate(planExpiresAt)}. Ahora estás en Gratis.`
    : storedPaid
      ? planExpiresAt
        ? `Tu plan vence el ${fmtDate(planExpiresAt)}.`
        : "Plan activo, sin fecha de vencimiento."
      : "Plan gratuito — hasta 50 caseros.";

  return (
    <div className="container">
      <div className="row spread" style={{ marginBottom: 20 }}>
        <Link href="/dashboard" className="btn btn-sm btn-ghost" style={{ width: "auto" }}>
          ← Volver
        </Link>
        <button
          className="btn btn-sm btn-ghost"
          style={{ width: "auto" }}
          onClick={async () => {
            await signOut(getClientAuth());
            router.replace("/login");
          }}
        >
          Salir
        </button>
      </div>

      <h1 style={{ fontSize: 24 }}>Mi cuenta</h1>

      {role === "cajero" ? (
        <CajeroAccount email={email} initialName={cajeroName} />
      ) : (
        <>
      {err && <div className="error-box">{err}</div>}
      {msg && <div className="success-box">{msg}</div>}

      <div className="tabs mt">
        <button
          className={`tab${tab === "cuenta" ? " active" : ""}`}
          onClick={() => {
            setErr("");
            setMsg("");
            setTab("cuenta");
          }}
        >
          Cuenta
        </button>
        <button
          className={`tab${tab === "negocio" ? " active" : ""}`}
          onClick={() => {
            setErr("");
            setMsg("");
            setTab("negocio");
          }}
        >
          Negocio
        </button>
        <button
          className={`tab${tab === "cajeros" ? " active" : ""}`}
          onClick={() => {
            setErr("");
            setMsg("");
            setTab("cajeros");
          }}
        >
          Cajeros
        </button>
      </div>

      {tab === "cajeros" ? (
        <CajeroManager max={eff.maxCashiers} />
      ) : tab === "cuenta" ? (
        <>
          <div className="card mt">
            <div className="field">
              <label>Correo</label>
              <input className="input" value={email} readOnly style={{ opacity: 0.7 }} />
            </div>
          </div>

          <div className="card mt">
            <h3 style={{ fontSize: 18, marginTop: 0, marginBottom: 8 }}>Tu plan</h3>
            <div className="row" style={{ width: "auto", gap: 8, alignItems: "center" }}>
              <span className={`plan-badge plan-${eff.id}`}>{eff.label}</span>
              {expired && <span style={{ fontSize: 12, fontWeight: 700, color: "#c62828" }}>vencido</span>}
            </div>
            <p className="muted" style={{ fontSize: 13, margin: "10px 0 0" }}>{planNote}</p>
            <p className="muted" style={{ fontSize: 13, margin: "8px 0 0" }}>
              Los planes se activan y renuevan por WhatsApp.
            </p>
            <a
              className="btn btn-primary mt"
              style={{ width: "auto" }}
              href={whatsappLink(`Hola, quiero ${storedPaid ? "renovar o cambiar" : "mejorar"} mi plan de SoyCasero. Mi cuenta: ${email}`)}
              target="_blank"
              rel="noreferrer"
            >
              {storedPaid ? "Renovar o cambiar plan" : "Mejorar mi plan"}
            </a>
          </div>

          <div className="card mt">
            <h3 style={{ fontSize: 18, marginTop: 0, marginBottom: 6 }}>Contraseña</h3>
            <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>
              Te enviaremos un enlace a <strong>{email}</strong> para crear una contraseña nueva.
            </p>
            <button className="btn btn-outline" style={{ width: "auto" }} onClick={resetPassword} disabled={resetting}>
              {resetting ? "Enviando…" : "Restablecer contraseña"}
            </button>
          </div>

          <div className="card mt" style={{ borderColor: "#f3c0bd" }}>
            <h3 style={{ fontSize: 18, color: "#c62828", marginBottom: 6 }}>Eliminar cuenta</h3>
            <p className="muted" style={{ marginTop: 0 }}>
              Borra tu negocio, tus tarjetas, tus membresías, tus cajeros y tu cuenta. Las tarjetas de tus caseros
              y socios quedan finalizadas (en gris) y sus datos personales se borran. Esta acción no se puede deshacer.
            </p>
            <div className="field">
              <label>
                Escribe <strong>ELIMINAR</strong> para confirmar
              </label>
              <input className="input" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} placeholder="ELIMINAR" />
            </div>
            <button
              className="btn"
              style={{ background: "#c62828", color: "#fff" }}
              disabled={deleting || confirmText.trim().toUpperCase() !== "ELIMINAR"}
              onClick={deleteAccount}
            >
              {deleting ? "Eliminando…" : "Eliminar mi cuenta"}
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="card mt">
            <div className="field">
              <label>Nombre del negocio</label>
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej: Café Central" />
            </div>
            <button className="btn btn-primary" onClick={saveName} disabled={savingName}>
              {savingName ? "Guardando…" : hasBusiness ? "Guardar cambios" : "Crear negocio"}
            </button>
          </div>

          <div className="card mt">
            <h3 style={{ fontSize: 18, marginTop: 0 }}>Logo y descripción</h3>
            <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>
              Aparecen en las tarjetas y notificaciones de tus caseros. Si una tarjeta tiene su propio logo, ese tiene prioridad.
            </p>
            <div className="field">
              <label>Logo del negocio</label>
              {logo && (
                <div className="row" style={{ alignItems: "center", gap: 10, marginBottom: 8 }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={logo} alt="logo" style={{ maxHeight: 56, maxWidth: 180, objectFit: "contain", background: "#f0f0f0", borderRadius: 8, padding: 4 }} />
                  <button type="button" className="btn btn-sm btn-ghost" style={{ width: "auto" }} onClick={() => setLogo(null)}>
                    Quitar
                  </button>
                </div>
              )}
              <LogoButton hasLogo={!!logo} onChange={onPickLogo} />
            </div>
            <div className="field">
              <label>Descripción</label>
              <textarea
                className="input"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ej: Café de especialidad en el centro. Tostado propio."
                maxLength={240}
              />
            </div>
            <button className="btn btn-primary" onClick={saveProfile} disabled={savingProfile || !hasBusiness}>
              {savingProfile ? "Guardando…" : "Guardar logo y descripción"}
            </button>
          </div>

          <div className="card mt">
            <h3 style={{ fontSize: 18, marginTop: 0 }}>Ubicación del local</h3>
            <p className="muted" style={{ marginTop: 0, fontSize: 13, lineHeight: 1.45 }}>
              Cuando un casero con iPhone pasa cerca de tu local, su tarjeta aparece en la pantalla de bloqueo con un recordatorio
              como «Te faltan 2 sellos para tu premio». Funciona en todos los planes.
            </p>
            {shopLocation ? (
              <div className="row" style={{ gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 12 }}>
                <span style={{ fontWeight: 600 }}>
                  📍 {shopLocation.lat.toFixed(5)}, {shopLocation.lng.toFixed(5)}
                </span>
                <a
                  className="btn btn-sm btn-outline"
                  style={{ width: "auto" }}
                  href={`https://www.google.com/maps?q=${shopLocation.lat},${shopLocation.lng}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Ver en el mapa
                </a>
                <button className="btn btn-sm btn-ghost" style={{ width: "auto" }} onClick={() => saveLocation(null)} disabled={savingLocation}>
                  Quitar
                </button>
              </div>
            ) : (
              <p className="muted" style={{ fontSize: 13 }}>Aún no configuraste la ubicación.</p>
            )}
            <button className="btn btn-primary" onClick={useCurrentLocation} disabled={locating || savingLocation || !hasBusiness}>
              {locating ? "Buscando ubicación…" : "📍 Usar mi ubicación actual"}
            </button>
            <p className="muted" style={{ fontSize: 12, marginTop: 6, lineHeight: 1.45 }}>
              Hazlo estando dentro de tu local. O pega un enlace de Google Maps o las coordenadas:
            </p>
            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
              <input
                className="input"
                style={{ flex: "1 1 220px" }}
                value={locationInput}
                onChange={(e) => setLocationInput(e.target.value)}
                placeholder="https://www.google.com/maps/… o -17.7833, -63.1821"
              />
              <button
                className="btn btn-outline"
                style={{ width: "auto" }}
                onClick={saveTypedLocation}
                disabled={!locationInput.trim() || savingLocation || !hasBusiness}
              >
                Guardar
              </button>
            </div>
          </div>

          <div className="card mt">
            <h3 style={{ fontSize: 18, marginTop: 0 }}>Correos</h3>
            <label style={{ display: "flex", gap: 9, alignItems: "flex-start", cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={emailsOn}
                onChange={(e) => toggleEmails(e.target.checked)}
                disabled={!hasBusiness}
                style={{ marginTop: 3, width: 18, height: 18, flex: "0 0 auto" }}
              />
              <span style={{ fontSize: 14, lineHeight: 1.45 }}>
                Recibir consejos para arrancar y un resumen semanal de tu negocio (los lunes)
              </span>
            </label>
          </div>
        </>
      )}
        </>
      )}

      <SiteFooter />
    </div>
  );
}

/* ---------- A cajero's own account: change name + reset password ---------- */
function CajeroAccount({ email, initialName }: { email: string; initialName: string }) {
  const [name, setName] = useState(initialName);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  async function saveName() {
    if (!name.trim()) return setErr("Ingresa tu nombre.");
    setErr("");
    setMsg("");
    setSaving(true);
    const res = await authedFetch("/api/staff", { method: "PATCH", body: JSON.stringify({ name: name.trim() }) });
    setSaving(false);
    if (!res.ok) return setErr("No se pudo guardar.");
    setMsg("Guardado.");
  }

  async function resetPassword() {
    setErr("");
    setMsg("");
    setResetting(true);
    try {
      await sendPasswordResetEmail(getClientAuth(), email);
      setMsg("Te enviamos un correo para restablecer tu contraseña.");
    } catch {
      setErr("No se pudo enviar el correo.");
    } finally {
      setResetting(false);
    }
  }

  return (
    <>
      {err && <div className="error-box mt">{err}</div>}
      {msg && <div className="success-box mt">{msg}</div>}
      <div className="card mt">
        <div className="field">
          <label>Correo</label>
          <input className="input" value={email} readOnly style={{ opacity: 0.7 }} />
        </div>
        <div className="field">
          <label>Tu nombre</label>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Tu nombre" />
        </div>
        <button className="btn btn-primary" onClick={saveName} disabled={saving}>
          {saving ? "Guardando…" : "Guardar"}
        </button>
      </div>

      <div className="card mt">
        <h3 style={{ fontSize: 18, marginTop: 0, marginBottom: 6 }}>Contraseña</h3>
        <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>
          Te enviaremos un enlace a <strong>{email}</strong> para crear una contraseña nueva.
        </p>
        <button className="btn btn-outline" style={{ width: "auto" }} onClick={resetPassword} disabled={resetting}>
          {resetting ? "Enviando…" : "Restablecer contraseña"}
        </button>
      </div>
    </>
  );
}

/* ---------- Cajeros (cashiers): stamp-only logins, owner-managed ---------- */
function CajeroManager({ max }: { max: number }) {
  const [list, setList] = useState<{ uid: string; name: string; email: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [confirmDel, setConfirmDel] = useState<{ uid: string; name: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await authedFetch("/api/staff");
      const json = await res.json().catch(() => ({} as { staff?: typeof list; error?: string }));
      if (res.ok) setList(json.staff || []);
      else setErr(json.error || `No se pudieron cargar los cajeros (${res.status}).`);
    } catch {
      setErr("No se pudo conectar. Revisa tu conexión.");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  async function add() {
    setErr("");
    setMsg("");
    if (!name.trim() || !email.trim() || password.length < 6) return setErr("Completa nombre, correo y contraseña (mín. 6 caracteres).");
    setBusy(true);
    const res = await authedFetch("/api/staff", { method: "POST", body: JSON.stringify({ name: name.trim(), email: email.trim(), password }) });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) return setErr(json.error || "No se pudo crear el cajero.");
    setName("");
    setEmail("");
    setPassword("");
    setMsg("Cajero agregado.");
    load();
  }

  async function remove(uid: string) {
    setErr("");
    setMsg("");
    setBusy(true);
    setConfirmDel(null);
    try {
      const res = await authedFetch("/api/staff", { method: "DELETE", body: JSON.stringify({ uid }) });
      if (!res.ok) {
        const json = await res.json().catch(() => ({} as { error?: string }));
        setErr(json.error || `No se pudo quitar al cajero (${res.status}).`);
        return;
      }
      load();
    } catch {
      setErr("No se pudo conectar. Revisa tu conexión e inténtalo de nuevo.");
    } finally {
      setBusy(false);
    }
  }

  if (max <= 0) {
    return (
      <div className="card mt">
        <h3 style={{ fontSize: 18, marginTop: 0 }}>Cajeros</h3>
        <p className="muted" style={{ marginTop: 0 }}>Cajeros que solo pueden sumar sellos, sin acceso al resto de tu información.</p>
        <div
          style={{
            background: "var(--bg-soft)",
            border: "2px dashed var(--border)",
            borderRadius: 12,
            padding: "16px 18px",
            color: "var(--text-secondary)",
            fontWeight: 700,
            textAlign: "center",
          }}
        >
          🔒 Mejora al plan Negocio para agregar cajeros.
          <div>
            <UpgradeButton text="Hola, quiero el plan Negocio de SoyCasero para agregar cajeros." />
          </div>
        </div>
      </div>
    );
  }

  const full = list.length >= max;
  return (
    <div className="card mt">
      <h3 style={{ fontSize: 18, marginTop: 0 }}>
        Cajeros ({list.length}/{max})
      </h3>
      <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>
        Un cajero inicia sesión con su correo y solo puede sumar sellos — no ve tus caseros, no edita tarjetas ni envía mensajes.
      </p>
      {err && <div className="error-box">{err}</div>}
      {msg && <div className="success-box">{msg}</div>}
      {confirmDel && (
        <div style={{ marginBottom: 12 }}>
          <ConfirmBar
            message={`¿Quitar al cajero ${confirmDel.name}? Ya no podrá iniciar sesión.`}
            confirmLabel="Sí, quitar"
            onConfirm={() => remove(confirmDel.uid)}
            onCancel={() => setConfirmDel(null)}
            busy={busy}
          />
        </div>
      )}

      {loading ? (
        <p className="muted">Cargando…</p>
      ) : list.length === 0 ? (
        <p className="muted">Aún no tienes cajeros.</p>
      ) : (
        <ul style={{ listStyle: "none", padding: 0, margin: "0 0 12px", display: "flex", flexDirection: "column", gap: 8 }}>
          {list.map((s) => (
            <li key={s.uid} className="cust-row">
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600 }}>{s.name}</div>
                <div className="muted" style={{ fontSize: 13 }}>{s.email}</div>
              </div>
              <button className="btn btn-sm" style={{ width: "auto", background: "#fdecea", color: "#c62828" }} disabled={busy} onClick={() => setConfirmDel({ uid: s.uid, name: s.name })}>
                Quitar
              </button>
            </li>
          ))}
        </ul>
      )}

      {full ? (
        <p className="muted" style={{ fontSize: 13, marginBottom: 0 }}>Alcanzaste el máximo de {max} cajeros.</p>
      ) : (
        <div style={{ borderTop: "1px solid var(--border)", paddingTop: 14 }}>
          <div className="field">
            <label>Nombre del cajero</label>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej: María" />
          </div>
          <div className="field">
            <label>Correo</label>
            <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="cajero@correo.com" />
          </div>
          <div className="field">
            <label>Contraseña</label>
            <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Mínimo 6 caracteres" />
          </div>
          <button className="btn btn-primary" onClick={add} disabled={busy}>
            {busy ? "Agregando…" : "Agregar cajero"}
          </button>
        </div>
      )}
    </div>
  );
}
