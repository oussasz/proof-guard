import { redirect } from "next/navigation";

// The old chat demo is retired: Proof Guard is used from your own agent (see /#use).
export default function DemoPage() {
  redirect("/#use");
}
