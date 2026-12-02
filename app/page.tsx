import Desk from "@/components/Desk";
import { demos } from "@/lib/demos";
import { pictures } from "@/lib/pictures";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ mode?: string }> }) {
  const { mode } = await searchParams;
  return <Desk pictures={pictures()} demos={demos()} startMode={mode === "ask" ? "ask" : "trade"} />;
}
