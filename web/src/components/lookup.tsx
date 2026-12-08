"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useWalletInput } from "@/lib/circles";
import { Section } from "./ui";

/** Open a circle by its number, or a wallet's circles by its address or .ely name. */
export function Lookup({ index }: { index: string }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const t = q.replace(/^#/, "");
  const isId = /^\d+$/.test(t);
  const w = useWalletInput(isId ? "" : t);
  const go = () => {
    if (isId) return router.push(`/circle/${t}`);
    if (w.address) router.push(`/wallet/${w.address}`);
  };
  const ok = isId || !!w.address;
  return (
    <Section id="find" index={index} title="Find a circle">
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value.trim())}
          onKeyDown={(e) => e.key === "Enter" && ok && go()}
          placeholder="Circle number, 0x… wallet or name.ely"
          aria-label="find"
          spellCheck={false}
          className="num h-12 min-w-0 flex-1 border border-line bg-panel-2 px-3 text-[13.5px] outline-none focus:border-gold/60"
        />
        <button onClick={go} disabled={!ok} className="btn btn-gold h-12 sm:w-48">
          {w.looking ? "Looking up…" : "Open"}
        </button>
      </div>
      <p className="mt-1.5 text-[12.5px] text-muted">A wallet&apos;s page lists the circles it&apos;s in and the ones it made. Everything here is public on-chain.</p>
    </Section>
  );
}
