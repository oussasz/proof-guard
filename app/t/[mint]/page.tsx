import type { Metadata } from "next";
import Desk from "@/components/Desk";
import { demos } from "@/lib/demos";
import { pictures } from "@/lib/pictures";

export const dynamic = "force-dynamic";

/** Share link: opens the desk and asks about this token straight away. Unfurls as a Blink. */
export async function generateMetadata({ params }: { params: Promise<{ mint: string }> }): Promise<Metadata> {
  const { mint } = await params;
  const base = process.env.PUBLIC_URL || "";
  return {
    title: "Is this token risky? · Crypto Desk",
    openGraph: { images: [`${base}/api/card/${mint}`] },
    twitter: { card: "summary_large_image", images: [`${base}/api/card/${mint}`] },
  };
}

export default async function TokenPage({ params }: { params: Promise<{ mint: string }> }) {
  const { mint } = await params;
  return <Desk pictures={pictures()} demos={demos()} ask={`Is ${mint} risky?`} startMode="ask" />;
}
