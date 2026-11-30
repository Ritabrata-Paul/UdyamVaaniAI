import Link from "next/link";
import { AudioLines, Mic, PackageCheck, Wallet } from "lucide-react";

export default function About() {
  return <main className="about">
    <header><Link className="brand" href="/"><span className="brand-icon"><AudioLines size={24}/></span><span><b>UdyamVaani<span className="brand-ai"> AI</span></b></span></Link>
      <Link className="secondary" href="/workspace">Open workspace</Link></header>
    <div className="about-hero"><div className="hero-tag"><span/><span>INDIA RUNS ON VOICE</span></div><h1>Your business, in your language.</h1>
      <p>UdyamVaani helps kirana shops and micro-retailers record transactions, keep track of stock, and anticipate cash shortages by speaking naturally.</p></div>
    <section className="about-features">
      <article className="card panel"><span className="icon-chip green"><Mic size={21}/></span><h2>Speak a command</h2><p>Record a sale or ask what is left in stock. Review the details before you confirm changes.</p></article>
      <article className="card panel"><span className="icon-chip green"><PackageCheck size={21}/></span><h2>Keep accurate records</h2><p>Sales, expenses, and balances update in your workspace, with stock changes saved alongside the sale.</p></article>
      <article className="card panel"><span className="icon-chip green"><Wallet size={21}/></span><h2>Plan ahead</h2><p>See a cash flow projection and compare how an extra purchase could affect your balance.</p></article>
    </section>
  </main>;
}

