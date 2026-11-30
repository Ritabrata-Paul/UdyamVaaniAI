"use client";

import { createContext, useContext } from "react";
import { dictionaries, examples, speechLocale, type Dictionary } from "./languages";
import { currency, dayLabel, type Dashboard } from "./data";
import translations from "./portal-translations.json";

const catalogs: Partial<Record<string, Record<string, string>>> = translations;
type Values = Record<string, string | number>;

export function portalTranslator(language: string) {
  const catalog = catalogs[language];
  return (message: string, values?: Values) => {
    const translated = catalog && Object.hasOwn(catalog, message) ? catalog[message] : message;
    return values ? translated.replace(/\{(\w+)\}/g, (token, key) => String(values[key] ?? token)) : translated;
  };
}

export const PortalLanguage = createContext("en");

export function usePortalTranslation() {
  const language = useContext(PortalLanguage);
  const locale = speechLocale(language);
  return { t: portalTranslator(language), locale };
}

export function portalCopy(language: string, t = portalTranslator(language)): Dictionary {
  if (language === "en") return dictionaries.en;
  const translated = Object.fromEntries(Object.entries(dictionaries.en).map(([key, message]) => [key, t(message)])) as Dictionary;
  return language === "bn" || language === "hi" ? {...translated, ...dictionaries[language], language: translated.language} : translated;
}

export function portalExamples(language: string) {
  const t = portalTranslator(language);
  return language === "bn" || language === "hi" ? examples[language] : examples.en.map(message => t(message));
}

export function stockCommand(language: string, product: string) {
  if (language === "bn") return `কত ${product} মজুতে আছে?`;
  if (language === "hi") return `${product} का स्टॉक कितना है?`;
  const t = portalTranslator(language);
  return t("How much {product} is in stock?", { product });
}

export function paymentLabel(payment: string, t: ReturnType<typeof portalTranslator>) {
  if (payment === "cash") return t("Cash");
  if (payment === "credit") return t("On credit");
  return payment === "upi" ? "UPI" : payment;
}

export function portalAlert(alert: Dashboard["alerts"][number], t: ReturnType<typeof portalTranslator>, locale: string) {
  const info = alert.context;
  if (!info || locale === "en-IN") return alert;
  if (info.type === "stock") {
    const values = { amount: `${info.stock} ${info.unit}`, days: info.coverage ?? 0 };
    return {
      title: t("{product} running low", { product: info.product }),
      detail: info.coverage == null ? t("{amount} remaining", values) : t("{amount} remaining · About {days} days of stock", values),
    };
  }
  const values = { amount: currency(info.amount), date: dayLabel(info.day, "short", locale) };
  return info.type === "shortage"
    ? { title: t("Cash flow warning"), detail: t("Balance may fall to {amount} on {date}.", values) }
    : { title: t("Cash buffer narrows"), detail: t("Projected balance falls to {amount} on {date}.", values) };
}
