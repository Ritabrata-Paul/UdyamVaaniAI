"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import Link from "next/link";
import { AudioLines, LogOut, Package, ReceiptText, ShieldCheck, Store, UsersRound } from "lucide-react";
import { api, getDemoAuth } from "../lib/data";
import { Notice } from "./operations";

type DemoRole = "admin" | "merchant";
type AdminOverview = {
  accounts: {email:string;role:DemoRole}[];
  shop:string;
  products:number;
  transactions:number;
};

function AdminPanel({data}: {data:AdminOverview}) {
  return <div className="page-stack">
    <div className="page-title"><div><h1>Demo super admin</h1><p>View the demo accounts and sample shop activity.</p></div></div>
    <div className="finance-cards demo-admin-metrics">
      {[
        {label:"Demo accounts",value:data.accounts.length,Icon:UsersRound},
        {label:"Sample products",value:data.products,Icon:Package},
        {label:"Sample transactions",value:data.transactions,Icon:ReceiptText},
      ].map(({label,value,Icon})=><div className="card finance-card" key={label}>
        <span className="icon-chip green"><Icon size={19}/></span><span>{label}</span><strong>{value}</strong>
      </div>)}
    </div>
    <section className="card">
      <div className="panel"><h2>Demo account access</h2></div>
      <div className="table-scroll"><table>
        <thead><tr><th scope="col">Email</th><th scope="col">Role</th></tr></thead>
        <tbody>{data.accounts.map(row=><tr key={row.email}>
          <td>{row.email}</td><td>{row.role==="admin"?"Super admin demo":"Merchant demo"}</td>
        </tr>)}</tbody>
      </table></div>
    </section>
    <section className="card panel"><div className="panel-head"><div><h2>{data.shop}</h2><p>Sample shop</p></div>
      <span className="icon-chip green"><Store size={18}/></span></div>
      <Link className="secondary" href="/demo">Open sample shop</Link>
    </section>
  </div>;
}

export default function DemoAccounts() {
  const [session,setSession]=useState<Session|null>(null);
  const [initializing,setInitializing]=useState(true);
  const [access,setAccess]=useState<{token:string;role:DemoRole;admin?:AdminOverview}>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const token=session?.access_token;
  const account=access?.token===token?access:undefined;

  useEffect(()=>{
    const client=getDemoAuth();
    if(!client){setInitializing(false);return;}
    const {data:{subscription}}=client.auth.onAuthStateChange((_event,current)=>{
      setSession(current);setInitializing(false);
    });
    return ()=>subscription.unsubscribe();
  },[]);

  useEffect(()=>{
    if(!token)return;
    let alive=true;
    async function resolveAccount(accessToken:string) {
      const {role}=await api<{role:DemoRole}>("demo/session",accessToken);
      const admin=role==="admin"?await api<AdminOverview>("demo/admin",accessToken):undefined;
      if(alive)setAccess({token:accessToken,role,admin});
    }
    resolveAccount(token).catch(e=>{if(alive)setError((e as Error).message);});
    return ()=>{alive=false;};
  },[token]);

  async function signIn(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();setError("");setBusy(true);
    const form=new FormData(event.currentTarget);
    try {
      const client=getDemoAuth();
      if(!client)throw new Error("Demo sign-in is unavailable.");
      const {error:loginError}=await client.auth.signInWithPassword({
        email:String(form.get("email") || "").trim(),password:String(form.get("password") || ""),
      });
      if(loginError)throw loginError;
    }catch(e){setError((e as Error).message);}
    finally{setBusy(false);}
  }

  async function signOut() {
    const result=await getDemoAuth()?.auth.signOut({scope:"local"});
    if(result?.error){setError(result.error.message);return;}
    setAccess(undefined);setError("");
  }

  return <main className="about">
    <header>
      <Link className="brand" href="/"><span className="brand-icon"><AudioLines size={24}/></span>
        <span><b>UdyamVaani<span className="brand-ai"> AI</span></b></span></Link>
      <div className="inline-actions"><Link className="secondary" href="/demo">Back to demo</Link>
        {session&&<button className="secondary" onClick={()=>void signOut()}><LogOut size={16}/>Sign out</button>}</div>
    </header>
    <div className="demo-banner"><strong>Demo accounts</strong><span>Sample data · Read-only</span></div>
    {error&&<Notice>{error}</Notice>}
    {initializing||(token&&!account&&!error)?<div className="loading" role="status"><span/><p>Checking demo access…</p></div>
      :account?.admin?<AdminPanel data={account.admin}/>
      :account?.role==="merchant"?<section className="card access-panel">
        <span className="icon-chip green"><Store size={20}/></span>
        <h1>Demo merchant</h1>
        <p>Signed in as {session?.user.email}. Explore the sample shop’s inventory, transactions, and cash flow.</p>
        <div><Link className="primary" href="/demo">Open merchant demo</Link></div>
      </section>:<section className="card access-panel">
        <span className="icon-chip green"><ShieldCheck size={20}/></span>
        <h1>Demo sign-in</h1>
        <p>Use the demo credentials for the admin or merchant account.</p>
        <form className="form" onSubmit={signIn}>
          <label>Email<input name="email" type="email" autoComplete="username" required/></label>
          <label>Password<input name="password" type="password" autoComplete="current-password" required/></label>
          <button className="primary" disabled={busy}>{busy?"Signing in…":"Sign in"}</button>
        </form>
      </section>}
  </main>;
}
