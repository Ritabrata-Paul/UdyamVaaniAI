import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "../../components/site-chrome";
import "../landing.css";

export const metadata: Metadata = {
  title: "About UdyamVaani AI",
  description: "See how kirana shopkeepers can record a sale by voice, track stock and credit, and plan for upcoming purchases.",
};

export default function About() {
  return (
    <div className="landing">
      <a className="skip" href="#main">Skip to content</a>
      <SiteHeader />
      <main id="main" className="landing-container about-page">
        <header className="about-hero">
          <h1>About UdyamVaani AI</h1>
          <p>At a busy kirana counter, the next customer can arrive before the last sale makes it into the notebook. UdyamVaani lets shopkeepers speak the details while they’re fresh, check the entry, and save it to their shop records.</p>
        </header>

        <section className="about-section">
          <h2>One sale in three languages</h2>
          <p>Imagine you’ve added 25 kg of rice to your inventory in English. A customer buys 2 kg and pays cash. Here’s how that sale moves from the counter to your records.</p>
          <ol className="about-example">
            <li><strong>Say what you sold.</strong> In Bengali, say <span lang="bn">“দুই কেজি চাল বিক্রি করেছি, প্রতি কেজি ষাট টাকা।”</span> That means you sold 2 kg of rice at ₹60 per kg. If the assistant asks how the customer paid, answer <span lang="bn">“নগদে”</span> (in cash).</li>
            <li><strong>Check and confirm.</strong> Review the product, quantity, payment method, and ₹120 total. Once you confirm, the sale appears in Transactions and the stock falls to 23 kg.</li>
            <li><strong>Ask what’s left.</strong> In Hindi, ask <span lang="hi">“मेरे पास कितना चावल बचा है?”</span> (“How much rice do I have left?”). The assistant uses your saved inventory to answer.</li>
          </ol>
        </section>

        <section className="about-section">
          <h2>Between sales</h2>
          <div className="about-features">
            <article className="card panel"><h3>Know when to reorder</h3><p>Set a reorder level when you add a product. Stock alerts also account for recent demand and how long your supplier takes to deliver.</p></article>
            <article className="card panel"><h3>Keep track of credit</h3><p>See what customers owe you and what you owe suppliers. When someone settles a bill, record the payment against their account.</p></article>
            <article className="card panel"><h3>Plan the next purchase</h3><p>The seven-day cash forecast uses recent paid sales, expenses, and balances with due dates. Enter a purchase amount to see how it could change your projected balance.</p></article>
          </div>
        </section>

        <section className="about-section">
          <h2>Try it with a sample shop</h2>
          <p>Open the read-only demo and ask “How much rice is left?” to check the sample inventory. To add your own products and save sales, open your workspace and sign in.</p>
          <div className="landing-actions"><Link className="primary" href="/demo">Open the demo</Link><Link className="secondary" href="/workspace">Open workspace</Link></div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
