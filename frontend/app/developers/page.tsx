import type { Metadata } from "next";
import { ArrowUpRight, Github } from "lucide-react";
import { projectRepo, SiteFooter, SiteHeader } from "../../components/site-chrome";
import "../landing.css";

export const metadata: Metadata = {
  title: "Developers · UdyamVaani AI",
  description: "Meet the contributors who built the UdyamVaani AI shop workspace prototype.",
};

const contributors = [
  { name: "Ritabrata Paul", initials: "RP", role: "Lead contributor", github: "Ritabrata-Paul" },
  { name: "Srija Biswas", initials: "SB", role: "Contributor", github: "srijabiswas-01" },
  { name: "Payel Bag", initials: "PB", role: "Contributor", github: "payelbag23-code" },
];

export default function DevelopersPage() {
  return (
    <div className="landing">
      <a className="skip" href="#main">Skip to content</a>
      <SiteHeader />
      <main id="main" className="landing-container site-team">
        <h1>Developers</h1>
        <p className="site-team-intro">Meet the contributors who built UdyamVaani AI for the Scaler × Wispr Flow Hackathon.</p>
        <div className="site-team-grid">
          {contributors.map(({ name, initials, role, github }) => (
            <article className="site-team-member" key={github}>
              <span className="site-team-initials" aria-hidden="true">{initials}</span>
              <h2>{name}</h2>
              <p>{role}</p>
              <a className="secondary" href={`https://github.com/${github}`} aria-label={`${name} on GitHub`}>
                <Github size={17} aria-hidden="true" />{github}<ArrowUpRight size={15} aria-hidden="true" />
              </a>
            </article>
          ))}
        </div>
        <a className="primary site-team-source" href={projectRepo}>View the project on GitHub <ArrowUpRight size={16} aria-hidden="true" /></a>
      </main>
      <SiteFooter />
    </div>
  );
}
