import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight, ChartNoAxesCombined, Check, ClipboardCheck, Mic, Package, ReceiptText, Store, Wallet,
} from "lucide-react";
import AuthCallbackRedirect from "../components/auth-callback-redirect";
import { hasWorkspaceAuth, SiteFooter, SiteHeader } from "../components/site-chrome";
import "./landing.css";

const tools = [
  { Icon: ReceiptText, title: "Sales and expenses", detail: "Record cash, UPI and credit sales as they happen." },
  { Icon: Package, title: "Stock and reorders", detail: "See what’s left and get alerts when stock runs low." },
  { Icon: Wallet, title: "Customer credit", detail: "Keep track of who owes you and what they’ve paid." },
  { Icon: ChartNoAxesCombined, title: "Cash-flow planning", detail: "See how a purchase could affect the cash you have on hand." },
];

const steps = [
  { Icon: Mic, title: "Speak or type", detail: "Tell the assistant what you sold, how much, and at what price." },
  { Icon: ClipboardCheck, title: "Review the sale", detail: "Check the item and total, then choose cash, UPI or credit." },
  { Icon: Check, title: "Confirm and save", detail: "The sale goes into your records and the quantity is deducted from stock." },
];

export default function Home() {
  return (
    <div className="landing">
      <AuthCallbackRedirect />
      <a className="skip" href="#main">Skip to content</a>
      <SiteHeader />

      <main id="main">
        <div className="landing-hero-background">
          <section className="landing-container landing-hero" aria-labelledby="landing-title">
            <div className="landing-intro">
              <p className="landing-audience"><Store size={16} aria-hidden="true" /> For kirana and neighbourhood shops</p>
              <h1 id="landing-title">Run your shop <span>in your own language.</span></h1>
              <p className="landing-summary">Record a sale, check what’s in stock, or see who owes you. Just speak or type, then review changes before they’re saved.</p>
              <div className="landing-actions">
                <Link className="primary" href={hasWorkspaceAuth ? "/workspace" : "/demo"}>
                  {hasWorkspaceAuth ? "Open your workspace" : "Open the demo"}<ArrowRight size={18} aria-hidden="true" />
                </Link>
                <Link className="secondary" href={hasWorkspaceAuth ? "#try-demo" : "#how-it-works"}>
                  {hasWorkspaceAuth ? "See a sample shop" : "See how it works"}
                </Link>
              </div>
            </div>
            <figure className="landing-photo">
              <Image src="/kirana-shopkeeper.webp" alt="A kirana shopkeeper speaking into a phone behind her counter" fill preload sizes="(max-width: 760px) 94vw, (max-width: 1290px) 50vw, 610px" />
              <figcaption className="landing-command">
                <span className="landing-command-icon"><Mic size={21} aria-hidden="true" /></span>
                <div><span>Example voice command</span><p>“I sold 10 kg of rice at ₹50 per kg.”</p></div>
              </figcaption>
            </figure>
          </section>
        </div>

        <section className="landing-container landing-tools" id="shop-tools" aria-labelledby="tools-title">
          <h2 id="tools-title">Everyday shop tools</h2>
          <div className="landing-tool-grid">
            {tools.map(({ Icon, title, detail }) => (
              <article key={title}>
                <span className="landing-tool-icon"><Icon size={22} aria-hidden="true" /></span>
                <h3>{title}</h3>
                <p>{detail}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="landing-workflow" id="how-it-works" aria-labelledby="workflow-title">
          <div className="landing-container">
            <h2 id="workflow-title">From a spoken sale to updated stock</h2>
            <ol className="landing-steps">
              {steps.map(({ Icon, title, detail }) => (
                <li key={title}>
                  <span className="landing-tool-icon"><Icon size={22} aria-hidden="true" /></span>
                  <h3>{title}</h3>
                  <p>{detail}</p>
                </li>
              ))}
            </ol>
            <p className="landing-dictation">
              Already use <a href="https://wisprflow.ai/">Wispr Flow</a>? Dictate into the Voice Assistant’s command field, check the product name and quantity, then send.
            </p>
          </div>
        </section>

        <section className="landing-container landing-demo" id="try-demo" aria-labelledby="demo-title">
          <div className="landing-demo-inner">
            <div>
              <h2 id="demo-title">Try it with a sample shop</h2>
              <p>Ask how much rice is left, explore the credit ledger, or see what a new purchase would do to the shop’s cash balance.</p>
            </div>
            <div className="landing-demo-actions">
              <Link className="landing-demo-button" href="/demo">Try the demo <ArrowRight size={17} aria-hidden="true" /></Link>
              <span>Read-only sample data · No sign-in required</span>
              <Link href="/demo/accounts">Merchant demo sign-in</Link>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
