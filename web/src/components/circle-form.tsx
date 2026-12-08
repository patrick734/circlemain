"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { isAddress, parseEventLogs, parseUnits, type Address } from "viem";
import { useAccount, useReadContract } from "wagmi";
import { IS_LIVE, SITE } from "@/config/site";
import { circlesAbi } from "@/lib/abis";
import { circles } from "@/lib/coins";
import { HYPE, amountText, same, textBytes, useTokenMeta, useWalletsInput } from "@/lib/circles";
import { Note, chip, useSend } from "./send";

const input = "h-10 w-full border border-line bg-panel-2 px-3 text-[13.5px] outline-none focus:border-gold/60";

/** Parses a typed amount in a coin's decimals; undefined if it isn't a positive number that fits. */
function toUnits(text: string, decimals: number) {
  const t = text.trim().replace(/,/g, "");
  if (!/^\d+(\.\d+)?$/.test(t)) return undefined;
  try {
    const v = parseUnits(t, decimals);
    return v > 0n && v < 2n ** 120n ? v : undefined;
  } catch {
    return undefined;
  }
}

/** The members, in payout order: add, remove, move, shuffle. */
function MembersList({ rows, setRows, me }: { rows: string[]; setRows: (r: string[]) => void; me?: Address }) {
  const set = (i: number, v: string) => setRows(rows.map((r, k) => (k === i ? v : r)));
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= rows.length) return;
    const next = [...rows];
    [next[i], next[j]] = [next[j], next[i]];
    setRows(next);
  };
  const shuffle = () => {
    const next = [...rows];
    for (let i = next.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [next[i], next[j]] = [next[j], next[i]];
    }
    setRows(next);
  };
  const hasMe = !!me && rows.some((r) => same(r.trim(), me));
  return (
    <div className="space-y-2">
      <span className="label block">Members, in payout order</span>
      {rows.map((r, i) => (
        <div key={i} className="flex items-center gap-1.5">
          <span className="num w-14 flex-none text-[11.5px] text-muted">Round {i + 1}</span>
          <input
            value={r}
            onChange={(e) => set(i, e.target.value.trim())}
            placeholder="0x… or name.ely"
            aria-label={`member ${i + 1}`}
            spellCheck={false}
            className={`num min-w-0 ${input} !text-[12.5px]`}
          />
          <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="btn h-10 !px-2" aria-label={`move ${i + 1} up`}>
            ↑
          </button>
          <button type="button" onClick={() => move(i, 1)} disabled={i === rows.length - 1} className="btn h-10 !px-2" aria-label={`move ${i + 1} down`}>
            ↓
          </button>
          <button
            type="button"
            onClick={() => setRows(rows.filter((_, k) => k !== i))}
            disabled={rows.length <= SITE.circle.minMembers}
            className="btn h-10 !px-2"
            aria-label={`remove ${i + 1}`}
          >
            ×
          </button>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setRows([...rows, ""])} disabled={rows.length >= SITE.circle.maxMembers} className="btn h-9">
          + Add member
        </button>
        {me && !hasMe && (
          <button type="button" onClick={() => setRows(rows.some((x) => !x.trim()) ? rows.map((x, k) => (k === rows.findIndex((y) => !y.trim()) ? me : x)) : [...rows, me])} className="btn h-9">
            Add me
          </button>
        )}
        <button type="button" onClick={shuffle} className="btn h-9">
          Shuffle order
        </button>
      </div>
      <p className="text-[12px] text-muted">The member in round 1 gets the first pot, the last gets the last. Early pots are like a loan from the group; late ones are savings.</p>
    </div>
  );
}

/** Make a circle: name, coin, contribution, round length, deposit, members in payout order, join deadline. */
export function CircleForm() {
  const router = useRouter();
  const { address } = useAccount();
  const [name, setName] = useState("");
  const [coinMode, setCoinMode] = useState<"hype" | "coin">("hype");
  const [coinIn, setCoinIn] = useState("");
  const [amountIn, setAmountIn] = useState("");
  const [roundDays, setRoundDays] = useState<number>(SITE.circle.defaultRoundDays);
  const [depositRounds, setDepositRounds] = useState(1);
  const [joinDays, setJoinDays] = useState<number>(SITE.circle.defaultJoinDays);
  const [rows, setRows] = useState<string[]>(Array(SITE.circle.startRows).fill(""));
  const feeBps = Number((useReadContract({ ...circles, functionName: "feeBps", query: { enabled: IS_LIVE } }).data as number | undefined) ?? 0);
  const { busy, msg, run } = useSend();

  const token: Address | undefined = coinMode === "hype" ? HYPE : isAddress(coinIn.trim()) ? (coinIn.trim() as Address) : undefined;
  const meta = useTokenMeta(token && token !== HYPE ? [token] : []);
  const m = token ? meta(token) : undefined;
  const contribution = m?.ok ? toUnits(amountIn, m.decimals) : undefined;
  const { addresses, looking } = useWalletsInput(rows);
  const n = rows.length;
  const depRounds = Math.min(depositRounds, n);
  const deposit = contribution ? contribution * BigInt(depRounds) : undefined;
  const pot = contribution ? contribution * BigInt(n) : undefined;
  const dupe = addresses.some((a, i) => a && addresses.findIndex((b) => same(a, b)) !== i);

  const problem = !IS_LIVE
    ? "Circles isn't live yet."
    : !name.trim()
      ? "Give the circle a name."
      : textBytes(name.trim()) > SITE.circle.maxName
        ? `Keep the name to ${SITE.circle.maxName} characters.`
        : coinMode === "coin" && !token
          ? "Paste the coin's address."
          : !m?.ok
            ? "That address isn't a coin on Elysium."
            : !contribution
              ? "Enter what each member pays per round."
              : looking
                ? "Looking up names…"
                : addresses.some((a) => !a)
                  ? `Fill in every member (row ${addresses.findIndex((a) => !a) + 1} isn't a wallet).`
                  : dupe
                    ? "A wallet is listed twice."
                    : null;

  const make = () =>
    run((w) => {
      const joinBy = Math.floor(Date.now() / 1000) + joinDays * 86_400;
      return w({
        ...circles,
        functionName: "create",
        args: [name.trim(), token!, contribution!, deposit!, roundDays * 86_400, joinBy, addresses as Address[]],
      });
    }, "Your circle is up. Opening it…").then((r) => {
      if (!r) return;
      const ev = parseEventLogs({ abi: circlesAbi, logs: r.logs, eventName: "CircleCreated" })[0];
      if (ev) router.push(`/circle/${ev.args.id}`);
    });

  const sym = m?.ok ? m.symbol : "";
  return (
    <div className="space-y-4">
      <div>
        <span className="label block">Name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Friday savers, Family pot, Rent club" aria-label="name" className={`mt-1.5 ${input}`} />
      </div>

      <div className="space-y-1.5">
        <span className="label block">Each member pays, every round</span>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setCoinMode("hype")} className={chip(coinMode === "hype")}>
            HYPE
          </button>
          <button type="button" onClick={() => setCoinMode("coin")} className={chip(coinMode === "coin")}>
            Another coin
          </button>
        </div>
        {coinMode === "coin" && (
          <input value={coinIn} onChange={(e) => setCoinIn(e.target.value.trim())} placeholder="0x… coin address" aria-label="coin" spellCheck={false} className={`num ${input}`} />
        )}
        <div className="flex items-center gap-2">
          <input value={amountIn} onChange={(e) => setAmountIn(e.target.value)} placeholder="0.0" inputMode="decimal" aria-label="contribution" className={`num ${input}`} />
          <span className="num w-24 flex-none truncate text-[13px] text-soft">{sym || "—"}</span>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <span className="label block">Round length</span>
          <div className="flex flex-wrap gap-2">
            {SITE.circle.roundDays.map((d) => (
              <button key={d} type="button" onClick={() => setRoundDays(d)} className={chip(roundDays === d)}>
                {d === 7 ? "1 week" : d === 14 ? "2 weeks" : `${d} days`}
              </button>
            ))}
          </div>
        </div>
        <div className="space-y-1.5">
          <span className="label block">Time to join</span>
          <div className="flex flex-wrap gap-2">
            {SITE.circle.joinDays.map((d) => (
              <button key={d} type="button" onClick={() => setJoinDays(d)} className={chip(joinDays === d)}>
                {d === 1 ? "1 day" : `${d} days`}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="space-y-1.5">
        <span className="label block">Deposit each member locks</span>
        <div className="flex flex-wrap gap-2">
          {SITE.circle.depositRounds
            .filter((k) => k <= n)
            .map((k) => (
              <button key={k} type="button" onClick={() => setDepositRounds(k)} className={chip(depRounds === k)}>
                {k === 1 ? "1 round" : `${k} rounds`}
              </button>
            ))}
          {n > Math.max(...SITE.circle.depositRounds) && (
            <button type="button" onClick={() => setDepositRounds(n)} className={chip(depRounds === n)}>
              Every round ({n})
            </button>
          )}
        </div>
        <p className="text-[12px] leading-relaxed text-muted">
          It covers missed payments and comes back at the end. A bigger deposit protects the group better from someone who takes their pot and stops paying.
        </p>
      </div>

      <MembersList rows={rows} setRows={setRows} me={address} />

      {contribution && pot && deposit && (
        <div className="border border-line bg-panel-2 px-3.5 py-3 text-[13px] leading-relaxed text-soft">
          Each of the {n} members locks <b className="text-text">{amountText(deposit, m!.decimals)} {sym}</b> to join, then pays{" "}
          <b className="text-text">
            {amountText(contribution, m!.decimals)} {sym}
          </b>{" "}
          every {roundDays === 7 ? "week" : `${roundDays} days`} for {n} rounds. Each round one member takes the pot of{" "}
          <b className="text-gold">
            {amountText(token === HYPE ? pot - (pot * BigInt(feeBps)) / 10_000n : pot, m!.decimals)} {sym}
          </b>
          {token === HYPE ? ` (after the ${feeBps / 100}% fee)` : " (no fee on coins)"}. It starts as soon as everyone has joined, within {joinDays === 1 ? "1 day" : `${joinDays} days`}.
        </div>
      )}

      <button type="button" onClick={() => void make()} disabled={!!problem || !!busy} className="btn btn-gold h-11 w-full">
        {busy ?? "Make the circle"}
      </button>
      {problem && !busy && <p className="text-[12px] text-muted">{problem}</p>}
      <Note msg={msg} />
    </div>
  );
}
