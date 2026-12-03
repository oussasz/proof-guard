import type { Metadata } from "next";
import "../landing.css";
import AtlasPage from "@/components/landing/AtlasPage";
import { SiteFoot, SiteNav } from "@/components/landing/Chrome";
import { mono, sans } from "@/components/landing/fonts";
import { publicView } from "@/lib/autopilot";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Atlas · an AI trader on Proof Guard",
  description: "Atlas, an AI trading agent made by the oovi team, trades a paper portfolio on Solana on its own. Every trade goes through Proof Guard first. Live.",
};

export default function AutopilotPage() {
  return (
    <div className={`pg ${sans.variable} ${mono.variable}`}>
      <SiteNav />
      <AtlasPage initial={publicView()} />
      <SiteFoot />
    </div>
  );
}
