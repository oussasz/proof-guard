import type { Metadata } from "next";
import Desk from "@/components/Desk";
import { demos } from "@/lib/demos";
import { pictures } from "@/lib/pictures";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Try Proof Guard · live demo", description: "Ask a trading agent to buy, and watch Proof Guard check the trade against CoinGecko before anything is signed." };

export default async function DemoPage({ searchParams }: { searchParams: Promise<{ mode?: string }> }) {
  const { mode } = await searchParams;
  return <Desk pictures={pictures()} demos={demos()} startMode={mode === "ask" ? "ask" : "trade"} />;
}
