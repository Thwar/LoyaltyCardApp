/* Homepage demos drawn in HTML instead of screenshots: they stay readable on a
   phone and are in Spanish. Made-up numbers and businesses. */

const STATS = [
  { value: "31", label: "Activos (30 días)" },
  { value: "74%", label: "Tasa de retorno" },
  { value: "19", label: "Se están alejando" },
  { value: "4", label: "A 1 sello del premio" },
];
const MONTHS = [
  { m: "Ene", n: 4 },
  { m: "Feb", n: 7 },
  { m: "Mar", n: 11 },
  { m: "Abr", n: 14 },
  { m: "May", n: 19 },
  { m: "Jun", n: 23 },
];

export function StatsDemo() {
  const max = Math.max(...MONTHS.map((x) => x.n));
  return (
    <div className="card" role="img" aria-label="Ejemplo del panel: 31 caseros activos, 74% de retorno, 19 alejándose, 4 a un sello del premio y nuevos caseros en alza cada mes">
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        {STATS.map((s) => (
          <div key={s.label} style={{ background: "var(--bg-soft)", borderRadius: 14, padding: "14px 16px" }}>
            <div className="stat-value">{s.value}</div>
            <div className="stat-label">{s.label}</div>
          </div>
        ))}
      </div>
      <div style={{ fontWeight: 700, fontSize: 15, margin: "20px 0 8px" }}>Nuevos caseros por mes</div>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 10 }}>
        {MONTHS.map((x) => (
          <div key={x.m} style={{ flex: 1, textAlign: "center" }}>
            <div style={{ fontSize: 14, fontWeight: 700 }}>{x.n}</div>
            <div style={{ height: (x.n / max) * 110, background: "var(--primary)", borderRadius: "6px 6px 0 0", margin: "4px 0 6px" }} />
            <div className="muted" style={{ fontSize: 13 }}>{x.m}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

const NOTIFICATIONS = [
  { logo: "/homepage/pacu.png", color: "#0d9488", name: "Don Pacú", ago: "hace 2 min", text: "¡Tarjeta completa (5/5)! Ya puedes canjear tu recompensa 🎁" },
  { logo: "/homepage/barber.png", color: "#7c3aed", name: "Barbería Cuts", ago: "hace 4 min", text: "¡Nuevo sello! Llevas 2/9." },
  { logo: "/homepage/cafe.png", color: "#334155", name: "Café Aroma", ago: "hace 15 min", text: "¡Bienvenido a Café Aroma! 🎉 Colecciona sellos y gana tu recompensa." },
  { logo: "/homepage/pizza.png", color: "#c62828", name: "Pizzería Don Luis", ago: "hace 16 min", text: "¡Te extrañamos! Vuelve por tu próximo sello 🍕" },
];

export function NotificationsDemo() {
  return (
    <div style={{ maxWidth: 400, margin: "0 auto", padding: 16, borderRadius: 24, background: "linear-gradient(160deg, #334155, #0f172a)", color: "#fff", textAlign: "left", boxShadow: "0 18px 44px rgba(0,0,0,0.15)" }}>
      <div style={{ fontSize: 20, fontWeight: 700, margin: "2px 4px 12px" }}>Notificaciones</div>
      {NOTIFICATIONS.map((n) => (
        <div key={n.name} style={{ display: "flex", gap: 12, alignItems: "center", background: "rgba(255,255,255,0.13)", borderRadius: 18, padding: 12, marginTop: 8 }}>
          <span style={{ flex: "0 0 auto", width: 46, height: 46, borderRadius: 11, background: n.color, display: "flex", alignItems: "center", justifyContent: "center" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={n.logo} alt="" style={{ width: 38, height: 38, objectFit: "contain" }} />
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
              <strong style={{ fontSize: 15 }}>{n.name}</strong>
              <span style={{ fontSize: 12, opacity: 0.8, whiteSpace: "nowrap" }}>{n.ago}</span>
            </div>
            <div style={{ fontSize: 14, lineHeight: 1.35 }}>{n.text}</div>
          </div>
        </div>
      ))}
    </div>
  );
}
