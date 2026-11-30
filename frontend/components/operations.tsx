"use client";

import { useRef, useState, type FormEvent } from "react";
import {
  Banknote, CircleAlert, Download, Package, Plus, Search, UserRound, Wallet, X,
} from "lucide-react";
import { api, currency, dayLabel, entryLabels, type Action, type ActionInput, type Balance, type Dashboard, type Entry, type Forecast, type Kind, type Product } from "../lib/data";
import { paymentLabel, usePortalTranslation } from "../lib/portal-i18n";
import { ForecastGraph, InsightAssumptions, Transactions } from "./dashboard";

export function Notice({ children }: {children:React.ReactNode}) {
  return <div className="notice" role="alert"><CircleAlert size={17}/><span>{children}</span></div>;
}

export function ActionSummary({ action }: {action:Action}) {
  const { t }=usePortalTranslation();
  const s=action.summary;
  const product=s.kind==="product";
  return <div className="action-summary">
    <div><span>{t(product?"Product name":entryLabels[s.kind])}</span><b>{s.label}</b></div>
    {s.party && s.party !== s.label && <div><span>{t("Account")}</span><b>{s.party}</b></div>}
    {s.quantity != null && <div><span>{t(product?"Opening stock":"Quantity")}</span><b>{s.quantity} {s.unit}</b></div>}
    {s.unit_cost != null && <div><span>{t("Cost per unit (₹)")}</span><b>{new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",minimumFractionDigits:0,maximumFractionDigits:4}).format(s.unit_cost)}</b></div>}
    {s.unit_price != null && <div><span>{t(product?"Selling price per unit (₹)":"Unit price")}</span><b>{currency(s.unit_price,true)}</b></div>}
    {s.threshold != null && <div><span>{t("Reorder level")}</span><b>{s.threshold} {s.unit}</b></div>}
    {s.lead_days != null && <div><span>{t("Supplier lead time (days)")}</span><b>{s.lead_days}</b></div>}
    {Boolean(s.aliases?.length) && <div><span>{t("Other product names (optional)")}</span><b>{s.aliases?.join(", ")}</b></div>}
    {s.amount > 0 && <div><span>{t("Total")}</span><b>{currency(s.amount,true)}</b></div>}
    {s.payment && <div><span>{t("Payment")}</span><b className="capitalize">{paymentLabel(s.payment,t)}</b></div>}
    {!product && s.stock_after != null && <div><span>{t("Stock after save")}</span><b>{s.stock_after} {s.unit}</b></div>}
  </div>;
}

export function EntryForm({ data, starting, initialParty, initialAction, token, onSaved, onClose }: {
  data:Dashboard; starting:Kind; initialParty?:string; initialAction?:ActionInput; token:string; onSaved:()=>void; onClose:()=>void;
}) {
  const { t }=usePortalTranslation();
  const [kind,setKind]=useState(starting);
  const [productId,setProductId]=useState(initialAction?.product_id || "");
  const [payment,setPayment]=useState(initialAction?.payment || "cash");
  const [proposal,setProposal]=useState<Action | null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const id=useRef<{payload:string; uuid:string} | null>(null);
  const purchase=kind==="purchase", product=kind==="product", stock=kind==="stock";
  const productBased=kind==="sale" || purchase || stock;
  const partyNeeded=kind==="credit" || kind==="collect" || kind==="pay_supplier" || (productBased && !stock && payment==="credit");
  const methodNeeded=productBased&&!stock || ["expense","collect","pay_supplier"].includes(kind);
  const selected=data.products.find(p=>p.id===productId);
  const previous=initialAction?.kind===kind?initialAction:undefined;
  const eligible=data.balances.filter(row=>row.side===(kind==="pay_supplier"?"supplier":"customer"));

  async function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const values=new FormData(e.currentTarget);
    const action:ActionInput={kind};
    for(const field of ["product_id","unit","label","party","payment","due_on"] as const) {
      const value=String(values.get(field) || "").trim();
      if(value) action[field]=value;
    }
    for(const field of ["quantity","unit_price","unit_cost","threshold","amount","lead_days"] as const) {
      const value=values.get(field);
      if(value!==null && value!=="") action[field]=Number(value);
    }
    const aliases=String(values.get("aliases") || "").split(",").map(s=>s.trim()).filter(Boolean);
    if(aliases.length) action.aliases=aliases;
    const payload=JSON.stringify(action);
    if(id.current?.payload!==payload) id.current={payload,uuid:crypto.randomUUID()};
    setError("");setBusy(true);
    try {
      const result=await api<Action>("agent/actions",token,"POST",{request_id:id.current.uuid, action},data.shop.id);
      setProposal(result);
    } catch(e) {setError((e as Error).message);}
    finally {setBusy(false);}
  }

  async function resolve(choice:"confirm"|"cancel") {
    if(!proposal) return;
    setError("");setBusy(true);
    try {
      const outcome=await api<Action>("agent/actions/"+proposal.id+"/"+choice,token,"POST",undefined,data.shop.id);
      if(outcome.status==="confirmed") {onSaved();onClose();}
      else {setProposal(null);id.current=null;}
    } catch(e) {setError((e as Error).message);}
    finally {setBusy(false);}
  }
  return <div>
    {error && <Notice>{t(error)}</Notice>}
    {proposal ? <>
      <ActionSummary action={proposal}/>
      <div className="dialog-actions"><button className="secondary" disabled={busy} onClick={()=>resolve("cancel")}>{t("Edit details")}</button>
      <button className="primary" disabled={busy} onClick={()=>resolve("confirm")}>{t("Confirm and save")}</button></div>
    </> : null}
    <form className="form" onSubmit={submit} hidden={Boolean(proposal)}>
      <label>{t("Entry type")}<select value={kind} onChange={e=>{setKind(e.target.value as Kind);setPayment("cash");setProductId("");}}>
        {Object.entries(entryLabels).map(([id,label])=><option key={id} value={id}>{t(label)}</option>)}</select></label>
      <div className="form-fields" key={kind}>
        {product && <>
          <label>{t("Product name")}<input name="label" defaultValue={previous?.label} maxLength={100} placeholder={t("e.g. Basmati rice")} required/></label>
          <div className="form-grid"><label>{t("Stock unit")}<select name="unit" defaultValue={previous?.unit || "kg"}>
            <option value="kg">{t("Kilogram (kg)")}</option><option value="g">{t("Gram (g)")}</option><option value="L">{t("Litre (L)")}</option><option value="ml">{t("Millilitre (ml)")}</option>
            <option value="pc">{t("Piece")}</option><option value="pack">{t("Pack")}</option><option value="box">{t("Box")}</option></select></label>
            <label>{t("Opening stock")}<input name="quantity" type="number" min="0" step="0.001" defaultValue={previous?.quantity ?? 0} required/></label></div>
          <div className="form-grid"><label>{t("Cost per unit (₹)")}<input name="unit_cost" type="number" min="0" step="0.0001" defaultValue={previous?.unit_cost ?? undefined} required/></label>
            <label>{t("Selling price per unit (₹)")}<input name="unit_price" type="number" min="0" step="0.01" defaultValue={previous?.unit_price ?? undefined} required/></label></div>
          <div className="form-grid"><label>{t("Reorder level")}<input name="threshold" type="number" min="0" step="0.001" defaultValue={previous?.threshold ?? 5} required/></label>
            <label>{t("Supplier lead time (days)")}<input name="lead_days" type="number" min="1" max="90" step="1" defaultValue={previous?.lead_days ?? 3} required/></label></div>
          <label>{t("Other product names (optional)")}<input name="aliases" defaultValue={previous?.aliases?.join(", ")} placeholder={t("Names separated by commas")} /></label>
        </>}
        {productBased && <>
          <label>{t("Product")}<select name="product_id" value={productId} onChange={e=>setProductId(e.target.value)} required>
            <option value="">{t("Select a product")}</option>{data.products.map(p=><option value={p.id} key={p.id}>{p.name} · {p.stock} {p.unit}</option>)}</select></label>
          {!data.products.length && <p className="form-note">{t("Choose Product added to create your first product.")}</p>}
          <div className={stock?"":"form-grid"}><label>{t("Quantity")} {selected ? "("+selected.unit+")":""}<input name="quantity" type="number" min="0.001" step="0.001" defaultValue={previous?.quantity ?? undefined} required/></label>
            {!stock && <label>{t("Price per unit (₹)")}<input key={productId} name="unit_price" type="number" min="0.01" step="0.01" defaultValue={(previous?.product_id===productId?previous?.unit_price:undefined) ?? (purchase?selected&&Number(selected.cost.toFixed(2)):selected?.price)} required/></label>}</div>
          {selected && <input type="hidden" name="unit" value={selected.unit}/>}
        </>}
        {kind==="expense" && <label>{t("Description")}<input name="label" defaultValue={previous?.label} placeholder={t("e.g. Transport")} maxLength={100} required/></label>}
        {!productBased && !product && <label>{t("Amount (₹)")}<input name="amount" type="number" min="0.01" step="0.01" defaultValue={previous?.amount ?? undefined} required/></label>}
        {methodNeeded && <label>{t("Payment method")}<select name="payment" value={payment} onChange={e=>setPayment(e.target.value)}>
          <option value="cash">{t("Cash")}</option><option value="upi">{t("UPI")}</option>
          {(kind==="sale" || purchase) && <option value="credit">{t("On credit")}</option>}</select></label>}
        {partyNeeded && <label>{purchase || kind==="pay_supplier" ? t("Supplier name") : t("Customer name")}
          {(kind==="collect" || kind==="pay_supplier") && eligible.length
            ? <select name="party" defaultValue={previous?.party||initialParty||""} required><option value="">{t("Select an account")}</option>
              {[...new Set(eligible.map(row=>row.party))].map(party=><option key={party}>{party}</option>)}</select>
            : <input name="party" defaultValue={previous?.party||initialParty} maxLength={100} required/>}</label>}
        {(kind==="credit" || payment==="credit") && <label>{t("Due date (optional)")}<input name="due_on" type="date" defaultValue={previous?.due_on ?? undefined}/></label>}
      </div>
      <div className="dialog-actions"><button className="secondary" type="button" onClick={onClose}>{t("Close")}</button>
        <button className="primary" disabled={busy} type="submit">{busy?t("Checking…"):t("Review entry")}</button></div>
    </form>
  </div>;
}

export type EditableRecord = {kind:"product";row:Product}|{kind:"transaction";row:Entry}|{kind:"credit";row:Balance};

export function RecordEditor({ record, token, shop, onSaved }: {
  record:EditableRecord;token:string;shop:string;onSaved:()=>void;
}) {
  const {t}=usePortalTranslation();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const product=record.kind==="product"?record.row:null;
  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields=Object.fromEntries(new FormData(event.currentTarget));
    if(product){
      if(String(fields.name).trim()===product.name)delete fields.name;
      for(const key of ["cost","price","threshold"] as const){
        if(Number(fields[key])===product[key])delete fields[key];
      }
    }
    setBusy(true);setError("");
    try {
      await api(`business/records/${record.kind}/${record.row.id}`,token,"PATCH",fields,shop);
      onSaved();
    } catch(e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  return <form className="form" onSubmit={save}>
    {error&&<Notice>{t(error)}</Notice>}
    {product&&<>
      <label>{t("Product name")}<input name="name" maxLength={100} required defaultValue={product.name}/></label>
      <div className="form-grid">
        <label>{t("Cost per unit (₹)")}<input name="cost" type="number" min="0" step="0.0001" required defaultValue={product.cost}/></label>
        <label>{t("Selling price per unit (₹)")}<input name="price" type="number" min="0" step="0.01" required defaultValue={product.price}/></label>
      </div>
      <label>{t("Reorder level")}<input name="threshold" type="number" min="0" step="0.001" required defaultValue={product.threshold}/></label>
    </>}
    <label>{t("Note")}<textarea name="note" maxLength={500} rows={3} defaultValue={record.row.note ?? ""}/></label>
    <button className="primary" disabled={busy}>{t("Save changes")}</button>
  </form>;
}

export function AllTransactions({ data, onAdd, onEdit }: {data:Dashboard;onAdd?:()=>void;onEdit?:(record:EditableRecord)=>void}) {
  const { t }=usePortalTranslation();
  const [query,setQuery]=useState("");
  const [kind,setKind]=useState("all");
  const rows=data.entries.filter(e=>(kind==="all"||kind===e.kind)&& (e.label+" "+(e.party||"")+" "+entryLabels[e.kind]+" "+t(entryLabels[e.kind])).toLowerCase().includes(query.trim().toLowerCase()));
  function download() {
    const cell=(value:string|number)=>'"'+String(value).replace(/^[=+@\-\t\r]/,"'$&").replace(/"/g,'""')+'"';
    const content=[["Date","Type","Description","Account","Payment","Amount (INR)","Note"],...rows.map(e=>[e.occurred_on,entryLabels[e.kind],e.label,e.party||"",e.payment||"",e.amount,e.note||""])]
      .map(row=>row.map(cell).join(",")).join("\r\n");
    const url=URL.createObjectURL(new Blob(["\uFEFF",content],{type:"text/csv;charset=utf-8"}));
    const link=document.createElement("a");link.href=url;link.download="udyamvaani-transactions.csv";link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <div className="page-stack">
    <div className="page-title"><div><h1>{t("Transactions")}</h1><p>{t("Review the latest 200 entries.")}</p></div>
      {onAdd&&<div className="inline-actions"><button className="secondary" onClick={download}><Download size={17}/>{t("Export CSV")}</button>
      <button className="primary" onClick={onAdd}><Plus size={18}/>{t("New entry")}</button></div>}</div>
    <div className="tool-row"><label className="search"><Search size={17}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder={t("Search transactions")} aria-label={t("Search transactions")}/></label>
      <select value={kind} onChange={e=>setKind(e.target.value)} aria-label={t("Filter transaction type")}><option value="all">{t("All types")}</option>
        {Object.entries(entryLabels).map(([id,label])=><option key={id} value={id}>{t(label)}</option>)}</select></div>
    <Transactions entries={rows} onEdit={onEdit?row=>onEdit({kind:"transaction",row}):undefined}/>
  </div>;
}

export function Inventory({ data, onAdd, onEdit, onRemove }: {data:Dashboard;onAdd?:(kind:Kind)=>void;onEdit?:(record:EditableRecord)=>void;onRemove?:(product:Product)=>Promise<void>}) {
  const { t }=usePortalTranslation();
  const [query,setQuery]=useState("");
  const [low,setLow]=useState(false);
  const [removing,setRemoving]=useState(false);
  const [error,setError]=useState("");
  async function remove(product:Product) {
    if (!onRemove || removing || !window.confirm(t("Remove {name} from inventory? Past transactions will be kept.", {name:product.name}))) return;
    setRemoving(true);
    setError("");
    try { await onRemove(product); }
    catch (error) { setError((error as Error).message); }
    finally { setRemoving(false); }
  }
  const items=data.products.filter(p=>(!low||p.low)&&[p.name,...p.aliases].some(n=>n.toLowerCase().includes(query.trim().toLowerCase())));
  return <div className="page-stack">
    <div className="page-title"><div><h1>{t("Inventory")}</h1><p>{t("Track current stock and see which products need a reorder.")}</p></div>
      {onAdd&&<div className="inline-actions"><button className="secondary" onClick={()=>onAdd("stock")}>{t("Add stock")}</button><button className="primary" onClick={()=>onAdd("product")}><Plus size={18}/>{t("Add product")}</button></div>}</div>
    <div className="tool-row"><label className="search"><Search size={17}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder={t("Search products")} aria-label={t("Search products")}/></label>
      <button className={low?"primary":"secondary"} aria-pressed={low} onClick={()=>setLow(!low)}>{t("Low stock")}</button></div>
    <section className="card">
      {error && <Notice>{t(error)}</Notice>}
      {items.length ? <div className="table-scroll"><table><thead><tr><th>{t("Product")}</th><th>{t("On hand")}</th><th>{t("Selling price per unit (₹)")}</th><th>{t("Reorder point")}</th><th>{t("Status")}</th>{onEdit&&<th>{t("Actions")}</th>}</tr></thead>
      <tbody>{items.map(p=><tr key={p.id}><td><div className="table-leading"><span className="icon-chip green"><Package size={17}/></span><div><b>{p.name}</b>{p.note&&<small>{p.note}</small>}</div></div></td>
        <td>{p.stock} {p.unit}</td><td>{currency(p.price,true)} / {p.unit}</td><td>{p.reorder_point} {p.unit}</td>
        <td><span className={"pill "+(p.low?"amber":"green")}>{p.low?t("Low stock"):t("In stock")}</span></td>
        {onEdit&&<td><div className="inline-actions"><button className="text-button" onClick={()=>onEdit({kind:"product",row:p})}>{t("Edit product")}</button>
          {onRemove&&<button className="text-button" disabled={removing} aria-label={t("Remove {name}", {name:p.name})} onClick={()=>void remove(p)}>{t("Remove")}</button>}
        </div></td>}</tr>)}</tbody></table></div>
      : <div className="empty"><Package size={30}/><p>{t("No products to show.")}</p></div>}
    </section>
  </div>;
}

export function Credit({ data, onAdd, onEdit }: {data:Dashboard;onAdd?:(kind:Kind,party?:string)=>void;onEdit?:(record:EditableRecord)=>void}) {
  const { t, locale }=usePortalTranslation();
  const [side,setSide]=useState<"customer"|"supplier">("customer");
  const rows=data.balances.filter(r=>r.side===side);
  return <div className="page-stack">
    <div className="page-title"><div><h1>{t("Credit ledger")}</h1><p>{t("See who owes you and what you owe suppliers.")}</p></div>
      {onAdd&&<button className="primary" onClick={()=>onAdd(side==="customer"?"credit":"purchase")}><Plus size={18}/>{side==="customer"?t("Add credit"):t("Record purchase")}</button>}</div>
    <div className="finance-cards">
      <div className="card finance-card"><span className="icon-chip amber"><UserRound size={20}/></span><span>{t("Customer balances")}</span><strong>{currency(data.metrics.credit,true)}</strong></div>
      <div className="card finance-card"><span className="icon-chip blue"><Banknote size={20}/></span><span>{t("Supplier balances")}</span><strong>{currency(data.metrics.supplier,true)}</strong></div>
    </div>
    <div className="segmented" aria-label={t("Credit ledger type")}><button aria-pressed={side==="customer"} onClick={()=>setSide("customer")}>{t("Customers")}</button>
      <button aria-pressed={side==="supplier"} onClick={()=>setSide("supplier")}>{t("Suppliers")}</button></div>
    <section className="card">{rows.length ? <div className="table-scroll"><table><thead><tr><th>{t("Account")}</th><th>{t("Due date")}</th><th>{t("Outstanding")}</th>{onAdd&&<th>{t("Payment")}</th>}{onEdit&&<th>{t("Edit")}</th>}</tr></thead>
      <tbody>{rows.map(r=><tr key={r.id}><td><b>{r.party}</b>{r.note&&<p className="form-note">{r.note}</p>}</td><td>{r.due_on?dayLabel(r.due_on,"short",locale):"—"}</td><td>{currency(r.outstanding,true)}</td>
        {onAdd&&<td><button className="text-button" onClick={()=>onAdd(side==="customer"?"collect":"pay_supplier",r.party)}>{t("Record payment")}</button></td>}
        {onEdit&&<td><button className="text-button" onClick={()=>onEdit({kind:"credit",row:r})}>{t("Edit note")}</button></td>}</tr>)}</tbody></table></div>
      :<div className="empty"><Wallet size={30}/><p>{t("No outstanding balances.")}</p></div>}</section>
  </div>;
}

export function Insights({ data,token,demo }: {data:Dashboard;token?:string;demo:boolean}) {
  const { t }=usePortalTranslation();
  const [forecast,setForecast]=useState<Forecast|null>(null);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const active=forecast || data.forecast;
  async function simulate(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();setBusy(true);setError("");
    const values=new FormData(e.currentTarget);
    try {setForecast(await api<Forecast>(demo?"demo/simulation":"simulation/business",token,"POST",{amount:Number(values.get("amount")),days:Number(values.get("days"))},data.shop.id));}
    catch(e){setError((e as Error).message);} finally{setBusy(false);}
  }
  return <div className="page-stack">
    <div className="page-title"><div><h1>{t("Business insights")}</h1><p>{t("See when funds may run low and test a purchase before committing.")}</p></div></div>
    <div className="insight-grid">
      <section className="card panel forecast-card"><div className="panel-head"><div><h2>{t("Cash flow outlook")}</h2><p>{t("Projected balance over {days} days",{days:active.days})}</p></div></div>
        <ForecastGraph forecast={active}/><InsightAssumptions forecast={active}/><p className="form-note">{t("Includes dated receivables and supplier bills. Projections depend on recorded activity and expected collections.")}</p></section>
      <section className="card panel simulation"><div className="panel-head"><div><h2>{t("Purchase simulator")}</h2><p>{t("Compare your cash position with an extra purchase.")}</p></div></div>
        {error && <Notice>{t(error)}</Notice>}
        <form className="form" onSubmit={simulate}><label>{t("Additional purchase (₹)")}<input name="amount" type="number" min="0" step="0.01" defaultValue={demo?"10000":undefined} required/></label>
          <label>{t("Projection period")}<select name="days">{[7,14,30].map(days=><option value={days} key={days}>{t("{days} days",{days})}</option>)}</select></label>
          <button className="primary" disabled={busy}>{busy?t("Calculating…"):t("Run simulation")}</button></form>
        <div className="sim-values"><div><span>{t("Current plan, closing")}</span><strong>{currency(active.closing,true)}</strong></div>
          {active.extra > 0 && <><div><span>{t("With purchase, closing")}</span><strong>{currency(active.scenario_closing,true)}</strong></div>
            <div><span>{t("Lowest balance with purchase")}</span><strong className={active.scenario_minimum<0?"danger-text":""}>{currency(active.scenario_minimum,true)}</strong></div></>}</div>
      </section>
    </div>
    <section className="card panel"><div className="panel-head"><div><h2>{t("Reorder suggestions")}</h2><p>{t("Based on stock, recorded demand, and supplier lead times.")}</p></div></div>
      {data.products.some(p=>p.low) ? <div className="reorders">{data.products.filter(p=>p.low).map(p=><div key={p.id}><span className="icon-chip green"><Package size={17}/></span><b>{p.name}</b><span>{t("{amount} on hand",{amount:p.stock+" "+p.unit})}</span><strong>{t("Consider ordering {amount}",{amount:p.reorder_quantity+" "+p.unit})}</strong></div>)}</div>
      :<p className="form-note">{t("Stock is above the current reorder levels.")}</p>}</section>
  </div>;
}

