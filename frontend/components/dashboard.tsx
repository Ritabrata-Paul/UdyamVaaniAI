"use client";

import { useId, useState } from "react";
import {
  Activity, ArrowDownRight, ArrowUpRight, AudioLines, Banknote, ChevronDown, CircleAlert,
  Clock3, IndianRupee, Mic, Package, PackageCheck, ReceiptText, ShoppingBag, TrendingUp,
  UsersRound, Wallet, Waves,
} from "lucide-react";
import { currency, dayLabel, entryLabels, type Dashboard, type Entry, type Forecast } from "../lib/data";
import { paymentLabel, portalAlert, usePortalTranslation } from "../lib/portal-i18n";
import type { Dictionary } from "../lib/languages";

const wave = [9,14,21,29,25,16,12,24,36,45,54,41,29,45,57,75,52,35,49,64,85,65,48,33,55,72,89,64,38,27,46,57,37,26,15,23,31,16,11];

export function Hero({ copy, onStart, onSale, stockLabel, onStock, onForecast }: {
  copy: Dictionary; onStart: () => void; onSale?: () => void; stockLabel?: string;
  onStock: () => void; onForecast: () => void;
}) {
  return <section className="hero">
    <div className="hero-content">
      <div className="hero-tag"><span /><span>{copy.heroLabel}</span></div>
      <h2>{copy.hero}</h2>
      <p>{copy.heroDetail}</p>
      <button className="primary hero-button" onClick={onStart}><Mic size={18} />{copy.speak}</button>
      <div className="quick-actions">
        {onSale&&<button onClick={onSale}><ShoppingBag size={15}/>{copy.sell}</button>}
        {stockLabel&&<button onClick={onStock}><Package size={15}/>{stockLabel}</button>}
        <button onClick={onForecast}><Wallet size={15}/>{copy.forecast}</button>
      </div>
    </div>
    <div className="hero-art" aria-hidden="true">
      <div className="voice-orbit outer"/><div className="voice-orbit inner"/>
      <div className="wave-bars">{wave.map((height, i) => <i key={i} style={{height: height + "%", opacity: 0.38 + (i%4)*0.12}} />)}</div>
      <div className="hero-mic"><Mic size={46} strokeWidth={1.55}/></div>
      <i className="wave-dot first"/><i className="wave-dot second"/><i className="wave-dot third"/>
    </div>
  </section>;
}

export function Metrics({ data, copy }: {data: Dashboard; copy: Dictionary}) {
  const { t }=usePortalTranslation();
  const m = data.metrics;
  const rows = [
    { label:copy.salesToday,value:m.sales,icon:ShoppingBag,tone:"green",foot:null },
    { label:copy.profit,value:m.profit,icon:TrendingUp,tone:"teal",foot:t("Sales less costs and expenses") },
    { label:copy.cash,value:m.cash,icon:Wallet,tone:"blue",foot:t("Cash and UPI") },
    { label:copy.credit,value:m.credit,icon:UsersRound,tone:"amber",foot:t("Outstanding customer balances") },
  ];
  return <section className="metrics" aria-label={t("Business metrics")}>{rows.map(({label,value,icon:Icon,tone,foot},index) =>
    <article className="metric card" key={label}>
      <span className={"icon-chip " + tone}><Icon size={20} strokeWidth={1.8}/></span>
      <p className="metric-label">{label}</p><strong className="metric-value">{currency(value,true)}</strong>
      {index === 0 && m.sales_change !== null
        ? <div className="metric-foot"><span className={"delta " + (m.sales_change >= 0 ? "positive" : "negative")}>{m.sales_change >= 0 ? <ArrowUpRight size={13}/> : <ArrowDownRight size={13}/>} {Math.abs(m.sales_change)}%</span><span>{t("vs yesterday")}</span></div>
        : <div className="metric-foot">{foot ?? t("Recorded sales")}</div>}
    </article>)}</section>;
}

type ChartPoint = { label:string; first:number; second?:number };

function Graph({ values, label, legend, flow = false }: {values:ChartPoint[]; label:string; legend:string[]; flow?:boolean}) {
  const uid = useId().replace(/:/g,"");
  const [active,setActive] = useState<number | null>(null);
  const all = values.flatMap(p => p.second === undefined ? [p.first] : [p.first,p.second]);
  const rawMin = Math.min(0,...all), rawMax = Math.max(100,...all);
  const interval = Math.max(100, Math.ceil((rawMax-rawMin)/400)*100);
  const min = Math.floor(rawMin / interval)*interval, max = Math.ceil(rawMax / interval)*interval;
  const width = 640, height = 220, left = 65, right = 18, top = 17, bottom = 31;
  const x = (index:number) => left + index*(width-left-right)/Math.max(values.length-1,1);
  const y = (value:number) => top + (max-value)*(height-top-bottom)/(max-min);
  const points = values.map((value,index) => [x(index), y(value.first)]);
  const second = values.map((value,index) => value.second === undefined ? "" : x(index)+","+y(value.second)).join(" ");
  const curve = (coords:number[][]) => coords.map(([px,py],i) => {
    if (!i) return "M"+px+","+py;
    const [prevX,prevY] = coords[i-1];
    const center = (px+prevX)/2;
    return "C"+center+","+prevY+" "+center+","+py+" "+px+","+py;
  }).join(" ");
  const path = curve(points);
  const shape = points.length ? path+" L"+points.at(-1)![0]+","+y(0)+" L"+points[0][0]+","+y(0)+" Z" : "";
  const ticks = Array.from({length:5},(_,i) => min+(max-min)*i/4);
  const pinned = active === null ? undefined : values[active];
  return <div className="graph">
    <div className="graph-legend">{legend.map((item,i)=><span key={item}><i className={i ? (flow ? "scenario" : "contrast") : ""}/>{item}</span>)}</div>
    <div className="chart-area">
      <svg viewBox={"0 0 "+width+" "+height} role="img" aria-label={label} onMouseLeave={()=>setActive(null)}>
        <defs><linearGradient id={uid} x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#56a17d" stopOpacity=".29"/><stop offset="100%" stopColor="#9ecdaf" stopOpacity=".045"/></linearGradient></defs>
        {ticks.map(num => <g key={num}><text x={left-9} y={y(num)+4} textAnchor="end">{currency(num)}</text>
          <line x1={left} x2={width-right} y1={y(num)} y2={y(num)} className={num===0 && flow ? "zero-line" : "grid-line"}/></g>)}
        {values.map((p,i) => (values.length<=8 || i % Math.ceil(values.length/7) === 0 || i===values.length-1) &&
          <text key={p.label+"-"+i} x={x(i)} y={height-7} textAnchor="middle">{p.label}</text>)}
        <path d={shape} fill={"url(#"+uid+")"}/>
        {legend.length > 1 && <polyline points={second} fill="none" stroke={flow ? "#bf8140" : "#4a8191"} strokeWidth="2" strokeDasharray="5 5" vectorEffect="non-scaling-stroke"/>}
        <path d={path} stroke="#29815b" strokeWidth="2.7" fill="none" vectorEffect="non-scaling-stroke"/>
        {values.length<=8 && points.map(([px,py],i)=><circle key={i} cx={px} cy={py} r="3.3" fill="white" stroke="#29815b" strokeWidth="1.8"/>)}
        {pinned && active !== null && <g><line x1={x(active)} x2={x(active)} y1={top} y2={height-bottom} className="zero-line"/>
          <circle cx={x(active)} cy={y(pinned.first)} r="5" fill="#29815b" stroke="white" strokeWidth="2"/></g>}
        {values.map((point,i)=><rect key={i} x={x(i)-10} y={top} width={20} height={height-top-bottom+20}
          fill="transparent" onMouseEnter={()=>setActive(i)}/>)}
      </svg>
      {pinned && <div className="chart-tooltip"><b>{pinned.label}</b><span>{legend[0]} {currency(pinned.first)}</span>
        {pinned.second !== undefined && <span>{legend[1]} {currency(pinned.second)}</span>}</div>}
    </div>
  </div>;
}

export function SalesChart({ data, copy }: {data:Dashboard; copy:Dictionary}) {
  const { t, locale }=usePortalTranslation();
  const [range,setRange] = useState(7);
  const values = data.trend.slice(-range).map(p=>({label:dayLabel(p.day,range===7 ? "weekday" : "short",locale),first:p.sales,second:p.profit}));
  return <section className="card sales-chart">
    <div className="panel-head"><div><h2>{copy.trend}</h2><p>{copy.trendDetail}</p></div><label className="select-wrap compact">
      <select aria-label={t("Sales date range")} value={range} onChange={e=>setRange(Number(e.target.value))}><option value={7}>{t("Last 7 days")}</option><option value={14}>{t("Last 14 days")}</option><option value={30}>{t("Last 30 days")}</option></select><ChevronDown size={14}/></label></div>
    <Graph values={values} label={t("Daily sales and estimated profit line chart")} legend={[t("Sales"),t("Est. profit")]}/>
  </section>;
}

export function Health({ data, copy, onDetails }: {data:Dashboard; copy:Dictionary; onDetails:()=>void}) {
  const { t, locale }=usePortalTranslation();
  return <section className="card health">
    <div className="panel-head"><div><h2>{copy.health}</h2><p>{copy.healthDetail}</p></div><span className="icon-chip green"><Activity size={18}/></span></div>
    <div className="alerts">
      {data.alerts.length ? data.alerts.slice(0,3).map(alert=>{
        const content=portalAlert(alert,t,locale);
        return <div className={"alert "+alert.kind} key={alert.title}>
          <div className="alert-icon">{alert.kind==="cash" ? <CircleAlert size={17}/> : <Package size={17}/>}</div>
          <div><b>{content.title}</b><p>{content.detail}</p></div>
        </div>;
      }) : <div className="alert healthy"><PackageCheck size={18}/><div><b>{t("No issues detected")}</b><p>{t("Add records to improve your forecasts.")}</p></div></div>}
    </div>
    <button className="text-button" onClick={onDetails}>{t("View business insights")}</button>
  </section>;
}

const entryIcons = {
  sale: ShoppingBag, purchase: Package, expense: Banknote, credit: UsersRound, collect: Wallet,
  stock: PackageCheck, pay_supplier: IndianRupee, product: PackageCheck,
};
export function Transactions({ entries, copy, onAll, onEdit }: {entries:Entry[]; copy?:Dictionary; onAll?:()=>void; onEdit?:(entry:Entry)=>void}) {
  const { t, locale }=usePortalTranslation();
  return <section className="card transactions">
    {copy && <div className="panel-head"><div><h2>{copy.activity}</h2><p>{t("Sales, expenses, and credit entries")}</p></div>{onAll && <button className="secondary small" onClick={onAll}>{t("View all")}</button>}</div>}
    {entries.length ? <div className="table-scroll"><table><thead><tr><th scope="col">{t("Transaction")}</th><th scope="col">{t("Date")}</th><th scope="col">{t("Payment")}</th><th scope="col">{t("Amount")}</th>{onEdit&&<th scope="col">{t("Edit")}</th>}</tr></thead>
      <tbody>{entries.map(entry=>{
        const Icon=entryIcons[entry.kind];
        return <tr key={entry.id}><td><div className="table-leading"><span className="icon-chip green"><Icon size={17}/></span><div><b>{entry.label}</b><small>{entry.party || t(entryLabels[entry.kind])}</small>{entry.note&&<small>{entry.note}</small>}</div></div></td>
          <td>{dayLabel(entry.occurred_on,"short",locale)}</td><td><span className="pill neutral">{entry.payment ? paymentLabel(entry.payment,t) : "—"}</span></td>
          <td className="amount">{entry.amount ? currency(entry.amount,true) : "—"}</td>{onEdit&&<td><button className="text-button" onClick={()=>onEdit(entry)}>{t("Edit note")}</button></td>}</tr>;
      })}</tbody></table></div> : <div className="empty"><ReceiptText size={30}/><p>{t("No transactions to show.")}</p></div>}
  </section>;
}

export function ForecastGraph({ forecast }: {forecast: Forecast}) {
  const { t, locale }=usePortalTranslation();
  const data=forecast.points.map(p=>({label:dayLabel(p.day,"short",locale),first:p.balance,second:forecast.extra ? p.scenario : undefined}));
  return <Graph values={data} label={t("Projected available balance over the chosen period")} legend={forecast.extra ? [t("Current plan"),t("With purchase")] : [t("Projected balance")]} flow/>;
}

export function InsightAssumptions({ forecast }: {forecast: Forecast}) {
  const { t }=usePortalTranslation();
  return <div className="assumptions">
    <div><Clock3 size={17}/><span>{t("{days} completed days of history",{days:forecast.history_days})}</span></div>
    <div><Waves size={17}/><span>{t("{amount} daily paid sales estimate",{amount:currency(forecast.cash_sales_per_day,true)})}</span></div>
    <div><AudioLines size={17}/><span>{t("{amount} daily expense estimate",{amount:currency(forecast.expenses_per_day,true)})}</span></div>
  </div>;
}

