import { FormEvent, useState } from "react";
import { Navigate, Route, Routes, useNavigate, useParams } from "react-router-dom";
import { errorText, login, tokens } from "@/api/client";
import { useMe } from "@/api/hooks";
import { Layout } from "@/components/Layout";
import { canRead, NAV } from "@/config/nav";
import { PAGES } from "@/pages/registry";
import { SiteAbout, SiteHome, SiteLayout, SiteStory, SiteTheme, SiteThemes, SiteWards } from "@/pages/site";

function Login() {
  const nav = useNavigate();
  const [u, setU] = useState("");
  const [p, setP] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      await login(u, p);
      nav("/home/overview");
    } catch (x) {
      setErr(errorText(x));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="login">
      <form onSubmit={submit}>
        <h1 style={{ fontSize: 26 }}>ReLISA MRV</h1>
        <p className="sub" style={{ margin: 0 }}>Landscape restoration monitoring, reporting and verification</p>
        <label>Username<input autoComplete="username" value={u} onChange={(e) => setU(e.target.value)} required /></label>
        <label>Password<input type="password" autoComplete="current-password" value={p} onChange={(e) => setP(e.target.value)} required /></label>
        <button className="btn p" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
        {err && <p className="err">{err}</p>}
        <a href="/site">Back to the public site</a>
      </form>
    </div>
  );
}

function Guard({ children }: { children: JSX.Element }) {
  const me = useMe();
  if (!tokens.access) return <Navigate to="/login" replace />;
  if (me.isLoading) return <p className="empty">Loading…</p>;
  if (me.error) return <Navigate to="/login" replace />;
  return children;
}

function PageRoute() {
  const { mod = "home", sub = "" } = useParams();
  const me = useMe();
  const module = NAV.find((m) => m.id === mod);
  const Page = PAGES[`${mod}/${sub}`];
  if (!module || !Page) {
    const first = module?.subs[0]?.id;
    return first ? <Navigate to={`/${mod}/${first}`} replace /> : <Navigate to="/home/overview" replace />;
  }
  if (!canRead(me.data?.can_read, module.api)) {
    const own = NAV.find((m) => canRead(me.data?.can_read, m.api));
    if (own && mod === "home") return <Navigate to={`/${own.id}/${own.subs[0].id}`} replace />;
    return <p className="empty">Your role ({me.data?.role}) does not include {module.label}.</p>;
  }
  return <Page />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/public" element={<Navigate to="/site/wards" replace />} />
      <Route path="/site" element={<SiteLayout />}>
        <Route index element={<SiteHome />} />
        <Route path="themes" element={<SiteThemes />} />
        <Route path="theme/:id" element={<SiteTheme />} />
        <Route path="story" element={<SiteStory />} />
        <Route path="wards" element={<SiteWards />} />
        <Route path="about" element={<SiteAbout />} />
      </Route>
      <Route path="/" element={<Navigate to={tokens.access ? "/home/overview" : "/site"} replace />} />
      <Route element={<Guard><Layout /></Guard>}>
        <Route path="/:mod/:sub" element={<PageRoute />} />
        <Route path="/:mod" element={<PageRoute />} />
      </Route>
      <Route path="*" element={<Navigate to={tokens.access ? "/home/overview" : "/site"} replace />} />
    </Routes>
  );
}
