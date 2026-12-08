import type { Metadata } from "next";
import { Bullets, DocLayout, type DocSection } from "@/components/doc-layout";
import { ELYSIUM, SITE } from "@/config/site";
import { explorerAddress } from "@/lib/chain";

export const metadata: Metadata = { title: `Docs · ${SITE.brand.name}` };

function A({ address }: { address?: string }) {
  if (!address) return <span className="num text-[12px] text-dim">at launch</span>;
  return (
    <a href={explorerAddress(address)} target="_blank" rel="noreferrer" className="num break-all text-[12px] text-sea hover:underline">
      {address} ↗
    </a>
  );
}

export default function Docs() {
  const t = SITE.brand.ticker;
  const sections: DocSection[] = [
    {
      id: "what",
      title: "What Circles does",
      body: (
        <p>
          A circle is a rotating savings group on Elysium (chain {ELYSIUM.id}), the kind people run with friends, family or coworkers (also called a ROSCA, tontine, chama,
          susu or committee). Every round each member pays the same amount in, and one member takes the whole pot. After as many rounds as there are members, everyone has
          paid in the same and had one pot. The contract holds the money and keeps the rules, so nobody has to be the treasurer.
        </p>
      ),
    },
    {
      id: "make",
      title: "Making a circle",
      body: (
        <Bullets
          items={[
            <>List 2 to 20 wallets in payout order. The first takes the first pot, the last takes the last. Early pots work like an interest-free loan from the group; late ones like savings. Agree the order together, or shuffle it.</>,
            <>Set what each member pays per round (HYPE or any coin that doesn&apos;t take a cut on transfer), the round length (1 week, 2 weeks or 30 days on this site), and the deposit (one round or more).</>,
            <>Members have a few days to join. The circle starts the moment the last member joins. If it doesn&apos;t fill in time, it never starts and everyone takes their deposit back.</>,
          ]}
        />
      ),
    },
    {
      id: "rounds",
      title: "Rounds, misses and deposits",
      body: (
        <Bullets
          items={[
            <>Each round opens on schedule. Members pay any time while it&apos;s open; as soon as everyone has paid, or when the round ends, anyone can press Pay out.</>,
            <>A member who hasn&apos;t paid by the end has the payment taken from their deposit. They can top the deposit back up.</>,
            <>If a member&apos;s deposit can&apos;t cover a missed payment, they&apos;re out: what&apos;s left of their deposit goes into that pot, and they don&apos;t pay or receive any more. If their own pot hadn&apos;t come yet, it&apos;s shared equally between the members still in.</>,
            <>After the last round, what&apos;s left of each deposit goes back to its member.</>,
            <>
              <b>The risk:</b> a member who has already had their pot and then stops paying can leave the others short by more than their deposit. A bigger deposit protects
              the group better. Only start circles with people you trust.
            </>,
          ]}
        />
      ),
    },
    {
      id: "token",
      title: `Fees and $${t}`,
      body: (
        <p>
          The fee is taken only from HYPE pots as they&apos;re paid out: 0.5% at launch, never above 2%, and fixed for each circle when it&apos;s made. Coin circles have no fee.
          Making, joining, paying in and getting deposits back are free. The fee goes to the fee vault, which sends it only to the treasury. The owner of the contracts can
          change the fee for circles made later, and nothing else. ${t} is Circles&apos;s token on Montra.
        </p>
      ),
    },
    {
      id: "contracts",
      title: "Contracts & addresses",
      body: (
        <div className="space-y-2">
          {[
            ["Circles", SITE.addresses.circles],
            ["Fee vault", SITE.addresses.feeVault],
            [`$${t} token`, SITE.addresses.token],
          ].map(([k, v]) => (
            <div key={k} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-line pb-2">
              <span className="text-text">{k}</span>
              <A address={v || undefined} />
            </div>
          ))}
        </div>
      ),
    },
    {
      id: "devs",
      title: "For developers",
      body: (
        <p>
          <span className="num">create(name, token, contribution, deposit, roundLength, joinBy, members)</span> returns the circle&apos;s id (<span className="num">token</span>{" "}
          <span className="num">address(0)</span> is HYPE). <span className="num">join(id)</span>, <span className="num">leave(id)</span>, <span className="num">contribute(id)</span>{" "}
          (pays the sender&apos;s next round), <span className="num">topUp(id, amount)</span>, <span className="num">close(id)</span> (anyone),{" "}
          <span className="num">withdraw(wallet, tokens)</span>. Reads: <span className="num">getCircle(s)</span> (members, pots per round, the open round),{" "}
          <span className="num">circlesOf</span>, <span className="num">createdBy</span>, <span className="num">owed</span>, <span className="num">circleCount</span>. Events:{" "}
          <span className="num">CircleCreated</span>, <span className="num">Joined</span>, <span className="num">Started</span>, <span className="num">Contributed</span>,{" "}
          <span className="num">Missed</span>, <span className="num">RoundClosed</span>.
        </p>
      ),
    },
  ];
  return (
    <DocLayout
      label="Docs"
      title={`How ${SITE.brand.name} works`}
      summary={<p>Rotating savings: a group pays in every round and each member takes the whole pot in turn, with deposits that cover missed payments.</p>}
      sections={sections}
    />
  );
}
