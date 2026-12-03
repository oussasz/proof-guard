import type { Metadata } from "next";
import "../../landing.css";
import TokenPage from "@/components/landing/TokenPage";

export const dynamic = "force-dynamic";

/** Share link: in a Blink client it unfolds into the guarded buy card; in a browser, Proof Guard's live verdict. */
export async function generateMetadata({ params }: { params: Promise<{ mint: string }> }): Promise<Metadata> {
  const { mint } = await params;
  const base = process.env.PUBLIC_URL || "";
  return { title: "Is this token safe to buy? · Proof Guard", openGraph: { images: [`${base}/api/card/${mint}`] }, twitter: { card: "summary_large_image", images: [`${base}/api/card/${mint}`] } };
}

export default async function Page({ params }: { params: Promise<{ mint: string }> }) {
  const { mint } = await params;
  return <TokenPage mint={mint} mode="check" />;
}
