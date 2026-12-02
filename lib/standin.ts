// A stand-in for Claude, for tests and for running the page without a Claude key (DESK_STANDIN=1).
// It plays the same moves a real run makes, on real CoinGecko data: Sherlock looks the token up, reads it
// and its price history; Atlas writes a memo from the facts, with one wrong number on purpose so Proof's
// check and the send-back can be seen; Proof and the fix pass answer like the real prompts ask.
// It never pretends to be the model: the report's `model` says "stand-in".

type Msg = { role: string; content: any };
const textOf = (c: any): string => (typeof c === "string" ? c : (c ?? []).map((b: any) => b.text ?? b.content ?? "").join("\n"));
const ADDR = /[1-9A-HJ-NP-Za-km-z]{32,44}/;

let ids = 0;
const toolUse = (name: string, input: Record<string, string>) => ({
  id: `toolu_standin_${++ids}`,
  stop_reason: "tool_use",
  content: [{ type: "tool_use", id: `toolu_standin_${ids}`, name, input }],
});

function scout(messages: Msg[]) {
  const first = textOf(messages[0].content);
  const results = messages.filter((m) => m.role === "user" && Array.isArray(m.content) && m.content[0]?.type === "tool_result").map((m) => String(m.content[0].content));
  const calls = messages.filter((m) => m.role === "assistant").flatMap((m) => m.content.filter((b: any) => b.type === "tool_use"));
  const last = calls[calls.length - 1];
  const done = (notes: string) => ({ id: "standin", stop_reason: "end_turn", content: [{ type: "text", text: notes }] });

  if (!calls.length) {
    const addr = first.match(ADDR)?.[0];
    if (addr && /is a wallet/.test(first)) return toolUse("read_wallet", { address: addr });
    if (addr) return toolUse("check_token", { address: addr });
    const word = first.replace(/^Question:\s*/, "").match(/\b[A-Z][A-Z0-9]{1,9}\b/)?.[0] ?? first.replace(/^Question:\s*/, "").split(/\s+/).find((w) => w.length > 2) ?? "SOL";
    return toolUse("find_token", { query: word });
  }
  const out = results[results.length - 1] ?? "";
  if (last.name === "find_token") {
    const addr = out.match(ADDR)?.[0];
    return addr ? toolUse("check_token", { address: addr }) : done("Nothing found.");
  }
  if (last.name === "read_wallet") {
    const mints = [...out.matchAll(/\(([1-9A-HJ-NP-Za-km-z]{32,44})\): \$/g)].map((m) => m[1]).filter((a) => !a.startsWith("So111") && !a.startsWith("EPjF") && !a.startsWith("Es9v"));
    return mints[0] ? toolUse("check_token", { address: mints[0] }) : done("The wallet holds nothing with a price.");
  }
  if (last.name === "check_token" && !calls.some((c: any) => c.name === "price_history")) return toolUse("price_history", { address: last.input.address });
  return done("Checked the token and its last 30 days. Nothing odd beyond the flags.");
}

/** Facts in the brief look like "[F7] Bonk · Share held by the top 10 wallets: 40.6%". */
function factsIn(brief: string) {
  return [...brief.matchAll(/^\[(F\d+)\] (.+?) · (.+?): (.+)$/gm)].map((m) => ({ id: m[1], symbol: m[2], label: m[3], shown: m[4] }));
}

function memo(brief: string) {
  const facts = factsIn(brief);
  const f = (label: RegExp) => facts.find((x) => label.test(x.label));
  const risk = brief.match(/: risk (HIGH|MEDIUM|LOW|UNKNOWN)/)?.[1]?.toLowerCase() ?? "unknown";
  const sym = facts[0]?.symbol ?? "This token";
  const liq = f(/^Liquidity in all pools/) ?? f(/^Liquidity in the biggest pool/);
  const top = f(/top 10/);
  const mint = f(/mint/);
  const age = f(/oldest pool/);
  const c30 = f(/Price change, \d+ days/);
  const findings: string[] = [];
  if (liq) {
    // On purpose: double the liquidity, so Proof has something to catch.
    const n = Number(liq.shown.replace(/[^\d.]/g, "")) * 2;
    findings.push(`Liquidity is ${liq.shown.replace(/[\d.]+/, String(Math.round(n * 100) / 100))} across its pools [${liq.id}].`);
  }
  if (top) findings.push(`The top 10 wallets hold ${top.shown} of the supply [${top.id}].`);
  if (mint) findings.push(`${mint.shown === "no" ? "Nobody can" : "The creator can still"} mint new tokens [${mint.id}].`);
  if (age) findings.push(`Its oldest pool is ${age.shown} old [${age.id}].`);
  if (c30) findings.push(`Over the period the price changed ${c30.shown} [${c30.id}].`);
  return {
    summary: `${sym} comes out at ${risk} risk on the data we could check${top ? ` [${top.id}]` : ""}.`,
    findings,
    watch: top ? `Watch the biggest holders: they hold ${top.shown} [${top.id}].` : `Watch liquidity${liq ? ` [${liq.id}]` : ""}.`,
  };
}

function fix(prompt: string) {
  const facts = factsIn(prompt);
  const asked = [...prompt.matchAll(/^(\d+)\. (.+)$/gm)];
  return {
    lines: asked.map((m) => {
      const id = m[2].match(/\[(F\d+)\]/)?.[1];
      const fact = facts.find((x) => x.id === id);
      return { n: Number(m[1]), text: fact ? `${fact.label}: ${fact.shown} [${fact.id}].` : "" };
    }),
  };
}

export function standin() {
  const wrap = (parsed: unknown) => ({ id: "standin", stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(parsed) }], parsed_output: parsed });
  return {
    messages: {
      async create(p: { messages: Msg[] }) {
        await new Promise((r) => setTimeout(r, 400));
        return scout(p.messages);
      },
      async parse(p: { system: string; messages: Msg[] }) {
        await new Promise((r) => setTimeout(r, 600));
        const content = textOf(p.messages[0].content);
        if (p.system.startsWith("You are Proof")) return wrap({ lines: [...content.matchAll(/^(\d+)\. /gm)].map((m) => ({ n: Number(m[1]), supported: true, why: "" })) });
        if (content.includes("Proof found problems")) return wrap(fix(content));
        if (content.startsWith("ALERT")) {
          const f = content.match(/\[(F\d+)\] now ([^,\n]+)/);
          return wrap({ why: f ? `Holders now face ${f[2]} [${f[1]}], so selling could move the price more than before.` : "" });
        }
        return wrap(memo(content));
      },
    },
  };
}
