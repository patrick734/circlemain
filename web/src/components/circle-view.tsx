"use client";

import Link from "next/link";
import { useState } from "react";
import type { Address } from "viem";
import { useAccount, useBalance, useReadContract } from "wagmi";
import { ELYSIUM, IS_LIVE, SITE } from "@/config/site";
import { erc20Abi } from "@/lib/abis";
import { circles, useNames, ZERO } from "@/lib/coins";
import { short } from "@/lib/format";
import { explain, useMounted, useNow, useReadyWallet } from "@/lib/hooks";
import {
  HYPE,
  afterFee,
  amountText,
  closable,
  daysText,
  done,
  endsAt,
  fullPot,
  opensAt,
  phase,
  roundAt,
  same,
  size,
  toCircle,
  toneClass,
  useOwed,
  useTokenMeta,
  type Circle,
  type TokenMeta,
} from "@/lib/circles";
import { Note, dateText, until, useSend } from "./send";

type Send = ReturnType<typeof useSend>;

/** One circle: its terms, schedule, members, and what the viewer can do. */
export function CircleView({ id }: { id: bigint }) {
  const { address } = useAccount();
  const now = useNow();
  const mounted = useMounted();
  const q = useReadContract({ ...circles, functionName: "getCircle", args: [id], query: { enabled: IS_LIVE, refetchInterval: 10_000 } });
  const c = q.data ? toCircle(q.data as Parameters<typeof toCircle>[0]) : undefined;
  const names = useNames(c ? [c.creator, ...c.members.map((m) => m.wallet)] : []);
  const meta = useTokenMeta(c ? [c.token] : []);
  // Live here so their messages stay on screen when the box they came from changes (joining starts the circle, closing
  // the last round ends it).
  const act = useSend();
  const closer = useSend();
  if (!IS_LIVE) return <p className="panel p-5 text-[14px] text-soft">Circles appear here once the contract is live.</p>;
  if (q.isLoading) return <p className="panel p-5 text-[14px] text-muted">Loading circle #{id.toString()}…</p>;
  if (!c) return <p className="panel p-5 text-[14px] text-soft">There&apos;s no circle #{id.toString()}.</p>;
  const t = mounted ? now : 0;
  const who = (w: Address) => (names(w) ?? short(w)) + (same(w, address) ? " (you)" : "");
  const m = meta(c.token);
  const ph = phase(c, t);
  const me = c.members.findIndex((x) => same(x.wallet, address));

  return (
    <div className="space-y-4">
      <div className="panel p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="label">Circle #{c.id.toString()}</span>
            <h1 className="mt-1 break-words text-[24px] font-semibold tracking-tight sm:text-[32px]">{c.name}</h1>
            <p className="num mt-1 text-[12px] text-muted">
              made by{" "}
              <Link href={`/wallet/${c.creator}`} className="text-soft hover:text-sea">
                {who(c.creator)}
              </Link>
              {c.start && mounted ? ` · started ${dateText(c.start)}` : ""}
            </p>
          </div>
          <span className={`chip ${toneClass[ph.tone]}`}>
            <span className="dot !h-1.5 !w-1.5" />
            {ph.text}
          </span>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 border-t border-line pt-4 sm:grid-cols-4">
          <Fact label="Each round, each member" value={`${amountText(c.contribution, m.decimals)} ${m.symbol}`} accent />
          <Fact label="Each pot" value={`${amountText(afterFee(fullPot(c), c), m.decimals)} ${m.symbol}`} />
          <Fact label="Rounds" value={`${size(c)} × ${daysText(c.roundLength)}`} />
          <Fact label="Deposit" value={`${amountText(c.deposit, m.decimals)} ${m.symbol}`} />
        </div>
        <p className="mt-3 text-[12px] leading-relaxed text-muted">
          {c.token === HYPE ? `${c.feeBps / 100}% of each HYPE pot goes to the fee vault. ` : "No fee on coin circles. "}
          A missed payment is taken from that member&apos;s deposit; a member whose deposit runs out is out, and if their pot hasn&apos;t come yet it&apos;s shared by the
          others. Deposits come back after the last round.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_420px]">
        <div className="space-y-4">
          <Schedule c={c} m={m} who={who} t={t} mounted={mounted} />
          <Members c={c} m={m} who={who} />
        </div>
        <div className="space-y-4">
          {me >= 0 ? <YouBox c={c} i={me} m={m} t={t} mounted={mounted} act={act} /> : act.msg && <MsgBox send={act} />}
          <CloseBox c={c} m={m} who={who} t={t} closer={closer} />
          {address && <OwedBox me={address} token={c.token} m={m} />}
        </div>
      </div>
    </div>
  );
}

function MsgBox({ send }: { send: Send }) {
  return (
    <div className="panel p-4 sm:p-5">
      <Note msg={send.msg} />
    </div>
  );
}

function Fact({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="min-w-0 border border-line bg-panel-2 px-3 py-2.5">
      <span className="label block truncate">{label}</span>
      <span className={`num mt-1 block truncate text-[14px] ${accent ? "text-gold" : "text-soft"}`}>{value}</span>
    </div>
  );
}

/** Every round: whose pot it is, when it opens, and what happened. */
function Schedule({ c, m, who, t, mounted }: { c: Circle; m: TokenMeta; who: (w: Address) => string; t: number; mounted: boolean }) {
  const open = c.start && !done(c) ? roundAt(c, t) : -1;
  return (
    <div className="panel space-y-3 p-4 sm:p-5">
      <span className="label block">Schedule</span>
      <div className="divide-y divide-line border border-line">
        {c.members.map((x, r) => {
          const closed = r < c.closed;
          const paidIn = c.members.filter((y) => y.paid > r).length;
          const state = closed
            ? c.shared[r]
              ? `shared ${amountText(c.pots[r], m.decimals)}`
              : `paid ${amountText(c.pots[r], m.decimals)}`
            : !c.start
              ? "waiting to start"
              : r <= open
                ? `${paidIn}/${size(c)} paid in`
                : mounted
                  ? `opens ${dateText(opensAt(c, r))}`
                  : "";
          return (
            <div key={r} className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3.5 py-2.5 ${r === c.closed && c.start ? "bg-panel-2" : ""}`}>
              <span className="min-w-0">
                <span className="num text-[11.5px] text-dim">Round {r + 1} · </span>
                <Link href={`/wallet/${x.wallet}`} className={`num text-[12.5px] hover:text-sea ${x.out ? "text-muted line-through" : "text-soft"}`}>
                  {who(x.wallet)}
                </Link>
              </span>
              <span className={`num text-[12px] ${closed ? "text-gold" : "text-muted"}`}>
                {state}
                {closed ? ` ${m.symbol}` : ""}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Each member: joined, rounds paid, misses, deposit left. */
function Members({ c, m, who }: { c: Circle; m: TokenMeta; who: (w: Address) => string }) {
  return (
    <div className="panel space-y-3 p-4 sm:p-5">
      <span className="label block">Members</span>
      <div className="divide-y divide-line border border-line">
        {c.members.map((x) => (
          <div key={x.wallet} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3.5 py-2.5">
            <Link href={`/wallet/${x.wallet}`} className="num min-w-0 truncate text-[12.5px] text-soft hover:text-sea">
              {who(x.wallet)}
            </Link>
            <span className="num text-[11.5px] text-muted">
              {!x.joined
                ? c.start
                  ? ""
                  : "hasn't joined"
                : x.out
                  ? "out"
                  : `${x.paid}/${size(c)} paid${x.missed ? ` · ${x.missed} missed` : ""} · deposit ${amountText(x.depositLeft, m.decimals)}`}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Pays in HYPE, or approves the coin first when needed. */
function PayButton({ c, amount, label, onPay, send, m }: { c: Circle; amount: bigint; label: string; onPay: () => void; send: Send; m: TokenMeta }) {
  const { address } = useAccount();
  const approve = useSend();
  const isHype = c.token === HYPE;
  const allowQ = useReadContract({
    address: c.token,
    abi: erc20Abi,
    functionName: "allowance",
    args: [address ?? ZERO, SITE.addresses.circles as Address],
    chainId: ELYSIUM.id,
    query: { enabled: !!address && !isHype },
  });
  const hype = useBalance({ address, chainId: ELYSIUM.id, query: { enabled: !!address && isHype } }).data?.value;
  const coinQ = useReadContract({ address: c.token, abi: erc20Abi, functionName: "balanceOf", args: [address ?? ZERO], chainId: ELYSIUM.id, query: { enabled: !!address && !isHype } });
  const balance = isHype ? hype : (coinQ.data as bigint | undefined);
  const short = balance != null && balance < amount;
  const needsApproval = !isHype && ((allowQ.data as bigint | undefined) ?? 0n) < amount;
  return (
    <div className="space-y-1.5">
      {needsApproval ? (
        <button
          type="button"
          onClick={() =>
            void approve.run((w) => w({ address: c.token, abi: erc20Abi, functionName: "approve", args: [SITE.addresses.circles as Address, amount], chainId: ELYSIUM.id }), `${m.symbol} approved.`)
          }
          disabled={!!approve.busy || short}
          className="btn btn-gold h-11 w-full"
        >
          {approve.busy ?? `Approve ${amountText(amount, m.decimals)} ${m.symbol}`}
        </button>
      ) : (
        <button type="button" onClick={onPay} disabled={!!send.busy || short} className="btn btn-gold h-11 w-full">
          {send.busy ?? label}
        </button>
      )}
      {short && <p className="text-[12px] text-amber">Your wallet has {amountText(balance!, m.decimals)} {m.symbol}.</p>}
      <Note msg={approve.msg} />
    </div>
  );
}

/** A member's view: join or leave before the start, pay each round, top up the deposit. */
function YouBox({ c, i, m, t, mounted, act }: { c: Circle; i: number; m: TokenMeta; t: number; mounted: boolean; act: Send }) {
  const x = c.members[i];
  const top = useSend();
  const sym = m.symbol;
  const n = size(c);
  let body: React.ReactNode;
  if (done(c)) {
    body = <p className="text-[13px] text-soft">The circle is finished. {x.out ? "You were out." : "Your pot and what was left of your deposit were paid to you."}</p>;
  } else if (!c.start) {
    const late = c.cancelled || (t > 0 && t > c.joinBy);
    body = late ? (
      x.joined ? (
        <>
          <p className="text-[13px] text-soft">Not everyone joined in time, so it won&apos;t start. Take your deposit back.</p>
          <button type="button" onClick={() => void act.run((w) => w({ ...circles, functionName: "leave", args: [c.id] }), "Deposit sent back.")} disabled={!!act.busy} className="btn btn-gold h-11 w-full">
            {act.busy ?? "Take my deposit back"}
          </button>
        </>
      ) : (
        <p className="text-[13px] text-soft">Not everyone joined in time, so this circle won&apos;t start.</p>
      )
    ) : x.joined ? (
      <>
        <p className="text-[13px] text-soft">
          You&apos;ve joined. It starts when all {n} members have ({c.joined}/{n} so far){mounted ? `, and must fill ${until(c.joinBy, t)}` : ""}. Until then you can leave and take your
          deposit back.
        </p>
        <button type="button" onClick={() => void act.run((w) => w({ ...circles, functionName: "leave", args: [c.id] }), "You left. Deposit sent back.")} disabled={!!act.busy} className="btn h-10 w-full">
          {act.busy ?? "Leave"}
        </button>
      </>
    ) : (
      <>
        <p className="text-[13px] text-soft">
          You&apos;re listed for round {i + 1}: you take the pot then. Joining locks a deposit of{" "}
          <b className="text-text">
            {amountText(c.deposit, m.decimals)} {sym}
          </b>
          , and you pay {amountText(c.contribution, m.decimals)} {sym} every {daysText(c.roundLength)} for {n} rounds.
        </p>
        <PayButton
          c={c}
          m={m}
          amount={c.deposit}
          send={act}
          label={`Join · lock ${amountText(c.deposit, m.decimals)} ${sym}`}
          onPay={() =>
            void act.run(
              (w) => w({ ...circles, functionName: "join", args: [c.id], value: c.token === HYPE ? c.deposit : undefined }),
              c.joined + 1 === n ? "Joined. Everyone's in: round 1 is open." : "Joined.",
            )
          }
        />
      </>
    );
  } else if (x.out) {
    body = <p className="text-[13px] text-soft">You&apos;re out: your deposit ran out covering missed payments, so you don&apos;t pay or receive any more.</p>;
  } else {
    const open = roundAt(c, t);
    const next = x.paid;
    const canPay = next < n && next <= open;
    body = (
      <>
        {canPay ? (
          <>
            <p className="text-[13px] text-soft">
              Round {next + 1} is open{mounted ? `; it ends ${until(endsAt(c, next), t)}` : ""}. If you don&apos;t pay by then, it comes out of your deposit.
            </p>
            <PayButton
              c={c}
              m={m}
              amount={c.contribution}
              send={act}
              label={`Pay round ${next + 1} · ${amountText(c.contribution, m.decimals)} ${sym}`}
              onPay={() =>
                void act.run((w) => w({ ...circles, functionName: "contribute", args: [c.id], value: c.token === HYPE ? c.contribution : undefined }), `Round ${next + 1} paid.`)
              }
            />
          </>
        ) : (
          <p className="text-[13px] text-soft">
            {next >= n ? "You've paid every round." : `You're paid up. Round ${next + 1} opens${mounted ? ` ${until(opensAt(c, next), t)}` : " later"}.`}
          </p>
        )}
        <p className="num text-[12px] text-muted">
          Your pot: round {i + 1}
          {i < c.closed ? " (paid to you)" : ""} · deposit left {amountText(x.depositLeft, m.decimals)} {sym}
          {x.missed ? ` · ${x.missed} missed` : ""}
        </p>
        {x.depositLeft < c.deposit && (
          <div className="space-y-2 border-t border-line pt-3">
            <span className="block text-[13px] text-soft">Top your deposit back up, so the next miss doesn&apos;t put you out.</span>
            <PayButton
              c={c}
              m={m}
              amount={c.deposit - x.depositLeft}
              send={top}
              label={`Top up ${amountText(c.deposit - x.depositLeft, m.decimals)} ${sym}`}
              onPay={() =>
                void top.run(
                  (w) => w({ ...circles, functionName: "topUp", args: [c.id, c.deposit - x.depositLeft], value: c.token === HYPE ? c.deposit - x.depositLeft : undefined }),
                  "Deposit topped up.",
                )
              }
            />
          </div>
        )}
        {/* Outside the box above, which goes away once the deposit is full again. */}
        <Note msg={top.msg} />
      </>
    );
  }
  return (
    <div className="panel space-y-3 border-gold/40 p-4 sm:p-5">
      <span className="label block !text-gold">You · round {i + 1}</span>
      {body}
      <Note msg={act.msg} />
    </div>
  );
}

/** Anyone can close the oldest open round once it's due, paying its pot. */
function CloseBox({ c, m, who, t, closer }: { c: Circle; m: TokenMeta; who: (w: Address) => string; t: number; closer: Send }) {
  const { ensure } = useReadyWallet();
  const [err, setErr] = useState<string | null>(null);
  if (!c.start || (done(c) && !closer.msg)) return null;
  const r = c.closed;
  const ready = t > 0 && closable(c, t);
  const unpaid = done(c) ? 0 : c.members.filter((x) => !x.out && x.paid <= r).length;
  return (
    <div className="panel space-y-2 p-4 sm:p-5">
      <span className="label block">Pay out the pot</span>
      {!done(c) && (
        <>
          <p className="text-[13px] text-soft">
            Round {r + 1} pays {c.members[r].out ? "everyone still in (its member is out)" : who(c.members[r].wallet)}.{" "}
            {ready
              ? unpaid
                ? `${unpaid} member${unpaid === 1 ? "" : "s"} didn't pay; it comes out of their deposit.`
                : "Everyone has paid it."
              : `It can be paid out once everyone has paid or the round ends${t ? ` (${until(endsAt(c, r), t)})` : ""}.`}
          </p>
          <button
            type="button"
            onClick={() =>
              void ensure()
                .then(() => closer.run((w) => w({ ...circles, functionName: "close", args: [c.id] }), `Round ${r + 1} paid out${r + 1 === size(c) ? ". The circle is finished and deposits are back." : "."}`))
                .catch((e) => setErr(explain(e)))
            }
            disabled={!ready || !!closer.busy}
            className="btn btn-gold h-10 w-full"
          >
            {closer.busy ?? `Pay out round ${r + 1}`}
          </button>
          <p className="text-[12px] text-muted">Anyone can press it; it only pays as the circle says. Amount: about {amountText(afterFee(fullPot(c), c), m.decimals)} {m.symbol}.</p>
        </>
      )}
      {err && <p className="text-[12px] text-amber">{err}</p>}
      <Note msg={closer.msg} />
    </div>
  );
}

/** Anything a payout couldn't deliver to this wallet. */
function OwedBox({ me, token, m }: { me: Address; token: Address; m: TokenMeta }) {
  const owed = useOwed(me, [token])[0];
  const { busy, msg, run } = useSend();
  if (!owed.amount && !msg) return null;
  return (
    <div className="panel space-y-2 border-gold/40 p-4 sm:p-5">
      <span className="label block !text-gold">Waiting for you</span>
      {owed.amount > 0n && (
        <>
          <p className="num text-[14px] text-text">
            {amountText(owed.amount, m.decimals)} {m.symbol}
          </p>
          <p className="text-[12px] text-muted">A payout couldn&apos;t be delivered to your wallet when it was made.</p>
          <button type="button" onClick={() => void run((w) => w({ ...circles, functionName: "withdraw", args: [me, [token]] }), "Sent to your wallet.")} disabled={!!busy} className="btn btn-gold h-10 w-full">
            {busy ?? "Withdraw"}
          </button>
        </>
      )}
      <Note msg={msg} />
    </div>
  );
}
