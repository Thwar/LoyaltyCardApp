"use client";

const COUNTRY_CODES = [
  { code: "+591", name: "Bolivia" },
  { code: "+54", name: "Argentina" },
  { code: "+55", name: "Brasil" },
  { code: "+56", name: "Chile" },
  { code: "+57", name: "Colombia" },
  { code: "+51", name: "Perú" },
  { code: "+595", name: "Paraguay" },
  { code: "+598", name: "Uruguay" },
  { code: "+52", name: "México" },
  { code: "+34", name: "España" },
  { code: "+1", name: "EE. UU." },
];

export const DEFAULT_COUNTRY_CODE = COUNTRY_CODES[0].code;

// Owner's cellphone (country code + number), asked at signup and in the business setup fallback.
export function PhoneField({
  countryCode,
  onCountryCode,
  phone,
  onPhone,
}: {
  countryCode: string;
  onCountryCode: (v: string) => void;
  phone: string;
  onPhone: (v: string) => void;
}) {
  return (
    <div className="field">
      <label htmlFor="phone">Celular</label>
      <div className="row" style={{ gap: 8 }}>
        <select className="input" aria-label="Código de país" autoComplete="tel-country-code" style={{ width: "auto", flex: "0 0 auto" }} value={countryCode} onChange={(e) => onCountryCode(e.target.value)}>
          {COUNTRY_CODES.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name} {c.code}
            </option>
          ))}
        </select>
        <input
          id="phone"
          className="input"
          type="tel"
          autoComplete="tel-national"
          required
          inputMode="numeric"
          value={phone}
          onChange={(e) => onPhone(e.target.value.replace(/\D/g, ""))}
          placeholder="70123456"
          maxLength={15}
        />
      </div>
    </div>
  );
}
