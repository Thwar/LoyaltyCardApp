"use client";
import { useState } from "react";
import { Lock } from "lucide-react";
import { authedFetch } from "@/lib/clientApi";
import { CardPreview } from "@/components/CardPreview";
import { DEFAULT_COUNTRY_CODE, PhoneField } from "@/components/PhoneField";
import { SetupHelp } from "@/components/SetupHelp";
import { LogoButton, normalizeHex, fileToResizedPng } from "@/components/dashboard/shared";
import { CARD_COLOR_CHOICES, CARD_DEFAULTS, COOLDOWN_CHOICES } from "@/lib/theme";
import { ALMOST_AFTER_DAYS, COME_BACK_AFTER_DAYS, DEFAULT_MISS_YOU_DAYS, MISS_YOU_CHOICES } from "@/lib/reminderRules";
import { BIRTHDAY_STAMP_CHOICES, birthdayStamps } from "@/lib/birthdayRules";
import { STAMP_SHAPES, STAMP_ICONS } from "@/lib/stampShapes";
import { NOTIF_DEFAULTS } from "@/lib/notifications";
import type { BarcodeType, LoyaltyCard, StampShape } from "@/lib/types";
import type { PlanInfo } from "@/lib/plans";

/* First-run business setup, and the create/edit form for a stamp card.
   Split out of app/dashboard/page.tsx. */

/* ---------- First-run: set up the business ---------- */
export function BusinessSetupForm({ onSaved }: { onSaved: () => void }) {
  const [name, setName] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [countryCode, setCountryCode] = useState(DEFAULT_COUNTRY_CODE);
  const [phone, setPhone] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  async function save() {
    if (!ownerName.trim()) return setErr("Ingresa tu nombre completo.");
    if (!name.trim()) return setErr("Ingresa el nombre de tu negocio.");
    if (!phone.trim()) return setErr("Ingresa tu número de celular.");
    setErr("");
    setSaving(true);
    try {
      const res = await authedFetch("/api/business/setup", {
        method: "POST",
        body: JSON.stringify({ businessName: name.trim(), ownerName: ownerName.trim(), ownerPhone: `${countryCode} ${phone.trim()}` }),
      });
      if (!res.ok) throw new Error(`setup ${res.status}`);
      onSaved();
    } catch {
      setErr("No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <h1 style={{ fontSize: 24 }}>Configura tu negocio</h1>
      <p className="muted" style={{ marginBottom: 18 }}>
        Tu cuenta ya está creada. Solo faltan estos datos.
      </p>
      {err && <div className="error-box">{err}</div>}
      <div className="card">
        <div className="field">
          <label>Nombre completo</label>
          <input className="input" value={ownerName} onChange={(e) => setOwnerName(e.target.value)} placeholder="Ej: Rubén Pérez" />
        </div>
        <div className="field">
          <label>Nombre del negocio</label>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej: Café Central" />
        </div>
        <PhoneField countryCode={countryCode} onCountryCode={setCountryCode} phone={phone} onPhone={setPhone} />
        <button className="btn btn-primary mt" onClick={save} disabled={saving}>
          {saving ? "Guardando…" : "Continuar"}
        </button>
      </div>
      <SetupHelp />
    </div>
  );
}

/* ---------- Create / edit the stamp card ---------- */
export function CardForm({ existing, businessName, planInfo, onSaved }: { existing?: LoyaltyCard; businessName?: string; planInfo: PlanInfo; onSaved: () => void }) {
  const [totalSlots, setTotalSlots] = useState(existing?.totalSlots ?? CARD_DEFAULTS.DEFAULT_SLOTS);
  const [rewardDescription, setRewardDescription] = useState(existing?.rewardDescription ?? CARD_DEFAULTS.DEFAULT_REWARD);
  const [welcomeMessage, setWelcomeMessage] = useState(
    existing?.welcomeMessage ?? `¡Bienvenido a ${existing?.businessName || businessName || "nuestro club"}! 🎉 Colecciona sellos y gana tu recompensa.`,
  );
  const [cardColor, setCardColor] = useState(existing?.cardColor ?? CARD_COLOR_CHOICES[0]);
  const [textColor, setTextColor] = useState(existing?.textColor ?? "#FFFFFF");
  const [stampShape, setStampShape] = useState<StampShape>(existing?.stampShape ?? "circle");
  const [barcodeType, setBarcodeType] = useState<BarcodeType>(existing?.barcodeType ?? "pdf417");
  const [logo, setLogo] = useState<string | null>(existing?.logoPng ? `data:image/png;base64,${existing.logoPng}` : null);
  const [stampMessage, setStampMessage] = useState(existing?.stampMessage || NOTIF_DEFAULTS.stamp);
  const [completeMessage, setCompleteMessage] = useState(existing?.completeMessage || NOTIF_DEFAULTS.complete);
  const [redeemMessage, setRedeemMessage] = useState(existing?.redeemMessage || NOTIF_DEFAULTS.redeem);
  const [almostMessage, setAlmostMessage] = useState(existing?.almostMessage || NOTIF_DEFAULTS.almost);
  const [missYouMessage, setMissYouMessage] = useState(existing?.missYouMessage || NOTIF_DEFAULTS.missYou);
  const [autoReminders, setAutoReminders] = useState(existing?.autoReminders !== false);
  const [missYouDays, setMissYouDays] = useState(existing?.missYouDays ?? DEFAULT_MISS_YOU_DAYS);
  // Existing cards saved before the cooldown existed keep "no wait"; new cards start at 1 h.
  const [stampCooldownHours, setStampCooldownHours] = useState(
    existing ? existing.stampCooldownHours ?? 0 : CARD_DEFAULTS.DEFAULT_COOLDOWN_HOURS,
  );
  const [referralsEnabled, setReferralsEnabled] = useState(existing?.referralsEnabled !== false);
  const [birthdayGift, setBirthdayGift] = useState(existing?.birthdayGift !== false);
  const [giftStamps, setGiftStamps] = useState(birthdayStamps(existing || {}));
  const [formTab, setFormTab] = useState<"tarjeta" | "notificaciones">("tarjeta");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  async function save() {
    setErr("");
    setSaving(true);
    const res = await authedFetch("/api/business/card", {
      method: "POST",
      body: JSON.stringify({
        cardId: existing?.id,
        totalSlots,
        rewardDescription: rewardDescription.trim(),
        welcomeMessage: welcomeMessage.trim(),
        stampMessage: stampMessage.trim(),
        completeMessage: completeMessage.trim(),
        redeemMessage: redeemMessage.trim(),
        almostMessage: almostMessage.trim(),
        missYouMessage: missYouMessage.trim(),
        autoReminders,
        missYouDays,
        stampCooldownHours,
        referralsEnabled,
        birthdayGift,
        birthdayStamps: giftStamps,
        cardColor,
        textColor,
        stampShape,
        barcodeType,
        logo,
      }),
    });
    const json = await res.json();
    setSaving(false);
    if (!res.ok) return setErr(json.error || "No se pudo guardar.");
    onSaved();
  }

  async function onPickLogo(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setLogo(await fileToResizedPng(file));
    } catch {
      setErr("No se pudo procesar la imagen.");
    }
  }

  return (
    <div>
      <h1 style={{ fontSize: 24 }}>{existing ? "Editar tu tarjeta" : "Crea tu tarjeta de sellos"}</h1>
      <p className="muted" style={{ marginBottom: 18 }}>
        Así verán tus caseros la tarjeta en su wallet.
      </p>

      {err && <div className="error-box">{err}</div>}

      <div className="card-editor">
        <div className="card-editor-preview">
          <CardPreview
            businessName={existing?.businessName || businessName || "Tu negocio"}
            totalSlots={totalSlots}
            currentStamps={Math.min(2, totalSlots)}
            rewardDescription={rewardDescription || "Tu recompensa"}
            cardColor={cardColor}
            textColor={textColor}
            stampShape={stampShape}
            logoUrl={logo || undefined}
            showBarcode
            barcodeType={barcodeType}
          />
        </div>

        <div>
          <div className="tabs">
            <button className={`tab${formTab === "tarjeta" ? " active" : ""}`} onClick={() => setFormTab("tarjeta")}>
              Tarjeta
            </button>
            <button className={`tab${formTab === "notificaciones" ? " active" : ""}`} onClick={() => setFormTab("notificaciones")}>
              Notificaciones
            </button>
          </div>

          <div className="card">
            {formTab === "tarjeta" ? (
              <>
                <div className="field">
                  <label>¿Cuántos sellos para ganar la recompensa?</label>
                  <select className="input" value={totalSlots} onChange={(e) => setTotalSlots(Number(e.target.value))}>
                    {Array.from({ length: CARD_DEFAULTS.MAX_SLOTS - CARD_DEFAULTS.MIN_SLOTS + 1 }).map((_, i) => {
                      const v = CARD_DEFAULTS.MIN_SLOTS + i;
                      return (
                        <option key={v} value={v}>
                          {v} sellos
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div className="field">
                  <label>Recompensa</label>
                  <input className="input" value={rewardDescription} onChange={(e) => setRewardDescription(e.target.value)} placeholder="Ej: Un café gratis" />
                </div>

                {planInfo.paid && (
                  <div className="field">
                    <label>Forma del sello</label>
                    <select className="input" value={stampShape} onChange={(e) => setStampShape(e.target.value as StampShape)}>
                      <optgroup label="Formas">
                        {STAMP_SHAPES.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.label}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="Íconos">
                        {STAMP_ICONS.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.label}
                          </option>
                        ))}
                      </optgroup>
                    </select>
                  </div>
                )}

                <div className="field">
                  <label>Color de la tarjeta</label>
                  <div className="row" style={{ flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                    {CARD_COLOR_CHOICES.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setCardColor(c)}
                        aria-label={c}
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: "50%",
                          background: c,
                          border: cardColor.toLowerCase() === c.toLowerCase() ? "3px solid #2c3e50" : "3px solid transparent",
                          cursor: "pointer",
                        }}
                      />
                    ))}
                    <input
                      type="color"
                      value={normalizeHex(cardColor, "#E53935")}
                      onChange={(e) => setCardColor(e.target.value)}
                      aria-label="Selector de color de la tarjeta"
                      style={{ width: 42, height: 36, padding: 0, border: "none", background: "none", cursor: "pointer" }}
                    />
                    <input className="input" style={{ maxWidth: 110 }} value={cardColor} onChange={(e) => setCardColor(e.target.value)} placeholder="#E53935" />
                  </div>
                </div>

                <div className="field">
                  <label>Color del texto</label>
                  <div className="row" style={{ flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                    {["#FFFFFF", "#000000"].map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setTextColor(c)}
                        aria-label={c}
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: "50%",
                          background: c,
                          border: textColor.toLowerCase() === c.toLowerCase() ? "3px solid #2c3e50" : "1px solid #ccc",
                          cursor: "pointer",
                        }}
                      />
                    ))}
                    <input
                      type="color"
                      value={normalizeHex(textColor, "#FFFFFF")}
                      onChange={(e) => setTextColor(e.target.value)}
                      aria-label="Selector de color del texto"
                      style={{ width: 42, height: 36, padding: 0, border: "none", background: "none", cursor: "pointer" }}
                    />
                    <input className="input" style={{ maxWidth: 110 }} value={textColor} onChange={(e) => setTextColor(e.target.value)} placeholder="#FFFFFF" />
                  </div>
                </div>

                <div className="field">
                  <label>Logo (opcional)</label>
                  {logo && (
                    <div className="row" style={{ alignItems: "center", gap: 10, marginBottom: 8 }}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={logo} alt="logo" style={{ maxHeight: 44, maxWidth: 160, objectFit: "contain", background: "#f0f0f0", borderRadius: 8, padding: 4 }} />
                      <button type="button" className="btn btn-sm btn-ghost" style={{ width: "auto" }} onClick={() => setLogo(null)}>
                        Quitar
                      </button>
                    </div>
                  )}
                  <LogoButton hasLogo={!!logo} onChange={onPickLogo} />
                  <p className="muted" style={{ fontSize: 12, marginTop: 6, lineHeight: 1.45 }}>
                    Se mostrará en lugar del nombre del negocio. Para que se vea bien, usa un logo <strong>horizontal</strong> (apaisado), PNG con fondo transparente, ~480 × 150 px (proporción ~3:1). En
                    Apple Wallet el logo va en una franja pequeña arriba (máx. 160 × 50 pt), así que las imágenes cuadradas se verán chicas.
                  </p>
                </div>

                <details className="more-options">
                  <summary>
                    <span>
                      Más opciones
                      <span className="muted">Invitaciones, cumpleaños, espera entre sellos y código</span>
                    </span>
                  </summary>
                  <div className="field">
                    <label>Espera entre sellos</label>
                    <select className="input" value={stampCooldownHours} onChange={(e) => setStampCooldownHours(Number(e.target.value))}>
                      {COOLDOWN_CHOICES.map((h) => (
                        <option key={h} value={h}>
                          {h === 0 ? "Sin espera" : h === 24 ? "1 día" : `${h} hora${h > 1 ? "s" : ""}`}
                        </option>
                      ))}
                    </select>
                    <p className="muted" style={{ fontSize: 12, marginTop: 6, lineHeight: 1.45 }}>
                      Evita sellos repetidos: la misma tarjeta no puede recibir otro sello hasta que pase este tiempo. Si una compra
                      vale varios sellos, súmalos en un solo escaneo.
                    </p>
                  </div>

                  <div className="field">
                    <label style={{ display: "flex", gap: 9, alignItems: "flex-start", cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        checked={referralsEnabled}
                        onChange={(e) => setReferralsEnabled(e.target.checked)}
                        style={{ marginTop: 3, width: 18, height: 18, flex: "0 0 auto" }}
                      />
                      <span>Invita y gana un sello</span>
                    </label>
                    <p className="muted" style={{ fontSize: 12, marginTop: 6, lineHeight: 1.45 }}>
                      Muestra en la tarjeta un link para que tus caseros inviten a sus amigos: cuando un amigo se une y recibe su
                      primer sello, quien lo invitó gana un sello. Desactívalo si no quieres regalar sellos por invitaciones; el link
                      desaparece de las tarjetas que ya están en los celulares.
                    </p>
                  </div>

                  <div className="field">
                    <label style={{ display: "flex", gap: 9, alignItems: "flex-start", cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        checked={birthdayGift}
                        onChange={(e) => setBirthdayGift(e.target.checked)}
                        style={{ marginTop: 3, width: 18, height: 18, flex: "0 0 auto" }}
                      />
                      <span>Regalo de cumpleaños 🎂</span>
                    </label>
                    {birthdayGift && (
                      <div className="row" style={{ gap: 8, alignItems: "center", flexWrap: "wrap", marginTop: 8 }}>
                        <span style={{ fontSize: 14 }}>Regalar</span>
                        <select className="input" style={{ width: "auto" }} value={giftStamps} onChange={(e) => setGiftStamps(Number(e.target.value))}>
                          {BIRTHDAY_STAMP_CHOICES.map((n) => (
                            <option key={n} value={n}>
                              {n} sello{n > 1 ? "s" : ""}
                            </option>
                          ))}
                        </select>
                        <span style={{ fontSize: 14 }}>en su cumpleaños</span>
                      </div>
                    )}
                    <p className="muted" style={{ fontSize: 12, marginTop: 6, lineHeight: 1.45 }}>
                      Al unirse a tu tarjeta, el casero puede anotar su cumpleaños (opcional). Ese día le sumamos los sellos y le llega un
                      «¡Feliz cumpleaños!» a su celular, sin que hagas nada. Una vez al año. Disponible en todos los planes.
                    </p>
                  </div>

                  <div className="field">
                    <label>Código en la tarjeta</label>
                    <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                      {(
                        [
                          { id: "pdf417", label: "Código de barras" },
                          { id: "qr", label: "Código QR" },
                        ] as const
                      ).map((o) => (
                        <button
                          key={o.id}
                          type="button"
                          onClick={() => setBarcodeType(o.id)}
                          className="btn"
                          style={{
                            width: "auto",
                            flex: "1 1 140px",
                            background: barcodeType === o.id ? "var(--primary)" : "#fff",
                            color: barcodeType === o.id ? "#fff" : "var(--text)",
                            border: barcodeType === o.id ? "2px solid var(--primary)" : "1px solid var(--border)",
                          }}
                        >
                          {o.label}
                        </button>
                      ))}
                    </div>
                    <p className="muted" style={{ fontSize: 12, marginTop: 6, lineHeight: 1.45 }}>
                      Es el código que tu equipo escanea para sumar sellos. Ambos funcionan con el escáner de la app; elige el que prefieras visualmente.
                    </p>
                  </div>

                  {!planInfo.paid && (
                    <div className="field">
                      <label>Forma del sello</label>
                      <select className="input" value="circle" disabled style={{ opacity: 0.6, cursor: "not-allowed" }}>
                        <option value="circle">Círculo</option>
                      </select>
                      <p className="muted" style={{ fontSize: 12, marginTop: 6, display: "inline-flex", alignItems: "center", gap: 6 }}>
                        <Lock size={13} aria-hidden /> Mejora al plan Café o Negocio para elegir estrella, diamante y más.
                      </p>
                    </div>
                  )}
                </details>
              </>
            ) : (
              <>
                <div className="field">
                  <label>Mensaje de bienvenida</label>
                  <textarea className="input" rows={2} value={welcomeMessage} onChange={(e) => setWelcomeMessage(e.target.value)} placeholder="¡Bienvenido! 🎉" maxLength={240} />
                  <p className="muted" style={{ fontSize: 12, marginTop: 6, lineHeight: 1.45 }}>
                    Se le envía al casero como notificación cuando guarda tu tarjeta (Android y iPhone). Disponible en todos los planes.
                  </p>
                </div>

                <div className="field">
                  <label style={{ display: "flex", gap: 9, alignItems: "flex-start", cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={autoReminders}
                      onChange={(e) => setAutoReminders(e.target.checked)}
                      style={{ marginTop: 3, width: 18, height: 18, flex: "0 0 auto" }}
                    />
                    <span>Recordatorios automáticos</span>
                  </label>
                  <p className="muted" style={{ fontSize: 12, marginTop: 6, lineHeight: 1.45 }}>
                    Le recordamos al casero que vuelva, sin que hagas nada: {COME_BACK_AFTER_DAYS} días después de su sello de bienvenida si
                    no volvió, cuando le falta 1 sello y lleva {ALMOST_AFTER_DAYS} días sin venir, y cuando lleva un tiempo sin visitarte. Máximo 2 recordatorios entre visitas. Disponible en todos los planes.
                  </p>
                  {autoReminders && (
                    <div className="row" style={{ gap: 8, alignItems: "center", flexWrap: "wrap", marginTop: 8 }}>
                      <span style={{ fontSize: 14 }}>«Te extrañamos» después de</span>
                      <select className="input" style={{ width: "auto" }} value={missYouDays} onChange={(e) => setMissYouDays(Number(e.target.value))}>
                        {MISS_YOU_CHOICES.map((d) => (
                          <option key={d} value={d}>
                            {d} días
                          </option>
                        ))}
                      </select>
                      <span style={{ fontSize: 14 }}>sin venir</span>
                    </div>
                  )}
                </div>

                {!planInfo.paid && (
                  <p className="muted" style={{ fontSize: 12, margin: "0 0 14px", display: "inline-flex", alignItems: "center", gap: 6 }}>
                    <Lock size={13} aria-hidden /> Personaliza los mensajes de sellos y recompensa con el plan Café o Negocio.
                  </p>
                )}

                {(
                  [
                    { label: "Notificación de nuevo sello", val: stampMessage, set: setStampMessage },
                    { label: "Notificación de tarjeta completa", val: completeMessage, set: setCompleteMessage },
                    { label: "Notificación de recompensa canjeada", val: redeemMessage, set: setRedeemMessage },
                    ...(autoReminders
                      ? [
                          { label: "Recordatorio: le falta 1 sello", val: almostMessage, set: setAlmostMessage },
                          { label: "Recordatorio: te extrañamos", val: missYouMessage, set: setMissYouMessage },
                        ]
                      : []),
                  ]
                ).map((f) => (
                  <div className="field" key={f.label}>
                    <label>{f.label}</label>
                    <textarea
                      className="input"
                      rows={2}
                      value={f.val}
                      onChange={(e) => f.set(e.target.value)}
                      disabled={!planInfo.paid}
                      maxLength={180}
                      style={planInfo.paid ? undefined : { opacity: 0.6, cursor: "not-allowed" }}
                    />
                  </div>
                ))}
                <p className="muted" style={{ fontSize: 12, marginTop: 2, lineHeight: 1.45 }}>
                  Escribe <strong>{"{sellos}"}</strong> y <strong>{"{total}"}</strong> donde quieras mostrar el progreso (ej: 5/9).
                </p>
              </>
            )}

            <button className="btn btn-primary mt" onClick={save} disabled={saving}>
              {saving ? "Guardando…" : existing ? "Guardar cambios" : "Crear tarjeta"}
            </button>
            {!existing && <SetupHelp />}
          </div>
        </div>
      </div>
    </div>
  );
}
