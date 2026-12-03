import "./landing.css";
import { SiteFoot, SiteNav } from "@/components/landing/Chrome";
import { mono, sans } from "@/components/landing/fonts";

export default function NotFound() {
  return (
    <div className={`pg ${sans.variable} ${mono.variable}`}>
      <SiteNav />
      <main className="pg-doc pg-404">
        <h1 className="pg-title">
          Void. <em>This page doesn&apos;t exist.</em>
        </h1>
        <p className="pg-lede">Nothing leaves without proof, and nothing was found here.</p>
        <p className="pg-embed-links">
          <a className="pg-btn ink" href="/">
            Back to Proof Guard
          </a>
          <a className="pg-btn" href="/connect">
            Connect your agent
          </a>
        </p>
      </main>
      <SiteFoot />
    </div>
  );
}
