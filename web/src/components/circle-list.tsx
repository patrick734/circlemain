"use client";

import Link from "next/link";
import type { Address } from "viem";
import { useAccount, useReadContract } from "wagmi";
import { IS_LIVE, SITE } from "@/config/site";
import { circles, lastIds, useNames } from "@/lib/coins";
import { short } from "@/lib/format";
import { useMounted, useNow } from "@/lib/hooks";
import { allIds, amountText, daysText, done, phase, roundAt, same, size, toneClass, useCircles, useTokenMeta, useWalletIds, type Circle } from "@/lib/circles";
import { Section } from "./ui";

/** What a member needs to do in a circle now, if anything. */
function todo(c: Circle, me: Address | undefined, t: number): string | null {
  const x = c.members.find((m) => same(m.wallet, me));
  if (!x || done(c) || !t) return null;
  if (!c.start) {
    if (c.cancelled || t > c.joinBy) return x.joined ? "take deposit back" : null;
    return x.joined ? null : "join";
  }
  if (x.out) return null;
  return x.paid < size(c) && x.paid <= roundAt(c, t) ? `pay round ${x.paid + 1}` : null;
}

/** Circles as rows: name, terms, where it stands, and what the viewer needs to do. */
function CircleRows({ list, empty, me }: { list: Circle[]; empty: string; me?: Address }) {
  const names = useNames(list.map((c) => c.creator));
  const meta = useTokenMeta(list.map((c) => c.token));
  const now = useNow();
  const mounted = useMounted();
  const t = mounted ? now : 0;
  if (!list.length) return <p className="text-[13px] text-muted">{empty}</p>;
  return (
    <div className="divide-y divide-line border border-line">
      {list.map((c) => {
        const m = meta(c.token);
        const ph = phase(c, t);
        const action = todo(c, me, t);
        return (
          <Link key={c.id.toString()} href={`/circle/${c.id}`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-3.5 py-3 hover:bg-panel-2">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] text-text">
                <span className="num text-[12px] text-dim">#{c.id.toString()} </span>
                {c.name}
              </span>
              <span className="num block text-[11.5px] text-muted">
                {amountText(c.contribution, m.decimals)} {m.symbol} every {daysText(c.roundLength)} · {size(c)} members · by {names(c.creator) ?? short(c.creator)}
              </span>
            </span>
            <span className="flex items-center gap-2">
              {action && <span className="chip border-amber/60 text-amber">{action}</span>}
              <span className={`chip ${toneClass[ph.tone]}`}>{ph.text}</span>
            </span>
          </Link>
        );
      })}
    </div>
  );
}

/** The newest circles anyone made. */
export function Newest({ index }: { index: string }) {
  const count = useReadContract({ ...circles, functionName: "circleCount", query: { enabled: IS_LIVE, refetchInterval: 30_000 } }).data as bigint | undefined;
  const { list, loading } = useCircles(lastIds(count, SITE.circlesShown));
  return (
    <Section id="circles" index={index} title="Newest circles">
      {!IS_LIVE ? (
        <p className="text-[13px] text-muted">Circles appear here once the contract is live.</p>
      ) : loading ? (
        <p className="text-[13px] text-muted">Loading…</p>
      ) : (
        <CircleRows list={list} empty="No circles yet. Make the first one." />
      )}
      <p className="mt-2 text-[12px] text-muted">Only the wallets a circle lists can join it.</p>
    </Section>
  );
}

/** The connected wallet's circles. */
export function Mine({ index }: { index: string }) {
  const { address } = useAccount();
  const off = !IS_LIVE ? "This fills in once the contract is live." : !address ? "Connect your wallet to see your circles." : null;
  return (
    <Section id="mine" index={index} title="Your circles">
      {off ? <p className="text-[13px] text-muted">{off}</p> : <WalletCircles wallet={address!} you />}
    </Section>
  );
}

/** Any wallet's circles: the ones it's in, and the ones it made without being in them. */
export function WalletCircles({ wallet, you = false }: { wallet: Address; you?: boolean }) {
  const ids = useWalletIds(wallet);
  const { list, loading } = useCircles(allIds(ids.member, ids.made));
  if (!IS_LIVE) return <p className="text-[13px] text-muted">Circles appear here once the contract is live.</p>;
  if (ids.loading || loading) return <p className="text-[13px] text-muted">Loading…</p>;
  const inIt = list.filter((c) => c.members.some((m) => same(m.wallet, wallet)));
  const madeOnly = list.filter((c) => same(c.creator, wallet) && !inIt.includes(c));
  return (
    <div className="space-y-5">
      <div>
        <span className="label mb-2 block">{you ? "Circles you're in" : "Circles it's in"}</span>
        <CircleRows list={inIt} empty={you ? "You're not in a circle yet. Make one, or ask a friend to list your wallet." : "None."} me={wallet} />
      </div>
      {madeOnly.length > 0 && (
        <div>
          <span className="label mb-2 block">{you ? "Made by you (you're not a member)" : "Made by it (not a member)"}</span>
          <CircleRows list={madeOnly} empty="None." />
        </div>
      )}
    </div>
  );
}
