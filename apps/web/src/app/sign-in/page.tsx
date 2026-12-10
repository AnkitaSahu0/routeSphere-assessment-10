"use client";
import Link from "next/link";
import { FormEvent, useState } from "react";
import { ArrowLeft, ArrowRight, Route } from "lucide-react";
import { API, API_CONFIGURED } from "../../lib/api";

export default function SignIn() {
  const [mode, setMode] = useState<"login"|"create">("login");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!API_CONFIGURED) { setError("Hosted sign-in is waiting for the production API and database connection. Please try again after deployment setup is complete."); return; }
    setBusy(true); setError("");
    const data = Object.fromEntries(new FormData(e.currentTarget).entries());
    try {
      if (mode === "create" && String(data.password).length < 12) throw new Error("Use at least 12 characters for your password.");
      if (mode === "create" && !data.name) data.name = data.organization;
      const res = await fetch(`${API}/v1/auth/${mode === "login" ? "login" : "register"}`, { method:"POST", credentials:"include", headers:{"content-type":"application/json"}, body:JSON.stringify(data) });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message ?? "Could not connect. Please try again.");
      location.href = "/workspace";
    } catch (err) { setError(err instanceof Error ? err.message : "Something went wrong."); }
    finally { setBusy(false); }
  }
  return <main className="auth-shell"><div className="auth-aside"><Link className="brand" href="/"><span className="brand-mark"><Route size={20}/></span><span>route<span className="brand-light">sphere</span></span></Link><div className="auth-aside-copy"><span className="eyebrow"><span className="live-dot"/> THE ROUTE AHEAD, CLEAR</span><h1>Good work<br/>moves <em>together.</em></h1><p>Bring your operation into view. Start with your own workspace, then invite the people who keep it moving.</p></div><div className="auth-aside-foot"><span>FLEET · DISPATCH · DELIVERY</span><span>01 / 01</span></div><div className="auth-artline"/></div><section className="auth-main"><Link className="back-home" href="/"><ArrowLeft size={16}/> Back to home</Link><div className="auth-card"><div className="auth-mobile-brand"><span className="brand-mark"><Route size={18}/></span> route<span className="brand-light">sphere</span></div><span className="section-kicker">{mode === "login" ? "YOUR OPERATIONS DESK" : "A BETTER WAY TO MOVE"}</span><h2>{mode === "login" ? "Welcome back." : "Start your workspace."}</h2><p className="auth-intro">{mode === "login" ? "Sign in to pick up where your team left off." : "Create an organization workspace. You will be its first fleet administrator."}</p><form onSubmit={submit} className="auth-form">{mode === "create" && <><label>Your name<input name="name" placeholder="e.g. Jordan Lee" required minLength={2}/></label><label>Organization name<input name="organization" placeholder="e.g. Northstar Logistics" required minLength={2}/></label></>}<label>Work email<input name="email" type="email" placeholder="you@company.com" autoComplete="email" required/></label><label>Password<input name="password" type="password" placeholder="At least 12 characters" autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={mode === "login" ? 1 : 12} required/></label>{error && <div className="form-error" role="alert">{error}</div>}<button className="button button-primary auth-submit" disabled={busy}>{busy ? "One moment…" : mode === "login" ? "Sign in" : "Create workspace"}<ArrowRight size={17}/></button></form><div className="auth-switch">{mode === "login" ? <>New to RouteSphere? <button onClick={()=>setMode("create")}>Create a workspace</button></> : <>Already set up? <button onClick={()=>setMode("login")}>Sign in</button></>}</div><div className="auth-note">Your workspace starts empty. No sample accounts or placeholder shipments are added.</div></div><div className="auth-legal">RouteSphere workspace access <span>Secure sign-in</span></div></section></main>;
}
