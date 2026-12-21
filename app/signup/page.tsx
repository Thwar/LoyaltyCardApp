"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createUserWithEmailAndPassword } from "firebase/auth";
import { getClientAuth } from "@/lib/firebaseClient";
import { authedFetch } from "@/lib/clientApi";
import { authErrorMessage } from "@/lib/authErrors";
import { PLANS } from "@/lib/plans";
import { PasswordField } from "@/components/PasswordField";
import { DEFAULT_COUNTRY_CODE, PhoneField } from "@/components/PhoneField";
import { SetupHelp } from "@/components/SetupHelp";
import { SiteFooter } from "@/components/SiteFooter";

export default function SignupPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [email, setEmail] = useState("");
  const [countryCode, setCountryCode] = useState(DEFAULT_COUNTRY_CODE);
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [accountCreated, setAccountCreated] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!fullName.trim()) return setError("Ingresa tu nombre completo.");
    if (!businessName.trim()) return setError("Ingresa el nombre de tu negocio.");
    if (!phone.trim()) return setError("Ingresa tu número de celular.");
    setLoading(true);
    if (!accountCreated) {
      try {
        await createUserWithEmailAndPassword(getClientAuth(), email.trim(), password);
        setAccountCreated(true);
      } catch (err: unknown) {
        const code = (err as { code?: string })?.code;
        setError(code ? authErrorMessage(code) : "Ocurrió un error. Inténtalo de nuevo.");
        setLoading(false);
        return;
      }
    }
    // From here on the account exists: a retry must only save the business, or it
    // would fail with "ya existe una cuenta".
    try {
      const res = await authedFetch("/api/business/setup", {
        method: "POST",
        body: JSON.stringify({
          businessName: businessName.trim(),
          ownerName: fullName.trim(),
          ownerPhone: `${countryCode} ${phone.trim()}`,
        }),
      });
      if (!res.ok) throw new Error(`setup ${res.status}`);
      router.push("/dashboard");
    } catch {
      setError("Tu cuenta ya está creada, pero no pudimos guardar tu negocio. Revisa tu conexión y toca «Guardar mi negocio».");
      setLoading(false);
    }
  }

  return (
    <div className="container">
      <div className="center">
        <Link href="/">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-rojo.png" alt="SoyCasero" className="brand-logo" style={{ marginBottom: 24 }} />
        </Link>
      </div>
      <h1 style={{ fontSize: 26 }}>Crea tu cuenta</h1>
      <p className="muted" style={{ marginBottom: 20 }}>
        Crea la tarjeta de sellos de tu negocio en minutos.
        <br />
        <strong style={{ color: "var(--text)" }}>Gratis hasta {PLANS.gratis.maxClients} caseros · Sin tarjeta de crédito</strong>
      </p>

      <form onSubmit={onSubmit}>
        <div className="field">
          <label htmlFor="fullName">Nombre completo</label>
          <input id="fullName" className="input" autoComplete="name" required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Ej: Rubén Pérez" />
        </div>
        <div className="field">
          <label htmlFor="businessName">Nombre del negocio</label>
          <input id="businessName" className="input" autoComplete="organization" required value={businessName} onChange={(e) => setBusinessName(e.target.value)} placeholder="Ej: Café Central" />
        </div>
        <div className="field">
          <label htmlFor="email">Correo electrónico</label>
          <input id="email" className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="tu@correo.com" required disabled={accountCreated} />
        </div>
        <PhoneField countryCode={countryCode} onCountryCode={setCountryCode} phone={phone} onPhone={setPhone} />
        <PasswordField value={password} onChange={setPassword} autoComplete="new-password" placeholder="Mínimo 6 caracteres" minLength={6} disabled={accountCreated} />
        {error && (
          <div className="error-box mt" role="alert">
            {error}
          </div>
        )}
        <button className="btn btn-primary mt" type="submit" disabled={loading}>
          {accountCreated ? (loading ? "Guardando…" : "Guardar mi negocio") : loading ? "Creando…" : "Crear mi cuenta"}
        </button>
      </form>

      <p className="muted center mt">
        ¿Ya tienes cuenta? <Link href="/login">Inicia sesión</Link>
      </p>

      <SetupHelp />

      <SiteFooter />
    </div>
  );
}
