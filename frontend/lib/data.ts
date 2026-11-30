import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const supabase = url && key ? createClient(url, key) : null;
let demoAuth: ReturnType<typeof createClient> | undefined;

export function getDemoAuth() {
  if (!url || !key) return null;
  demoAuth ??= createClient(url, key, {
    auth: {storageKey:"udyamvaani-demo-auth",detectSessionInUrl:false},
  });
  return demoAuth;
}

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function api<T>(path: string, token?: string, method = "GET", body?: unknown, shop?: string): Promise<T> {
  const headers = new Headers();
  if (token) headers.set("Authorization", "Bearer " + token);
  if (token && shop) headers.set("X-Udyam-Shop",shop);
  if (body && !(body instanceof FormData)) headers.set("Content-Type", "application/json");
  const response = await fetch("/api/udyam/" + path, {
    method, headers, cache: "no-store",
    body: body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    const detail = typeof data.detail === "string" ? data.detail : data.detail?.[0]?.msg;
    throw new ApiError(detail || "Could not reach the shop service. Try again.", response.status);
  }
  return response.json() as Promise<T>;
}

export const currency = (amount: number, decimals = false) => new Intl.NumberFormat("en-IN", {
  style:"currency", currency:"INR", maximumFractionDigits: decimals ? 2 : 0,
  minimumFractionDigits:0,
}).format(amount);

export const dayLabel = (date: string, mode: "short" | "long" | "weekday" = "short", locale = "en-IN") => new Intl.DateTimeFormat([locale, "en-IN"], {
  timeZone:"Asia/Kolkata", ...(mode === "weekday" ? {weekday:"short"} :
    mode === "long" ? {weekday:"long",day:"numeric",month:"long"} : {day:"numeric",month:"short"}),
}).format(new Date(date + "T12:00:00+05:30"));

export type Kind = "sale" | "purchase" | "expense" | "credit" | "collect" | "stock" | "pay_supplier" | "product";
export type ActionInput = {
  kind: Kind; product_id?: string; quantity?: number; unit?: string; unit_price?: number; unit_cost?: number;
  threshold?: number; amount?: number; party?: string; label?: string; payment?: string;
  due_on?: string; aliases?: string[]; lead_days?: number;
};
export type Action = {
  id: string; status: "pending" | "confirmed" | "cancelled";
  summary: { kind: Kind; label: string; party?: string; quantity?: number; unit?: string; amount: number;
    payment?: string; cash_delta: number; stock_after?: number; entry_id?: string; unit_price?: number;
    unit_cost?:number; threshold?:number; lead_days?:number; aliases?:string[] };
};
export type Product = {id:string; name:string; unit:string; stock:number; cost:number; price:number; threshold:number;
  aliases:string[]; coverage:number|null; reorder_point:number; reorder_quantity:number; low:boolean};
export type Entry = {id:string; kind:Kind; label:string; amount:number; payment?:string; occurred_on:string;
  product_id?:string; party?:string; quantity?:number; unit_price?:number};
export type Balance = {id:string; side:"customer"|"supplier"; party:string; due_on:string|null; outstanding:number};
export type Forecast = {points:{day:string; balance:number; scenario:number}[]; days:number; history_days:number;
  cash_sales_per_day:number; expenses_per_day:number; minimum:number; scenario_minimum:number;
  closing:number; scenario_closing:number; extra:number};
type Alert = {kind:"cash"|"stock"; title:string; detail:string; context?:
  {type:"shortage"|"buffer"; amount:number; day:string} |
  {type:"stock"; product:string; stock:number; unit:string; coverage:number|null}};
export type Dashboard = {
  shop: {id:string; name:string; is_demo:boolean};
  today:string; products:Product[]; entries:Entry[]; balances:Balance[];
  alerts:Alert[]; trend:{day:string;sales:number;profit:number}[]; forecast:Forecast;
  metrics: {sales:number;profit:number;cash:number;credit:number;supplier:number;sales_change:number|null;expenses:number};
};
export type Service = {cloud_asr:boolean; cloud_translation:boolean; cloud_tts_languages:string[]};
export type VoiceResult = {type:"answer"|"clarify"|"proposal"|"resolved"; message:string; draft?:Record<string,unknown>;
  field?:string; action?:Action};
export type VoiceTranscript = {text:string; translated:boolean; detected_language?:string|null};

export const entryLabels: Record<Kind,string> = {
  sale:"Sale", purchase:"Purchase", expense:"Expense", credit:"Customer credit",
  collect:"Payment received", stock:"Stock added", pay_supplier:"Supplier payment", product:"Product added",
};

