import Link from "next/link";
import { ArrowUpRight, AudioLines, LogIn } from "lucide-react";

export const hasWorkspaceAuth = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
export const projectRepo = "https://github.com/Ritabrata-Paul/UdyamVaaniAI";

function SiteLogo() {
  return (
    <Link className="brand" href="/" aria-label="UdyamVaani AI home">
      <span className="brand-icon"><AudioLines size={23} strokeWidth={2.2} aria-hidden="true" /></span>
      <b>UdyamVaani<span className="brand-ai"> AI</span></b>
    </Link>
  );
}

export function SiteHeader() {
  return (
    <header className="landing-header">
      <div className="landing-container landing-nav">
        <SiteLogo />
        <nav aria-label="Main navigation">
          <Link href="/#shop-tools">Shop tools</Link>
          <Link href="/#how-it-works">How it works</Link>
          <Link href="/developers">Developers</Link>
        </nav>
        {hasWorkspaceAuth && <Link className="secondary landing-sign-in" href="/workspace?sign-in=1"><LogIn size={16} aria-hidden="true" />Sign in</Link>}
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="landing-footer">
      <div className="landing-container">
        <div className="landing-footer-content">
          <div className="landing-footer-brand">
            <SiteLogo />
            <p>Voice-first sales, stock, and credit records for independent shopkeepers.</p>
          </div>
          <nav aria-label="Shop links">
            <h2>For shopkeepers</h2>
            <Link href="/#how-it-works">How it works</Link>
            <Link href="/demo">Sample shop</Link>
            <Link href="/demo/accounts">Merchant demo sign-in</Link>
            {hasWorkspaceAuth && <Link href="/workspace">Open workspace</Link>}
          </nav>
          <nav aria-label="Project links">
            <h2>Project</h2>
            <Link href="/about">About</Link>
            <Link href="/developers">Developers</Link>
            <a href={projectRepo}>GitHub <ArrowUpRight size={14} aria-hidden="true" /></a>
          </nav>
        </div>
        <div className="landing-footer-bottom"><span>© 2026 UdyamVaani AI</span><span>India Runs on Voice hackathon prototype</span></div>
      </div>
    </footer>
  );
}
