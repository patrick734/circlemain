"use client";

import { SITE } from "@/config/site";
import { explorerAddress } from "@/lib/chain";
import { Section } from "./ui";

/** What the contracts guarantee, and every address worth checking. */
export function Contracts({ index }: { index: string }) {
  const a = SITE.addresses;
  const rows: [string, string][] = [
    ["Circles", a.circles],
    ["Fee vault", a.feeVault],
    ["$" + SITE.brand.ticker + " token", a.token],
  ];
  const rules = [
    "Each round's pot can only go to that round's member, or be shared by the members still in if that member is out. Anyone can pay it out once it's due; nobody can send it anywhere else.",
    "Deposits are used only to cover their own member's missed payments, and what's left goes back to them after the last round.",
    "Before a circle starts, members can leave with their deposit; if it doesn't fill by its deadline it never starts and every deposit can be taken back.",
    "The fee is set when a circle is made (0.5% now, never above 2%) and is taken only from HYPE pots. Coin circles have no fee.",
    "The team can change only the fee for circles made later. Nobody can change a circle once it's made or move anyone's money, including the Circles team.",
  ];
  return (
    <Section id="contracts" index={index} title="Contracts & guarantees">
      <div className="grid gap-5 lg:grid-cols-2">
        <ul className="space-y-2 text-[13.5px] leading-relaxed text-soft">
          {rules.map((r) => (
            <li key={r} className="flex gap-2.5">
              <span className="num text-gold">›</span>
              {r}
            </li>
          ))}
        </ul>
        <div className="divide-y divide-line self-start border border-line">
          {rows.map(([label, addr]) => (
            <div key={label} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3.5 py-2.5">
              <span className="text-[13px] text-soft">{label}</span>
              {addr ? (
                <a href={explorerAddress(addr)} target="_blank" rel="noreferrer" className="num break-all text-[11.5px] text-sea hover:underline">
                  {addr} ↗
                </a>
              ) : (
                <span className="num text-[11.5px] text-dim">at launch</span>
              )}
            </div>
          ))}
        </div>
      </div>
    </Section>
  );
}
