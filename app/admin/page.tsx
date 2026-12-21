"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { onAuthStateChanged, signOut, signInWithCustomToken } from "firebase/auth";
import { getClientAuth } from "@/lib/firebaseClient";
import { authedFetch } from "@/lib/clientApi";
import { PageLoader } from "@/components/PageLoader";
import { PLANS, type PlanId } from "@/lib/plans";
import { MembersList, MemberModal } from "@/components/dashboard/membership/MembersList";
import type { Member, MembershipProgram } from "@/lib/types";

interface BizRow {
  id: string;
  name: string;
  ownerEmail: string | null;
  createdAt: number | null;
  plan: PlanId;
  planLabel: string;
  storedPlan: string;
  planExpiresAt: number | null;
  expired: boolean;
  lastActivityAt: number | null;
  stats: {
    clients: number;
    cards: number;
    memberships: number;
    redemptions: number;
    stampsGiven: number;
    stamps30d: number;
    visits30d: number;
    vipMembers: number;
  };
}
interface Overview {
  totals: {
    businesses: number;
    paid: number;
    active30d: number;
    clients: number;
    memberships: number;
    vipMembers: number;
    cards: number;
    stamps: number;
    visits: number;
    rewards: number;
    appleRegistrations: number;
  };
  businesses: BizRow[];
}

const DAY = 24 * 60 * 60 * 1000;

type Filter = "todos" | "pagados" | "porVencer" | "vencidos" | "inactivos";
const FILTERS: { id: Filter; label: string; test: (b: BizRow) => boolean }[] = [
  { id: "todos", label: "Todos", test: () => true },
  { id: "pagados", label: "Pagados", test: (b) => b.plan !== "gratis" },
  {
    id: "porVencer",
    label: "Vencen en 7 días",
    test: (b) => b.plan !== "gratis" && !!b.planExpiresAt && b.planExpiresAt - Date.now() <= 7 * DAY,
  },
  { id: "vencidos", label: "Vencidos", test: (b) => b.expired },
  { id: "inactivos", label: "Sin actividad 30 días", test: (b) => (b.lastActivityAt || 0) < Date.now() - 30 * DAY },
];

// "hoy", "hace 3 días", or a date for anything older than a month.
function fmtAgo(ts?: number | null): string {
  if (!ts) return "nunca";
  const days = Math.floor((Date.now() - ts) / DAY);
  if (days <= 0) return "hoy";
  if (days === 1) return "ayer";
  if (days < 30) return `hace ${days} días`;
  return fmtDate(ts);
}

function fmtDate(ts?: number | null): string {
  if (!ts) return "—";
  try {
    return new Date(ts).toLocaleDateString("es-ES", { day: "2-digit", month: "short", year: "numeric" });
  } catch {
    return "—";
  }
}

export default function AdminPage() {
  const router = useRouter();
  const [authReady, setAuthReady] = useState(false);
  const [denied, setDenied] = useState(false);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState<"negocios" | "datos">("negocios");
  const [data, setData] = useState<Overview | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("todos");
  const [sortBy, setSortBy] = useState<"nuevos" | "vence">("nuevos");

  const [planFor, setPlanFor] = useState<BizRow | null>(null);
  const [deleteFor, setDeleteFor] = useState<BizRow | null>(null);
  const [detailFor, setDetailFor] = useState<BizRow | null>(null);

  const load = useCallback(async () => {
    setErr("");
    const res = await authedFetch("/api/admin/overview");
    if (res.status === 403) {
      setDenied(true);
      setLoading(false);
      return;
    }
    const json = await res.json();
    if (!res.ok) {
      setErr(json.error || "No se pudo cargar.");
      setLoading(false);
      return;
    }
    setData(json);
    setLoading(false);
  }, []);

  async function impersonate(b: BizRow) {
    if (!confirm(`Vas a entrar como "${b.name}". Tu sesión de admin se cerrará; para volver, inicia sesión de nuevo. ¿Continuar?`)) {
      return;
    }
    const res = await authedFetch("/api/admin/impersonate", { method: "POST", body: JSON.stringify({ businessId: b.id }) });
    const json = await res.json();
    if (!res.ok) return setErr(json.error || "No se pudo impersonar.");
    try {
      await signInWithCustomToken(getClientAuth(), json.token);
      localStorage.setItem("impersonating", json.businessName || b.name);
      router.replace("/dashboard");
    } catch {
      setErr("No se pudo iniciar sesión como el negocio.");
    }
  }

  useEffect(() => {
    const unsub = onAuthStateChanged(getClientAuth(), (u) => {
      setAuthReady(true);
      if (!u) router.replace("/login");
      else load();
    });
    return () => unsub();
  }, [router, load]);

  if (!authReady || loading) return <PageLoader />;

  if (denied) {
    return (
      <div className="container" style={{ paddingTop: 60, textAlign: "center" }}>
        <h1 style={{ fontSize: 22 }}>No autorizado</h1>
        <p className="muted">Esta área es solo para administradores.</p>
        <Link href="/dashboard" className="btn btn-outline mt" style={{ display: "inline-block", width: "auto" }}>
          Ir al panel
        </Link>
      </div>
    );
  }

  const t = data?.totals;
  const q = query.trim().toLowerCase();
  const filterTest = FILTERS.find((f) => f.id === filter)!.test;
  const shown = (data?.businesses || []).filter(
    (b) => filterTest(b) && (!q || (b.name || "").toLowerCase().includes(q) || (b.ownerEmail || "").toLowerCase().includes(q))
  );
  // The server sends newest first. By expiry: lapsed and soonest first, no date last.
  if (sortBy === "vence") shown.sort((a, b) => (a.planExpiresAt ?? Infinity) - (b.planExpiresAt ?? Infinity) || 0);

  return (
    <div className="container container-wide">
      <div className="row spread" style={{ marginBottom: 16, alignItems: "center" }}>
        <h1 style={{ fontSize: 24, margin: 0, display: "flex", alignItems: "center", gap: 10 }}>
          🛠️ God Mode
          <span className="plan-badge plan-negocio">admin</span>
        </h1>
        <div className="row" style={{ width: "auto", gap: 8 }}>
          <Link href="/dashboard" className="btn btn-sm btn-ghost" style={{ width: "auto" }}>
            Panel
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
      </div>

      {err && <div className="error-box">{err}</div>}

      <div className="tabs">
        <button className={`tab${tab === "negocios" ? " active" : ""}`} onClick={() => setTab("negocios")}>
          Negocios
        </button>
        <button className={`tab${tab === "datos" ? " active" : ""}`} onClick={() => setTab("datos")}>
          Modelo de datos
        </button>
      </div>

      {tab === "negocios" ? (
        detailFor ? (
          <DetailPanel
            biz={detailFor}
            onBack={() => setDetailFor(null)}
            onImpersonate={() => impersonate(detailFor)}
            onPlan={() => setPlanFor(detailFor)}
            onDelete={() => setDeleteFor(detailFor)}
          />
        ) : (
        <>
          {t && (
            <div className="stat-grid stat-strip mt">
              <StatCard label="Negocios" value={t.businesses} />
              <StatCard label="Pagados" value={t.paid} />
              <StatCard label="Activos (30 días)" value={t.active30d} />
              <StatCard label="Clientes" value={t.clients} />
              <StatCard label="Miembros VIP" value={t.vipMembers} />
              <StatCard label="Tarjetas" value={t.cards} />
              <StatCard label="Sellos" value={t.stamps} />
              <StatCard label="Visitas VIP" value={t.visits} />
              <StatCard label="Recompensas" value={t.rewards} />
              <StatCard label="Pases Apple" value={t.appleRegistrations} />
            </div>
          )}

          <div className="card mt">
            <h3 style={{ fontSize: 18, marginTop: 0 }}>
              Negocios ({shown.length}
              {shown.length !== (data?.businesses.length || 0) ? ` de ${data?.businesses.length || 0}` : ""})
            </h3>
            <input
              className="input"
              placeholder="Buscar por nombre o correo…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <div className="row" style={{ gap: 6, flexWrap: "wrap", margin: "10px 0" }}>
              {FILTERS.map((f) => (
                <button
                  key={f.id}
                  className={`btn btn-sm ${filter === f.id ? "btn-primary" : "btn-outline"}`}
                  style={{ width: "auto" }}
                  onClick={() => setFilter(f.id)}
                >
                  {f.label} ({(data?.businesses || []).filter(f.test).length})
                </button>
              ))}
              <select
                className="input"
                style={{ width: "auto", padding: "6px 10px", fontSize: 14 }}
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                aria-label="Ordenar negocios"
              >
                <option value="nuevos">Más nuevos primero</option>
                <option value="vence">Vencen primero</option>
              </select>
            </div>
            {!data?.businesses.length ? (
              <p className="muted">Aún no hay negocios registrados.</p>
            ) : !shown.length ? (
              <p className="muted">Ningún negocio coincide.</p>
            ) : (
              shown.map((b) => (
                <div key={b.id} className="biz-row">
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      {b.name || "—"}
                      <span className={`plan-badge plan-${b.plan}`}>{b.planLabel}</span>
                      <ExpiryNote biz={b} />
                    </div>
                    <div className="muted" style={{ fontSize: 13 }}>
                      {b.ownerEmail || "sin correo"} · {b.stats.clients} clientes · {b.stats.cards} tarjeta(s)
                      {b.planExpiresAt ? ` · ${b.expired ? "venció" : "vence"} ${fmtDate(b.planExpiresAt)}` : ""}
                    </div>
                    <div className="muted" style={{ fontSize: 13 }}>
                      Última actividad: {fmtAgo(b.lastActivityAt)} · {b.stats.stamps30d} sellos
                      {b.stats.vipMembers ? ` · ${b.stats.visits30d} visitas VIP` : ""} en 30 días
                    </div>
                  </div>
                  <div className="row" style={{ width: "auto", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
                    <button className="btn btn-sm btn-outline" style={{ width: "auto" }} onClick={() => setPlanFor(b)}>
                      {b.storedPlan !== "gratis" ? "Renovar" : "Activar plan"}
                    </button>
                    <button className="btn btn-sm btn-outline" style={{ width: "auto" }} onClick={() => setDetailFor(b)}>
                      Ver
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </>
        )
      ) : (
        <DataView />
      )}

      {planFor && <PlanModal biz={planFor} onClose={() => setPlanFor(null)} onSaved={() => { setPlanFor(null); setDetailFor(null); load(); }} />}
      {deleteFor && (
        <DeleteModal biz={deleteFor} onClose={() => setDeleteFor(null)} onDeleted={() => { setDeleteFor(null); setDetailFor(null); load(); }} />
      )}
    </div>
  );
}

// Red when the plan lapsed, amber when it runs out within a week.
function ExpiryNote({ biz }: { biz: BizRow }) {
  if (biz.expired) return <span style={{ fontSize: 13, fontWeight: 700, color: "#b91c1c" }}>Vencido</span>;
  if (biz.plan === "gratis" || !biz.planExpiresAt) return null;
  const days = Math.ceil((biz.planExpiresAt - Date.now()) / DAY);
  if (days > 7) return null;
  return <span style={{ fontSize: 13, fontWeight: 700, color: "#b45309" }}>{days <= 1 ? "Vence en 1 día" : `Vence en ${days} días`}</span>;
}

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="stat-card">
      <div className="stat-value">{value}</div>
      <div className="stat-label">{label}</div>
    </div>
  );
}

/* ---------- Set plan + expiration ---------- */
function addMonths(months: number, from: number = Date.now()): number {
  const d = new Date(from);
  d.setMonth(d.getMonth() + months);
  return d.getTime();
}

function PlanModal({ biz, onClose, onSaved }: { biz: BizRow; onClose: () => void; onSaved: () => void }) {
  const [plan, setPlan] = useState<PlanId>(biz.storedPlan as PlanId);
  const [expiresAt, setExpiresAt] = useState<number | null>(biz.planExpiresAt);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [notify, setNotify] = useState(false);
  const [sentTo, setSentTo] = useState("");

  const paid = plan !== "gratis";
  // Renewing the same plan early stacks on top of the days already paid for;
  // a new/changed or lapsed plan starts counting from today.
  const stacking = plan === biz.storedPlan && !!biz.planExpiresAt && biz.planExpiresAt > Date.now();
  const renewFrom = stacking ? biz.planExpiresAt! : Date.now();

  async function save() {
    setBusy(true);
    setErr("");
    const res = await authedFetch(`/api/admin/business/${biz.id}`, {
      method: "PATCH",
      body: JSON.stringify({ plan, planExpiresAt: paid ? expiresAt : null, notifyOwner: paid && notify }),
    });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) setErr(json.error || "No se pudo guardar.");
    else if (json.emailError) {
      setNotify(false);
      setErr(`Plan guardado, pero el correo no se envió: ${json.emailError}`);
    } else if (json.emailedTo) setSentTo(json.emailedTo);
    else onSaved();
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="row spread" style={{ alignItems: "flex-start", marginBottom: 10 }}>
          <h3 style={{ margin: 0, fontSize: 18 }}>Plan · {biz.name}</h3>
          <button className="modal-close" onClick={onClose} aria-label="Cerrar">
            ✕
          </button>
        </div>

        {err && <div className="error-box">{err}</div>}

        <div className="field">
          <label>Plan</label>
          <select className="input" value={plan} onChange={(e) => setPlan(e.target.value as PlanId)}>
            {Object.values(PLANS).map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </div>

        {paid && (
          <div className="field">
            <label>Vence</label>
            <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
              {[1, 3, 6, 12].map((m) => (
                <button key={m} type="button" className="btn btn-sm btn-outline" style={{ width: "auto" }} onClick={() => setExpiresAt(addMonths(m, renewFrom))}>
                  +{m} mes{m > 1 ? "es" : ""}
                </button>
              ))}
              <button type="button" className="btn btn-sm btn-ghost" style={{ width: "auto" }} onClick={() => setExpiresAt(null)}>
                Sin vencimiento
              </button>
            </div>
            <input
              type="date"
              className="input mt-sm"
              style={{ marginTop: 8 }}
              value={expiresAt ? new Date(expiresAt).toISOString().slice(0, 10) : ""}
              onChange={(e) => setExpiresAt(e.target.value ? new Date(e.target.value + "T23:59:59").getTime() : null)}
            />
            <p className="muted" style={{ fontSize: 13, marginTop: 6 }}>
              {stacking
                ? `Los botones suman desde el vencimiento actual (${fmtDate(renewFrom)}). `
                : "Los botones suman desde hoy. "}
              {expiresAt ? `Vence el ${fmtDate(expiresAt)}.` : "Sin fecha de vencimiento."}
            </p>
          </div>
        )}

        {paid && !sentTo && (
          <label style={{ display: "flex", gap: 9, alignItems: "flex-start", cursor: "pointer", margin: "4px 0" }}>
            <input
              type="checkbox"
              checked={notify}
              onChange={(e) => setNotify(e.target.checked)}
              style={{ marginTop: 3, width: 18, height: 18, flex: "0 0 auto" }}
            />
            <span style={{ fontSize: 14, lineHeight: 1.45 }}>Notificar al dueño por correo</span>
          </label>
        )}

        {sentTo ? (
          <>
            <div className="success-box mt">Plan guardado. Correo enviado a {sentTo}.</div>
            <button className="btn btn-primary mt" onClick={onSaved}>
              Listo
            </button>
          </>
        ) : (
          <button className="btn btn-primary mt" onClick={save} disabled={busy}>
            {busy ? "Guardando…" : "Guardar plan"}
          </button>
        )}
      </div>
    </div>
  );
}

/* ---------- Delete a business (type-to-confirm) ---------- */
function DeleteModal({ biz, onClose, onDeleted }: { biz: BizRow; onClose: () => void; onDeleted: () => void }) {
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const match = confirm.trim().toLowerCase() === (biz.name || "").trim().toLowerCase();

  async function del() {
    setBusy(true);
    setErr("");
    const res = await authedFetch(`/api/admin/business/${biz.id}`, {
      method: "DELETE",
      body: JSON.stringify({ confirm }),
    });
    const json = await res.json();
    setBusy(false);
    if (res.ok) onDeleted();
    else setErr(json.error || "No se pudo eliminar.");
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="row spread" style={{ alignItems: "flex-start", marginBottom: 10 }}>
          <h3 style={{ margin: 0, fontSize: 18, color: "#c62828" }}>Eliminar negocio</h3>
          <button className="modal-close" onClick={onClose} aria-label="Cerrar">
            ✕
          </button>
        </div>

        <div className="warn-box">
          Esto <strong>desactiva</strong> el negocio <strong>{biz.name}</strong>: las tarjetas de sus{" "}
          {biz.stats.clients} cliente(s) quedan <strong>en gris (finalizadas)</strong> en su wallet, se borran
          sus sellos, recompensas y datos de contacto, y el negocio desaparece de tu panel. No se puede deshacer.
        </div>

        {err && <div className="error-box mt">{err}</div>}

        <div className="field mt">
          <label>Escribe el nombre del negocio para confirmar</label>
          <input className="input" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder={biz.name} />
        </div>

        <button
          className="btn mt"
          style={{ background: match ? "#c62828" : "#e0a0a0", color: "#fff", cursor: match ? "pointer" : "not-allowed" }}
          onClick={del}
          disabled={!match || busy}
        >
          {busy ? "Eliminando…" : "Eliminar definitivamente"}
        </button>
      </div>
    </div>
  );
}

/* ---------- Drill-in: a business's cards + clients ---------- */
interface Detail {
  business: Record<string, unknown> & { ownerEmail?: string | null };
  cards: { id: string; rewardDescription?: string; totalSlots?: number; isActive?: boolean; cardColor?: string }[];
  customers: { id: string; customerName?: string; customerEmail?: string; customerPhone?: string; currentStamps?: number; cardCode?: string; rewardsRedeemed?: number; createdAt?: number }[];
  program: MembershipProgram | null;
  members: Member[];
}

function DetailPanel({
  biz,
  onBack,
  onImpersonate,
  onPlan,
  onDelete,
}: {
  biz: BizRow;
  onBack: () => void;
  onImpersonate: () => void;
  onPlan: () => void;
  onDelete: () => void;
}) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [err, setErr] = useState("");
  const [bizTab, setBizTab] = useState<"general" | "mensajeria">("general");
  const [resetBusy, setResetBusy] = useState(false);
  const [resetMsg, setResetMsg] = useState("");
  const [memberFor, setMemberFor] = useState<Member | null>(null);

  const loadDetail = useCallback(() => {
    authedFetch(`/api/admin/business/${biz.id}`)
      .then((r) => r.json().then((j) => ({ ok: r.ok, j })))
      .then(({ ok, j }) => (ok ? setDetail(j) : setErr(j.error || "Error")))
      .catch(() => setErr("No se pudo cargar."));
  }, [biz.id]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  // A paid plan that hasn't expired can send marketing broadcasts (and thus needs the resets).
  const paidActive = biz.plan !== "gratis" && !biz.expired;
  const broadcasts = ((detail?.business.broadcastHistory as { message: string; at: number }[] | undefined) || []);

  async function resetBroadcast(kind: "timer" | "history") {
    if (kind === "history" && !confirm("¿Borrar el historial de mensajes de este negocio?")) return;
    setResetBusy(true);
    setResetMsg("");
    const res = await authedFetch(`/api/admin/business/${biz.id}`, {
      method: "PATCH",
      body: JSON.stringify(kind === "timer" ? { resetBroadcastTimer: true } : { resetBroadcastHistory: true }),
    });
    setResetBusy(false);
    if (!res.ok) return setResetMsg("No se pudo completar.");
    setResetMsg(kind === "timer" ? "Temporizador reiniciado (historial intacto)." : "Historial borrado.");
    loadDetail();
  }

  return (
    <div className="card mt">
      {memberFor && detail?.program && (
        <MemberModal
          member={memberFor}
          program={detail.program}
          endpoint="/api/admin/member"
          onChanged={loadDetail}
          onClose={() => setMemberFor(null)}
        />
      )}
      <div className="row spread" style={{ alignItems: "center", marginBottom: 12 }}>
        <button className="btn btn-sm btn-ghost" style={{ width: "auto" }} onClick={onBack}>
          ← Volver
        </button>
        <div className="row" style={{ width: "auto", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
          <button className="btn btn-sm btn-outline" style={{ width: "auto" }} onClick={onImpersonate} title="Entrar al panel de este negocio (impersonar)">
            Entrar
          </button>
          <button className="btn btn-sm btn-outline" style={{ width: "auto" }} onClick={onPlan}>
            Plan
          </button>
        </div>
      </div>

      <h3 style={{ fontSize: 20, margin: "0 0 4px", display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        {biz.name || "—"}
        <span className={`plan-badge plan-${biz.plan}`}>{biz.planLabel}</span>
        <ExpiryNote biz={biz} />
      </h3>

      {err && <div className="error-box">{err}</div>}

      <div className="tabs mt">
        <button className={`tab${bizTab === "general" ? " active" : ""}`} onClick={() => setBizTab("general")}>
          General
        </button>
        <button className={`tab${bizTab === "mensajeria" ? " active" : ""}`} onClick={() => setBizTab("mensajeria")}>
          Mensajería
        </button>
      </div>

      {bizTab === "general" ? (
        <>
          <div className="detail-list mt">
            <div className="detail-row">
              <span className="muted">Dueño</span>
              <span style={{ fontWeight: 600 }}>{detail?.business.ownerEmail || biz.ownerEmail || "—"}</span>
            </div>
            <div className="detail-row">
              <span className="muted">Se unió</span>
              <span style={{ fontWeight: 600 }}>{fmtDate(biz.createdAt)}</span>
            </div>
            <div className="detail-row">
              <span className="muted">Plan vence</span>
              <span style={{ fontWeight: 600 }}>{biz.planExpiresAt ? fmtDate(biz.planExpiresAt) : "—"}</span>
            </div>
            <div className="detail-row">
              <span className="muted">Clientes</span>
              <span style={{ fontWeight: 600 }}>{biz.stats.clients}</span>
            </div>
            <div className="detail-row">
              <span className="muted">Última actividad</span>
              <span style={{ fontWeight: 600 }}>{fmtAgo(biz.lastActivityAt)}</span>
            </div>
            <div className="detail-row">
              <span className="muted">Sellos otorgados</span>
              <span style={{ fontWeight: 600 }}>{biz.stats.stampsGiven}</span>
            </div>
            <div className="detail-row">
              <span className="muted">Sellos (30 días)</span>
              <span style={{ fontWeight: 600 }}>{biz.stats.stamps30d}</span>
            </div>
            <div className="detail-row">
              <span className="muted">Miembros VIP · visitas (30 días)</span>
              <span style={{ fontWeight: 600 }}>
                {biz.stats.vipMembers} · {biz.stats.visits30d}
              </span>
            </div>
            <div className="detail-row">
              <span className="muted">Recompensas canjeadas</span>
              <span style={{ fontWeight: 600 }}>{biz.stats.redemptions}</span>
            </div>
          </div>

          {!detail ? (
            <p className="muted mt">Cargando…</p>
          ) : (
            <>
              <h4 style={{ margin: "16px 0 6px", fontSize: 13, textTransform: "uppercase", letterSpacing: 0.5, color: "var(--text-secondary)" }}>
                Tarjetas ({detail.cards.length})
              </h4>
              {detail.cards.map((c) => (
                <div key={c.id} className="cust-row">
                  <div>
                    <div style={{ fontWeight: 600 }}>{c.rewardDescription || "—"}</div>
                    <div className="muted">
                      {c.totalSlots} sellos · {c.isActive === false ? "desactivada" : "activa"}
                    </div>
                  </div>
                  <span aria-hidden style={{ width: 18, height: 18, borderRadius: 4, background: c.cardColor || "#ccc" }} />
                </div>
              ))}

              <h4 style={{ margin: "16px 0 6px", fontSize: 13, textTransform: "uppercase", letterSpacing: 0.5, color: "var(--text-secondary)" }}>
                Clientes ({detail.customers.length})
              </h4>
              {detail.customers.slice(0, 50).map((c) => (
                <div key={c.id} className="cust-row">
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600 }}>{c.customerName || "Cliente"}</div>
                    <div className="muted" style={{ fontSize: 13 }}>
                      {c.customerEmail || "—"}
                      {c.customerPhone ? ` · ${c.customerPhone}` : ""} · {c.currentStamps ?? 0} sellos
                    </div>
                  </div>
                  <span className="code-pill">{c.cardCode}</span>
                </div>
              ))}
              {detail.customers.length > 50 && <p className="muted mt">…y {detail.customers.length - 50} más</p>}

              {detail.program && (
                <>
                  <h4 style={{ margin: "16px 0 6px", fontSize: 13, textTransform: "uppercase", letterSpacing: 0.5, color: "var(--text-secondary)" }}>
                    Miembros VIP · {detail.program.name} ({detail.members.length})
                  </h4>
                  {detail.members.length === 0 ? (
                    <p className="muted">Aún no tiene socios.</p>
                  ) : (
                    <MembersList members={detail.members} onSelect={setMemberFor} />
                  )}
                </>
              )}
            </>
          )}

          {/* Last on the page, away from Entrar / Plan, so it isn't tapped by mistake. */}
          <div style={{ borderTop: "1px solid var(--border)", marginTop: 24, paddingTop: 14 }}>
            <button className="btn btn-sm" style={{ width: "auto", background: "#fdecea", color: "#c62828" }} onClick={onDelete}>
              Eliminar negocio
            </button>
          </div>
        </>
      ) : (
        <>
          {paidActive ? (
            <div className="mt" style={{ background: "var(--bg-soft)", border: "1px solid var(--border)", borderRadius: 12, padding: "12px 14px" }}>
              <div style={{ fontWeight: 600, fontSize: 14 }}>Controles</div>
              <p className="muted" style={{ fontSize: 13, margin: "4px 0 10px" }}>
                <strong>Reiniciar temporizador</strong> permite enviar de nuevo sin tocar el historial.{" "}
                <strong>Borrar historial</strong> elimina los mensajes mostrados abajo.
              </p>
              <div className="row" style={{ width: "auto", gap: 8, flexWrap: "wrap" }}>
                <button className="btn btn-sm btn-outline" style={{ width: "auto" }} onClick={() => resetBroadcast("timer")} disabled={resetBusy}>
                  Reiniciar temporizador
                </button>
                <button className="btn btn-sm btn-outline" style={{ width: "auto" }} onClick={() => resetBroadcast("history")} disabled={resetBusy}>
                  Borrar historial
                </button>
              </div>
              {resetMsg && <p className="muted" style={{ fontSize: 13, marginTop: 8, marginBottom: 0 }}>{resetMsg}</p>}
            </div>
          ) : (
            <p className="muted mt">Este negocio no tiene un plan pagado, no puede enviar mensajes.</p>
          )}

          <h4 style={{ margin: "16px 0 6px", fontSize: 13, textTransform: "uppercase", letterSpacing: 0.5, color: "var(--text-secondary)" }}>
            Mensajes enviados ({broadcasts.length})
          </h4>
          {!detail ? (
            <p className="muted">Cargando…</p>
          ) : broadcasts.length === 0 ? (
            <p className="muted">Aún no ha enviado mensajes.</p>
          ) : (
            broadcasts
              .slice()
              .reverse()
              .map((m) => (
                <div key={m.at} className="cust-row">
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600 }}>{m.message}</div>
                    <div className="muted" style={{ fontSize: 13 }}>
                      {new Date(m.at).toLocaleString("es-ES", { dateStyle: "medium", timeStyle: "short" })}
                    </div>
                  </div>
                </div>
              ))
          )}
        </>
      )}
    </div>
  );
}

/* ---------- DB / data-model viewer ---------- */
interface SchemaCol {
  collection: string;
  label: string;
  note?: string;
  count: number;
  fields: { name: string; type: string }[];
}

function DataView() {
  const [cols, setCols] = useState<SchemaCol[] | null>(null);
  const [err, setErr] = useState("");
  const [browse, setBrowse] = useState<{ collection: string; docs: Record<string, unknown>[] } | null>(null);
  const [busyCol, setBusyCol] = useState("");

  useEffect(() => {
    authedFetch("/api/admin/data")
      .then((r) => r.json().then((j) => ({ ok: r.ok, j })))
      .then(({ ok, j }) => (ok ? setCols(j.collections) : setErr(j.error || "Error")))
      .catch(() => setErr("No se pudo cargar."));
  }, []);

  async function openDocs(collection: string) {
    setBusyCol(collection);
    const res = await authedFetch(`/api/admin/data?collection=${encodeURIComponent(collection)}&limit=25`);
    const json = await res.json();
    setBusyCol("");
    if (res.ok) setBrowse({ collection, docs: json.docs });
  }

  if (err) return <div className="error-box mt">{err}</div>;
  if (!cols) return <p className="muted mt">Cargando…</p>;

  return (
    <div className="mt">
      {cols.map((c) => (
        <div key={c.collection} className="card" style={{ marginBottom: 12 }}>
          <div className="row spread" style={{ alignItems: "center" }}>
            <h3 style={{ fontSize: 16, margin: 0 }}>
              {c.label} <code className="code-pill" style={{ fontSize: 12 }}>{c.collection}</code>
            </h3>
            <div className="row" style={{ width: "auto", gap: 8, alignItems: "center" }}>
              <span className="muted" style={{ fontWeight: 700 }}>{c.count} docs</span>
              <button
                className="btn btn-sm btn-outline"
                style={{ width: "auto" }}
                onClick={() => openDocs(c.collection)}
                disabled={busyCol === c.collection || c.count === 0}
              >
                {busyCol === c.collection ? "…" : "Ver docs"}
              </button>
            </div>
          </div>
          {c.note && <p className="muted" style={{ fontSize: 13, margin: "6px 0 0" }}>{c.note}</p>}
          {c.fields.length > 0 && (
            <div style={{ marginTop: 10, display: "flex", flexWrap: "wrap", gap: 6 }}>
              {c.fields.map((f) => (
                <span key={f.name} style={{ fontSize: 12, background: "var(--bg-soft)", border: "1px solid var(--border)", borderRadius: 8, padding: "3px 8px" }}>
                  <strong>{f.name}</strong> <span className="muted">{f.type}</span>
                </span>
              ))}
            </div>
          )}
        </div>
      ))}

      {browse && (
        <div className="modal-overlay" onClick={() => setBrowse(null)}>
          <div className="modal-card" style={{ maxWidth: 680 }} onClick={(e) => e.stopPropagation()}>
            <div className="row spread" style={{ alignItems: "flex-start", marginBottom: 10 }}>
              <h3 style={{ margin: 0, fontSize: 18 }}>
                <code className="code-pill">{browse.collection}</code> · {browse.docs.length} docs
              </h3>
              <button className="modal-close" onClick={() => setBrowse(null)} aria-label="Cerrar">
                ✕
              </button>
            </div>
            {browse.docs.length === 0 ? (
              <p className="muted">Colección vacía.</p>
            ) : (
              browse.docs.map((d, i) => (
                <pre
                  key={(d.id as string) || i}
                  style={{
                    background: "var(--bg-soft)",
                    border: "1px solid var(--border)",
                    borderRadius: 10,
                    padding: 12,
                    fontSize: 12,
                    overflowX: "auto",
                    margin: "0 0 8px",
                  }}
                >
                  {JSON.stringify(d, null, 2)}
                </pre>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
