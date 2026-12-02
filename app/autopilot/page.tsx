import type { Metadata } from "next";
import Desk from "@/components/Desk";
import { demos } from "@/lib/demos";
import { pictures } from "@/lib/pictures";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Autopilot · Crypto Desk", description: "Atlas trades a paper portfolio on Solana on its own, and Proof Guard checks every trade against CoinGecko first." };

export default function AutopilotPage() {
  return <Desk pictures={pictures()} demos={demos()} startMode="trade" startView="autopilot" />;
}
