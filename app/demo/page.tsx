import { redirect } from "next/navigation";

// The old chat demo is retired: the home page's "Try it" box runs the same real check, with no app to learn.
export default function DemoPage() {
  redirect("/#how");
}
