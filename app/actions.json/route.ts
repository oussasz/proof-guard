import { actionJson, preflight } from "@/lib/actions";

export const dynamic = "force-static";

/** Maps the share links (/t/<mint>) to their Action, so a Blink client can unfurl them. */
export function GET() {
  return actionJson({ rules: [{ pathPattern: "/t/*", apiPath: "/api/actions/token/*" }, { pathPattern: "/check", apiPath: "/api/actions/token/any" }, { pathPattern: "/buy/*", apiPath: "/api/actions/swap/*" }] });
}
export const OPTIONS = preflight;
