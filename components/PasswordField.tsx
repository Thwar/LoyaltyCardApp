"use client";
import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";

// Password input with a show/hide button, for login and signup.
export function PasswordField({
  value,
  onChange,
  autoComplete,
  placeholder,
  minLength,
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  autoComplete: "current-password" | "new-password";
  placeholder?: string;
  minLength?: number;
  disabled?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  return (
    <div className="field">
      <label htmlFor="password">Contraseña</label>
      <div style={{ position: "relative" }}>
        <input
          id="password"
          className="input"
          style={{ paddingRight: 52 }}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          autoCapitalize="none"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          minLength={minLength}
          required
          disabled={disabled}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Ocultar contraseña" : "Mostrar contraseña"}
          style={{
            position: "absolute",
            top: 0,
            right: 0,
            width: 50,
            height: "100%",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "none",
            border: "none",
            color: "var(--text-secondary)",
            cursor: "pointer",
          }}
        >
          <Icon size={20} aria-hidden />
        </button>
      </div>
    </div>
  );
}
