"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { isAuthApiError, type Session } from "@supabase/supabase-js";
import {
  AudioLines, Bell, CalendarDays, ChartNoAxesCombined, ChevronDown, CircleHelp, Globe2,
  LayoutDashboard, LogIn, LogOut, Menu, Mic, Package, Plus, ReceiptText,
  Settings as SettingsIcon, Store, Wallet, X,
} from "lucide-react";
import { api, dayLabel, loadWorkspace, supabase, type Dashboard, type Kind, type Service } from "../lib/data";
import { hasAuthLinkError } from "../lib/auth-link";
import { languages, speechLocale } from "../lib/languages";
import { PortalLanguage, portalAlert, portalCopy, portalExamples, portalTranslator, stockCommand, usePortalTranslation } from "../lib/portal-i18n";
import { Health, Hero, Metrics, SalesChart, Transactions } from "./dashboard";
import { AllTransactions, Credit, EntryForm, Insights, Inventory, Notice, RecordEditor, type EditableRecord } from "./operations";
import VoicePanel, { VoiceLanguagePicker } from "./voice-panel";

type View = "overview"|"sales"|"stock"|"money"|"insights"|"settings";
type Layer = "auth"|"welcome"|"entry"|"voice"|"alerts"|"help"|"record";
type AuthMode = "in"|"up"|"forgot"|"reset"|"resend";

const groups = [
  {label:"workspace",links:[["overview",LayoutDashboard],["sales",ReceiptText],["stock",Package],["money",Wallet]]},
  {label:"intelligence",links:[["insights",ChartNoAxesCombined]]},
  {label:"system",links:[["settings",SettingsIcon]]},
] as const;

const authTitles = {
  in:"Sign in",up:"Create your account",forgot:"Reset your password",reset:"Set a new password",resend:"Resend confirmation email",
};

function Dialog({ title, children, close, wide }: {title:string;children:ReactNode;close:()=>void;wide?:boolean}) {
  const { t }=usePortalTranslation();
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{dialog.current?.showModal();},[]);
  return <dialog ref={dialog} className={wide?"dialog wide":"dialog"} aria-labelledby="dialog-title"
    onCancel={e=>{e.preventDefault();close();}} onClick={e=>{if(e.target===e.currentTarget)close();}}>
    <div className="dialog-body">
      <header><h2 id="dialog-title">{title}</h2><button className="icon-button" aria-label={t("Close dialog")} onClick={close}><X size={20}/></button></header>
      {children}
    </div>
  </dialog>;
}

function Auth({ mode,setMode,onAuthed,linkError }: {mode:AuthMode;setMode:(mode:AuthMode)=>void;onAuthed:()=>void;linkError:string}) {
  const { t }=usePortalTranslation();
  const [email,setEmail]=useState("");
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [error,setError]=useState(linkError);
  const [resendSeconds,setResendSeconds]=useState(0);
  const resendDeadline=useRef(0);
  useEffect(()=>{
    if(!resendSeconds)return;
    const timer=setTimeout(()=>setResendSeconds(Math.max(0,Math.ceil((resendDeadline.current-Date.now())/1000))),1000);
    return ()=>clearTimeout(timer);
  },[resendSeconds]);
  function startResendWait(){resendDeadline.current=Date.now()+60_000;setResendSeconds(60);}
  function change(next:AuthMode){setMessage("");setError("");setMode(next);}
  async function auth(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    if(busy||(mode==="resend"&&Date.now()<resendDeadline.current))return;
    if(!supabase){setError("Supabase is not configured.");return;}
    const values=new FormData(e.currentTarget);
    const email=String(values.get("email")||"").trim(), password=String(values.get("password")||"");
    const redirectTo=window.location.origin+"/workspace";
    setBusy(true);setMessage("");setError("");
    try{
      if(mode==="forgot"){
        const {error}=await supabase.auth.resetPasswordForEmail(email,{redirectTo});
        if(error)throw error;
        setMessage("Check your email for a password reset link.");
      }else if(mode==="resend"){
        const {error}=await supabase.auth.resend({type:"signup",email,options:{emailRedirectTo:redirectTo}});
        if(error)throw error;
        startResendWait();
        setMessage("If confirmation is still needed, check your email for a new link.");
      }else if(mode==="reset"){
        const {error}=await supabase.auth.updateUser({password});
        if(error)throw error;
        onAuthed();
      }else if(mode==="up"){
        const {data,error}=await supabase.auth.signUp({email,password,options:{emailRedirectTo:redirectTo}});
        if(error)throw error;
        if(data.session)onAuthed();
        else {
          setMode("resend");
          startResendWait();
          setMessage("Check your email to confirm your account, then sign in.");
        }
      }else{
        const {data,error}=await supabase.auth.signInWithPassword({email,password});
        if(error)throw error;
        if(data.user.app_metadata.udyamvaani_demo===true){
          await supabase.auth.signOut({scope:"local"});
          window.location.assign("/demo/accounts");
          return;
        }
        onAuthed();
      }
    }catch(e){
      if(isAuthApiError(e)&&e.code==="email_not_confirmed"&&mode==="in"){
        setMode("resend");
        setError("Confirm your email first. You can request another confirmation link below.");
      }else if(isAuthApiError(e)&&e.status===429&&(mode==="up"||mode==="resend")){
        setMode("resend");
        startResendWait();
        setError(e.code==="over_email_send_rate_limit"
          ?"The email sending limit was reached. Try again later."
          :"Too many requests. Wait before requesting another confirmation link.");
      }else setError((e as Error).message);
    }
    finally{setBusy(false);}
  }
  return <form className="form" onSubmit={auth}>
    {mode==="in" && <p className="form-note">{t("Sign in with your email to open your own shop workspace.")}</p>}
    {mode==="resend" && <p className="form-note">{t("Check your spam folder and make sure the email address is correct.")}</p>}
    {error&&<Notice>{t(error)}</Notice>}{message&&<div className="success-inline" role="status">{t(message)}</div>}
    {mode!=="reset"&&<label>{t("Email")}<input autoComplete="email" name="email" type="email" placeholder="you@example.com" value={email} onChange={e=>setEmail(e.target.value)} required/></label>}
    {mode!=="forgot"&&mode!=="resend"&&<label>{t("Password")}<input autoComplete={mode==="in"?"current-password":"new-password"} name="password" type="password" minLength={mode==="in"?1:8} required/></label>}
    <button className="primary" disabled={busy||(mode==="resend"&&resendSeconds>0)}>
      {busy?t("Please wait…"):mode==="forgot"?t("Send reset link"):t(authTitles[mode])}
      {mode==="resend"&&resendSeconds>0&&` (${resendSeconds}s)`}
    </button>
    {mode!=="reset"&&<div className="inline-actions auth-links">
      {mode==="in"?<><button type="button" className="text-button" disabled={busy} onClick={()=>change("up")}>{t("Create an account")}</button>
        <button type="button" className="text-button" disabled={busy} onClick={()=>change("forgot")}>{t("Forgot password?")}</button></>
        :<button type="button" className="text-button" disabled={busy} onClick={()=>change("in")}>{t("Back to sign in")}</button>}
      {(mode==="in"||mode==="up")&&<button type="button" className="text-button" disabled={busy} onClick={()=>change("resend")}>{t("Resend confirmation email")}</button>}
    </div>}
  </form>;
}

function Onboarding({ token,onCreated }: {token:string;onCreated:(result:Dashboard)=>void}) {
  const [error,setError]=useState("");
  const { t }=usePortalTranslation();
  const [busy,setBusy]=useState(false);
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();setError("");setBusy(true);
    const form=new FormData(e.currentTarget);
    try {
      onCreated(await api<Dashboard>("business",token,"POST",{
        name:form.get("name"),cash:Number(form.get("cash")||0),
      }));
    }catch(e){setError((e as Error).message);}
    finally{setBusy(false);}
  }
  return <form className="form" onSubmit={submit}>
    {error&&<Notice>{t(error)}</Notice>}
    <label>{t("Shop name")}<input name="name" maxLength={80} required/></label>
    <label>{t("Opening cash and UPI balance (₹)")}<input name="cash" type="number" min="0" step="0.01" defaultValue="0" required/></label>
    <button className="primary" disabled={busy}>{busy?t("Creating shop…"):t("Create shop")}</button>
  </form>;
}

export default function Workspace({ demo = false }: {demo?:boolean}) {
  const [view,setView]=useState<View>("overview");
  const [layer,setLayer]=useState<Layer|null>(null);
  const [menu,setMenu]=useState(false);
  const [session,setSession]=useState<Session|null>(null);
  const [authMode,setAuthMode]=useState<AuthMode>("in");
  const [authLinkError,setAuthLinkError]=useState("");
  const [demoData,setDemoData]=useState<Dashboard|null>(null);
  const [live,setLive]=useState<Dashboard|null>(null);
  const [initializing,setInitializing]=useState(!demo);
  const [service,setService]=useState<Service|null>();
  const [needsShop,setNeedsShop]=useState(false);
  const [language,setLanguage]=useState("en");
  const [voiceLanguage,setVoiceLanguage]=useState("auto");
  const [entry,setEntry]=useState<{kind:Kind;party?:string}>({kind:"sale"});
  const [voice,setVoice]=useState({initial:"",autoStart:false,productEntry:false});
  const [record,setRecord]=useState<EditableRecord|null>(null);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [reload,setReload]=useState(0);
  const activeUser=useRef<string|undefined>(undefined);
  const token=session?.access_token;
  const data=demo?demoData:live;
  const t=portalTranslator(language);
  const copy=portalCopy(language,t);
  const example=portalExamples(language);
  const locale=speechLocale(language);
  const direction=["ks","sd","ur"].includes(language)?"rtl":"ltr";

  useEffect(()=>{
    const preferred=localStorage.getItem("udyam-language");
    if(preferred && languages.some(([id])=>id===preferred))setLanguage(preferred);
    const preferredVoice=localStorage.getItem("udyam-voice-language");
    if(preferredVoice && languages.some(([id])=>id===preferredVoice))setVoiceLanguage(preferredVoice);
    const restore=()=>{
      const candidate=location.hash.slice(1);
      if(groups.some(group=>group.links.some(([key])=>key===candidate)))setView(candidate as View);
      else setView("overview");
    };
    restore();window.addEventListener("hashchange",restore);
    if("serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js").catch(()=>{});
    const opensSignIn=new URLSearchParams(location.search).get("sign-in")==="1";
    if(!demo && supabase && hasAuthLinkError(location.search,location.hash)){
      setAuthLinkError("This email link is invalid or has expired. Sign in or request a fresh link.");
      setLayer("auth");
      history.replaceState(history.state,"",location.pathname);
    }
    const subscription=demo?undefined:supabase?.auth.onAuthStateChange((event,next)=>{
      if(activeUser.current!==next?.user.id){
        activeUser.current=next?.user.id;
        setLive(null);setNeedsShop(false);setError("");
      }
      setSession(next);setInitializing(false);
      if(event==="PASSWORD_RECOVERY"){setAuthMode("reset");setLayer("auth");}
      else if(event==="INITIAL_SESSION" && !next && opensSignIn){setAuthMode("in");setLayer("auth");}
    }).data.subscription;
    if(!supabase)setInitializing(false);
    return ()=>{subscription?.unsubscribe();window.removeEventListener("hashchange",restore);};
  },[demo]);

  useEffect(()=>{
    const controller=new AbortController();
    const {signal}=controller;
    if(demo) loadWorkspace<Dashboard>("demo",signal)
      .then(value=>{if(!signal.aborted){setDemoData(value);setError("");}})
      .catch(e=>{if(!signal.aborted)setError(e.message);});
    else loadWorkspace<Service>("health",signal)
      .then(value=>{if(!signal.aborted)setService(value);})
      .catch(()=>{if(!signal.aborted)setService(null);});
    return ()=>controller.abort();
  },[demo,reload]);

  useEffect(()=>{
    if(!token){setLive(null);return;}
    const controller=new AbortController();
    const {signal}=controller;
    loadWorkspace<Dashboard|null>("business/dashboard",signal,token).then(value=>{
      if(signal.aborted)return;
      setLive(value);setNeedsShop(value===null);setError("");
      if(value===null)setLayer(current=>current==="auth"?current:"welcome");
    }).catch(e=>{if(!signal.aborted)setError(e.message);});
    return ()=>controller.abort();
  },[token,reload]);

  useEffect(()=>{
    const documentLanguage=document.documentElement.lang;
    document.documentElement.lang=locale;
    return ()=>{document.documentElement.lang=documentLanguage;};
  },[locale]);

  useEffect(()=>{
    if(!notice)return;
    const timer=setTimeout(()=>setNotice(""),3400);
    return ()=>clearTimeout(timer);
  },[notice]);

  function show(view:View) {
    setView(view);setMenu(false);
    if(location.hash.slice(1)!==view)location.hash=view;
    window.scrollTo({top:0});
  }

  function lang(next:string) {
    setLanguage(next);localStorage.setItem("udyam-language",next);
  }

  function chooseVoiceLanguage(next:string) {
    setVoiceLanguage(next);localStorage.setItem("udyam-voice-language",next);
  }

  function openAuth(){setAuthLinkError("");setAuthMode("in");setLayer("auth");}
  function openSetup(){setLayer("welcome");}
  function openVoice(initial="",autoStart=false,productEntry=false){setVoice({initial,autoStart,productEntry});setLayer("voice");}
  function openEntry(kind:Kind,party?:string){setEntry({kind,party});setLayer("entry");}
  function editRecord(next:EditableRecord){setRecord(next);setLayer("record");}
  function add(kind:Kind="sale",party?:string){
    if(!token){openAuth();return;}
    if(!live){openSetup();return;}
    if(kind==="product")openVoice("",false,true);
    else openEntry(kind,party);
  }
  function saved(){setReload(n=>n+1);setNotice("Saved to your shop records.");}
  function onAuth(){setLayer(null);setReload(n=>n+1);}

  async function signOut() {
    const response=await supabase?.auth.signOut({scope:"local"});
    if(response?.error){setError(response.error.message);return;}
    setLive(null);setLayer(null);setError("");show("overview");
  }

  const date=data?.today ? dayLabel(data.today,"long",locale) : "";
  const currentShop=data?.shop.name || t("Your shop");
  const product=data?.products[0]?.name;
  const setupPrompt=needsShop && <div className="empty"><Store size={30}/><p>{t("Your shop is ready to set up.")}</p>
    <button className="primary" onClick={openSetup}>{t("Set up your shop")}</button></div>;
  const showNavigation=demo || Boolean(session);
  const brandIcon=<span className="brand-icon"><AudioLines size={24} strokeWidth={2.25}/></span>;
  const brandName=<b><bdi>UdyamVaani<span className="brand-ai"> AI</span></bdi></b>;
  const titles:Record<Layer,string>={auth:t(authTitles[authMode]),welcome:t("Set up your shop"),entry:copy.newEntry,
    voice:voice.productEntry?t("Add product"):copy.voice,alerts:t("Business alerts"),help:t("About UdyamVaani"),record:t(record?.kind==="product"?"Edit product":"Edit note")};
  return <PortalLanguage.Provider value={language}><div className={showNavigation?"app-shell":"app-shell guest-shell"} lang={locale} dir={direction}>
    <a className="skip" href="#main">{t("Skip to content")}</a>
    {showNavigation&&<aside className={"sidebar "+(menu?"is-open":"")}>
      <Link className="brand" href="/" aria-label="UdyamVaani AI">
        {brandIcon}<span>{brandName}<small>{t("Merchant workspace")}</small></span>
      </Link>
      <nav aria-label={t("Main navigation")} className="nav">
        {groups.map(group=><div key={group.label} className="nav-group">
          <p>{copy[group.label]}</p>
          {group.links.map(([id,Icon])=><button key={id} className={view===id?"nav-link active":"nav-link"}
            aria-current={view===id?"page":undefined} onClick={()=>show(id)}><Icon size={19} strokeWidth={1.8}/><span>{copy[id]}</span>
            {view===id&&<i/>}</button>)}
        </div>)}
      </nav>
      <div className="side-bottom">
        <button className="nav-link help" onClick={()=>{setLayer("help");setMenu(false);}}><CircleHelp size={19}/><span>{t("Help & about")}</span></button>
        <div className="shop-info"><span className="shop-icon"><Store size={19}/></span><div><b dir="auto">{currentShop}</b>{!demo&&<small>{copy.live}</small>}</div></div>
      </div>
    </aside>}
    {showNavigation&&menu&&<button className="mobile-scrim" aria-label={t("Close menu")} onClick={()=>setMenu(false)}/>}
    <div className="workspace">
      <header className="topbar">
        {showNavigation?<div className="top-start"><button className="icon-button mobile-menu" aria-label={t("Open menu")} onClick={()=>setMenu(true)}><Menu size={22}/></button>
          <div className="crumb"><span>{demo?copy.demo:t("Workspace")}</span><i/> <b>{copy[view]}</b></div></div>
          :<Link className="brand" href="/">{brandIcon}{brandName}</Link>}
        <div className="top-actions">
          <label className="select-wrap lang-select" title={copy.language}><Globe2 size={17}/><select aria-label={copy.language} value={language} onChange={e=>lang(e.target.value)}>
          {languages.map(([id,name,native])=><option key={id} value={id}>{id==="en"?name:native+" · "+name}</option>)}</select><ChevronDown size={15}/></label>
          {session&&<><button className="icon-button bell" aria-label={t("Business alerts")} onClick={()=>setLayer("alerts")}><Bell size={19}/>{Boolean(data?.alerts.length)&&<i/>}</button>
            <span className="header-divider"/></>}
          {demo?<a className="sign-in" href="/workspace"><LogIn size={17}/>{t("My shop")}</a>
            :session&&<button className="avatar" onClick={()=>show("settings")} aria-label={t("Account settings")}>{currentShop.slice(0,1).toUpperCase()}</button>}
        </div>
      </header>
      <main id="main" className="content" aria-busy={initializing}>
        {error&&<Notice>{t(error)} <button className="text-button" onClick={()=>{setError("");setReload(n=>n+1);}}>{t("Retry")}</button></Notice>}
        {demo&&<p className="demo-status">{t("Sample data · Read-only")}</p>}
        {!demo&&!initializing&&!session ? <section className="card access-panel">
          <span className="icon-chip green"><Store size={20}/></span>
          <h1>{t("Open your shop")}</h1>
          <p>{t(supabase ? "Sign in to see your inventory, sales, and cash flow." : "Supabase is not configured.")}</p>
          <div>{supabase ? <button className="primary" onClick={openAuth}>{copy.signIn}</button>
            : <a className="primary" href="/demo">{t("View demo")}</a>}</div>
        </section> : view==="settings"&&!initializing ? <div className="page-stack">
            <div className="page-title"><div><h1>{copy.settings}</h1><p>{t("Manage your shop name, account, and voice preferences.")}</p></div></div>
            {session&&data&&<section className="card panel settings-card"><div className="panel-head"><div><h2>{t("Shop profile")}</h2><p>{currentShop}</p></div><span className="icon-chip green"><Store size={18}/></span></div>
              <form className="form" key={data.shop.name} onSubmit={async e=>{
                e.preventDefault();const form=new FormData(e.currentTarget);
                try{await api("business",token,"PATCH",{name:form.get("name")},data.shop.id);setReload(n=>n+1);setNotice("Shop name saved.");}
                catch(e){setError((e as Error).message);}
              }}><label>{t("Shop name")}<input name="name" defaultValue={currentShop} maxLength={80} required/></label><button className="primary">{t("Save profile")}</button></form></section>}
            <section className="card panel settings-card"><div className="panel-head"><h2>{copy.language}</h2></div>
              <select aria-label={copy.language} value={language} onChange={e=>lang(e.target.value)}>
                {languages.map(([id,name,native])=><option key={id} value={id}>{name} · {native}</option>)}</select>
            </section>
            {session&&<section className="card panel settings-card"><div className="panel-head"><h2>{t("Voice input language")}</h2></div>
              <VoiceLanguagePicker value={voiceLanguage} onChange={chooseVoiceLanguage}/>
              {!service?.cloud_asr&&<p className="form-note">{t("Browser speech uses the languages and voices available on this device.")}</p>}
            </section>}
            {session&&<section className="card panel settings-card"><div className="panel-head"><div><h2>{t("Account")}</h2><p>{session.user.email}</p></div></div><button className="secondary" onClick={()=>void signOut()}><LogOut size={17}/>{t("Sign out")}</button></section>}
            {setupPrompt}
          </div> : data && !initializing ? <>
          {view==="overview"&&<div className="page-stack">
            <div className="page-title overview-title"><div><p className="today"><CalendarDays size={15}/>{date}</p><h1>{copy.greeting}</h1><p>{copy.subtitle}</p></div>
              {!demo&&<button className="primary new-entry" onClick={()=>add()}><Plus size={19}/>{copy.newEntry}</button>}</div>
            <Hero copy={copy} onStart={()=>openVoice("",true)} onSale={demo?undefined:()=>openVoice()}
              stockLabel={demo?copy.check:product?copy.checkStock:undefined}
              onStock={()=>openVoice(demo?example[1]:stockCommand(language,product ?? ""))}
              onForecast={()=>openVoice(example[2])}/>
            <Metrics data={data} copy={copy}/>
            <div className="dashboard-grid"><SalesChart data={data} copy={copy}/><Health data={data} copy={copy} onDetails={()=>show("insights")}/></div>
            <Transactions entries={data.entries.slice(0,5)} copy={copy} onAll={()=>show("sales")} onEdit={token?row=>editRecord({kind:"transaction",row}):undefined}/>
          </div>}
          {view==="sales"&&<AllTransactions data={data} onAdd={demo?undefined:()=>add()} onEdit={token?editRecord:undefined}/>}
          {view==="stock"&&<Inventory data={data} onAdd={demo?undefined:add} onEdit={token?editRecord:undefined}
            onRemove={token && !demo ? async product=>{
              await api("business/products/"+product.id,token,"DELETE",undefined,data.shop.id);
              setLive(current=>current?.shop.id===data.shop.id ? {...current,products:current.products.filter(p=>p.id!==product.id)} : current);
              setReload(n=>n+1);
              setNotice("Product removed from inventory.");
            } : undefined}/>}
          {view==="money"&&<Credit data={data} onAdd={demo?undefined:add} onEdit={token?editRecord:undefined}/>}
          {view==="insights"&&<Insights key={data.shop.id} data={data} token={token} demo={demo}/>}
        </> : needsShop ? setupPrompt
          : !error&&<div className="loading" role="status"><span/><p>{session ? t("Opening your shop…") : t("Loading workspace…")}</p></div>}
      </main>
      {data && view!=="overview" && <button className="floating-voice" aria-label={copy.voice} onClick={()=>openVoice("",true)}><Mic size={23}/></button>}
    </div>
    {notice&&<div className="toast" role="status">{t(notice)}</div>}
    {layer&&<Dialog key={layer} title={titles[layer]} close={()=>setLayer(null)} wide={layer==="voice"}>
      {layer==="auth"&&<Auth mode={authMode} setMode={setAuthMode} onAuthed={onAuth} linkError={authLinkError}/>}
      {layer==="welcome"&&token&&<Onboarding token={token} onCreated={result=>{setLive(result);setLayer(null);setNeedsShop(false);setError("");setNotice("Your shop is ready.");}}/>}
      {layer==="entry"&&data&&token&&<EntryForm data={data} token={token} starting={entry.kind} initialParty={entry.party} onSaved={saved} onClose={()=>setLayer(null)}/>}
      {layer==="record"&&record&&data&&token&&<RecordEditor record={record} token={token} shop={data.shop.id} onSaved={()=>{saved();setLayer(null);}}/>}
      {layer==="voice"&&data&&<VoicePanel data={data} token={token} demo={demo} language={language} voiceLanguage={voiceLanguage}
        onVoiceLanguage={chooseVoiceLanguage} copy={copy} service={service} onSaved={saved}
        onInventory={token?()=>{setLayer(null);show("stock");}:undefined}
        onManualEntry={voice.productEntry?()=>openEntry("product"):undefined} {...voice}/>}
      {layer==="alerts"&&<div className="alerts dialog-alerts">
        {data?.alerts.length ? data.alerts.map(a=>{
          const alert=portalAlert(a,t,locale);
          return <div key={a.title} className={"alert "+a.kind}><span className="alert-icon">{a.kind==="stock"?<Package size={17}/>:<Wallet size={17}/>}</span>
            <div><b>{alert.title}</b><p>{alert.detail}</p></div></div>;
        }) : <p className="form-note">{t("There are no alerts right now.")}</p>}
        <button className="secondary" onClick={()=>{show("insights");setLayer(null);}}>{t("Open business insights")}</button></div>}
      {layer==="help"&&<div className="help-content"><p>{t("UdyamVaani helps kirana shops record sales, manage stock and plan cash flow in the language they speak.")}</p>
        <p>{t("Review the details before you save an entry.")}</p>
        {demo&&<a className="text-button" href="/demo/accounts">{t("Demo account sign-in")}</a>}
        <a className="text-button" href="/about">{t("About the project")}</a></div>}
    </Dialog>}
  </div></PortalLanguage.Provider>;
}

