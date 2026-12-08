"use client";

import { formatUnits, type Address } from "viem";
import { useReadContract, useReadContracts } from "wagmi";
import { ELYSIUM, IS_LIVE, SITE } from "@/config/site";
import { elyResolverAbi, erc20Abi } from "./abis";
import { circles, ZERO } from "./coins";

export const HYPE = ZERO;
export const BPS = 10_000;

export type Member = { wallet: Address; joined: boolean; out: boolean; paid: number; missed: number; depositLeft: bigint };

export type Circle = {
  id: bigint;
  creator: Address;
  token: Address; // ZERO = HYPE
  contribution: bigint;
  deposit: bigint;
  roundLength: number;
  joinBy: number;
  start: number; // 0 until full
  closed: number; // rounds closed
  joined: number;
  feeBps: number;
  name: string;
  members: Member[]; // payout order
  pots: bigint[]; // per round: paid in so far, or paid out once closed
  shared: boolean[];
  round: number; // round open for paying, or members.length when done
  cancelled: boolean;
};

type RawView = {
  id: bigint;
  circle: {
    creator: Address;
    token: Address;
    contribution: bigint;
    deposit: bigint;
    roundLength: number;
    joinBy: number;
    start: number;
    closed: number;
    joined: number;
    feeBps: number;
    name: string;
    members: readonly Address[];
  };
  members: readonly { joined: boolean; out: boolean; paid: number; missed: number; depositLeft: bigint }[];
  pots: readonly bigint[];
  shared: readonly boolean[];
  round: bigint;
  cancelled: boolean;
};

export const toCircle = (r: RawView): Circle => ({
  id: r.id,
  creator: r.circle.creator,
  token: r.circle.token,
  contribution: r.circle.contribution,
  deposit: r.circle.deposit,
  roundLength: Number(r.circle.roundLength),
  joinBy: Number(r.circle.joinBy),
  start: Number(r.circle.start),
  closed: Number(r.circle.closed),
  joined: Number(r.circle.joined),
  feeBps: Number(r.circle.feeBps),
  name: r.circle.name,
  members: r.circle.members.map((wallet, i) => ({
    wallet,
    joined: r.members[i].joined,
    out: r.members[i].out,
    paid: Number(r.members[i].paid),
    missed: Number(r.members[i].missed),
    depositLeft: r.members[i].depositLeft,
  })),
  pots: [...r.pots],
  shared: [...r.shared],
  round: Number(r.round),
  cancelled: r.cancelled,
});

export const size = (c: Circle) => c.members.length;
export const done = (c: Circle) => c.closed >= size(c);
/** The full pot of a round, before the fee. */
export const fullPot = (c: Circle) => c.contribution * BigInt(size(c));
export const afterFee = (v: bigint, c: Circle) => (c.token === HYPE ? v - (v * BigInt(c.feeBps)) / BigInt(BPS) : v);
/** When round r opens and ends. */
export const opensAt = (c: Circle, r: number) => c.start + r * c.roundLength;
export const endsAt = (c: Circle, r: number) => c.start + (r + 1) * c.roundLength;
/** The round a clock reading falls in (capped at the last), for the viewer's clock. */
export const roundAt = (c: Circle, now: number) => Math.min(size(c) - 1, Math.max(0, Math.floor((now - c.start) / c.roundLength)));

/** Whether anyone can close the oldest open round now: it has ended, or every member still in has paid it. */
export function closable(c: Circle, now: number) {
  if (!c.start || done(c)) return false;
  const r = c.closed;
  return now >= endsAt(c, r) || c.members.every((m) => m.out || m.paid > r);
}

/** Where a circle stands, in words and a colour. */
export function phase(c: Circle, now: number): { text: string; tone: "gold" | "sea" | "amber" | "dim" } {
  if (done(c)) return { text: "Finished", tone: "dim" };
  if (!c.start) {
    if (c.cancelled || (now && now > c.joinBy)) return { text: "Didn't fill", tone: "dim" };
    return { text: `Joining · ${c.joined}/${size(c)}`, tone: "sea" };
  }
  return { text: `Round ${c.closed + 1} of ${size(c)}`, tone: "gold" };
}

export const toneClass = { gold: "border-gold/60 text-gold", sea: "border-sea/50 text-sea", amber: "border-amber/60 text-amber", dim: "text-muted" } as const;

/** An amount in a coin's own decimals, kept short. */
export function amountText(v: bigint, decimals = 18) {
  const x = Number(formatUnits(v, decimals));
  return x.toLocaleString("en-US", { maximumFractionDigits: x >= 1000 ? 2 : x >= 1 ? 4 : 6 });
}

export const daysText = (seconds: number) => {
  const d = seconds / 86_400;
  return d === 7 ? "week" : d === 14 ? "2 weeks" : `${d % 1 ? d.toFixed(1) : d} days`;
};

export function useCircles(ids: readonly bigint[]) {
  const q = useReadContract({ ...circles, functionName: "getCircles", args: [ids], query: { enabled: IS_LIVE && ids.length > 0, refetchInterval: 15_000 } });
  const list = ((q.data as readonly RawView[] | undefined) ?? []).map(toCircle);
  return { list, loading: q.isLoading && ids.length > 0 };
}

/** Circles a wallet is listed in, and the ones it made, newest first. */
export function useWalletIds(wallet?: Address) {
  const q = useReadContracts({
    contracts: [
      { ...circles, functionName: "circlesOf", args: [wallet ?? ZERO] },
      { ...circles, functionName: "createdBy", args: [wallet ?? ZERO] },
    ],
    query: { enabled: IS_LIVE && !!wallet, refetchInterval: 15_000 },
  });
  const ids = (i: number) => ((q.data?.[i]?.result as readonly bigint[] | undefined) ?? []).slice().reverse();
  return { member: ids(0), made: ids(1), loading: q.isLoading };
}

/** Every id in the lists, once, newest first. */
export const allIds = (...lists: (readonly bigint[])[]) => [...new Set(lists.flat().map(String))].map(BigInt).sort((a, b) => (a > b ? -1 : 1));

/** What's waiting for a wallet, per coin. */
export function useOwed(wallet: Address | undefined, tokens: readonly Address[]) {
  const q = useReadContract({
    ...circles,
    functionName: "owedMany",
    args: [wallet ?? ZERO, tokens],
    query: { enabled: IS_LIVE && !!wallet && tokens.length > 0, refetchInterval: 15_000 },
  });
  const r = (q.data as readonly bigint[] | undefined) ?? [];
  return tokens.map((token, i) => ({ token, amount: r[i] ?? 0n }));
}

export type TokenMeta = { symbol: string; decimals: number; ok: boolean };

/** Ticker and decimals for each coin (HYPE for the zero address). `ok` is false until the coin answers as a token. */
export function useTokenMeta(tokens: readonly Address[]) {
  const list = [...new Set(tokens.map((t) => t.toLowerCase()))].filter((t) => t !== HYPE) as Address[];
  const q = useReadContracts({
    allowFailure: true,
    contracts: list.flatMap((address) => [
      { address, abi: erc20Abi, functionName: "symbol" as const, chainId: ELYSIUM.id },
      { address, abi: erc20Abi, functionName: "decimals" as const, chainId: ELYSIUM.id },
    ]),
    query: { enabled: list.length > 0, staleTime: 300_000 },
  });
  return (t: Address): TokenMeta => {
    if (t === HYPE) return { symbol: "HYPE", decimals: 18, ok: true };
    const i = list.indexOf(t.toLowerCase() as Address);
    const sym = q.data?.[2 * i]?.result as string | undefined;
    const dec = q.data?.[2 * i + 1]?.result as number | undefined;
    return { symbol: sym ? `$${sym}` : `${t.slice(0, 6)}…`, decimals: dec ?? 18, ok: sym != null && dec != null };
  };
}

const ELY = /^[a-z0-9-]+\.ely$/i;
const HEX = /^0x[0-9a-fA-F]{40}$/;

/** Several wallets typed as 0x… or name.ely, resolved in one read. Undefined where it's neither (yet). */
export function useWalletsInput(texts: readonly string[]): { addresses: (Address | undefined)[]; looking: boolean } {
  const labels = texts.map((t) => (ELY.test(t.trim()) ? t.trim().slice(0, -4).toLowerCase() : null));
  const asks = labels.filter((l): l is string => !!l);
  const q = useReadContracts({
    allowFailure: true,
    contracts: asks.map((label) => ({ address: SITE.elyNames.resolver, abi: elyResolverAbi, functionName: "resolve" as const, args: [label] as const, chainId: ELYSIUM.id })),
    query: { enabled: asks.length > 0, staleTime: 60_000 },
  });
  let k = 0;
  const addresses = texts.map((t, i) => {
    if (HEX.test(t.trim())) return t.trim() as Address;
    if (!labels[i]) return undefined;
    const r = q.data?.[k++]?.result as Address | undefined;
    return r && r !== ZERO ? r : undefined;
  });
  return { addresses, looking: q.isLoading && asks.length > 0 };
}

export function useWalletInput(text: string) {
  const { addresses, looking } = useWalletsInput([text]);
  return { address: addresses[0], looking, unknown: !!text.trim() && !looking && !addresses[0] };
}

export const textBytes = (s: string) => new TextEncoder().encode(s).length;
export const same = (a?: string, b?: string) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
