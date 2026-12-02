import type { Metadata } from "next";
import Desk from "@/components/Desk";
import { demos } from "@/lib/demos";
import { pictures } from "@/lib/pictures";

export const dynamic = "force-dynamic";

/** Share link for the guarded buy Blink (/buy/<mint>): in a Blink client it unfolds into the buy card. */
export async function generateMetadata({ params }: { params: Promise<{ mint: string }> }): Promise<Metadata> {
  const { mint } = await params;
  const base = process.env.PUBLIC_URL || "";
  return { title: "Buy through Proof Guard · Crypto Desk", openGraph: { images: [`${base}/api/card/${mint}`] }, twitter: { card: "summary_large_image", images: [`${base}/api/card/${mint}`] } };
}

export default async function BuyPage({ params }: { params: Promise<{ mint: string }> }) {
  const { mint } = await params;
  return <Desk pictures={pictures()} demos={demos()} ask={`Buy $20 of ${mint} with SOL.`} startMode="trade" />;
}
