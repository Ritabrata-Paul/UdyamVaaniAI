import Image from "next/image";
import Link from "next/link";
import { AudioLines, ClipboardCheck, Mic, Store } from "lucide-react";
import AuthCallbackRedirect from "../components/auth-callback-redirect";
import "./landing.css";

const steps = [
  { Icon: Mic, title: "Speak a command", detail: "Tell UdyamVaani about a sale, an expense, or a product you want to check." },
  { Icon: ClipboardCheck, title: "Review the details", detail: "Confirm the item, amount, and payment before saving a transaction." },
  { Icon: Store, title: "See your shop records", detail: "Check inventory, customer credit, and cash flow in one place." },
];

export default function Home() {
  const canSignIn = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
  return (
    <div className="landing">
      <AuthCallbackRedirect />
      <a className="skip" href="#main">Skip to content</a>
      <header className="landing-header">
        <div className="landing-container landing-nav">
          <Link className="brand" href="/" aria-label="UdyamVaani AI home">
            <span className="brand-icon"><AudioLines size={23} strokeWidth={2.2} /></span>
            <span><b>UdyamVaani<span className="brand-ai"> AI</span></b></span>
          </Link>
          <nav aria-label="Main navigation">
            <a className="landing-how-link" href="#how-it-works">How it works</a>
            {canSignIn && <Link className="primary" href="/workspace?sign-in=1">Sign in</Link>}
          </nav>
        </div>
      </header>

      <main id="main" className="landing-container">
        <section className="landing-hero" aria-labelledby="landing-title">
          <div className="landing-intro">
            <p className="landing-audience"><Store size={17} aria-hidden="true" /> Built for kirana shops</p>
            <h1 id="landing-title">Run your shop <span>in your own language.</span></h1>
            <p className="landing-summary">Record sales, check stock, and plan your cash flow with a voice assistant that understands how you speak.</p>
            <div className="landing-actions">
              <Link className="primary" href={canSignIn ? "/workspace" : "/demo"}>
                {canSignIn ? "Open your workspace" : "Open the demo"}
              </Link>
            </div>
          </div>
          <figure className="landing-photo">
            <Image src="/kirana-shopkeeper.webp" alt="A kirana shopkeeper speaking into a phone behind her counter" fill preload sizes="(max-width: 800px) 94vw, (max-width: 1240px) 48vw, 560px" />
          </figure>
        </section>

        <section className="landing-workflow" id="how-it-works" aria-labelledby="workflow-title">
          <h2 id="workflow-title">How it works</h2>
          <div className="landing-steps">
            {steps.map(({ Icon, title, detail }) => (
              <article key={title}>
                <span className="icon-chip green"><Icon size={21} aria-hidden="true" /></span>
                <h3>{title}</h3>
                <p>{detail}</p>
              </article>
            ))}
          </div>
        </section>
      </main>
      <footer className="landing-footer">
        <div className="landing-container">
          <span>UdyamVaani AI</span>
          <nav aria-label="Footer navigation">
            <Link href="/about">About</Link>
            {canSignIn && <Link href="/demo">Try the demo</Link>}
          </nav>
        </div>
      </footer>
    </div>
  );
}

