import { CircleForm } from "@/components/circle-form";
import { Mine, Newest } from "@/components/circle-list";
import { Contracts } from "@/components/contracts";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { Lookup } from "@/components/lookup";
import { Section } from "@/components/ui";

const STEPS = [
  ["Make a circle", "List the members in payout order (2 to 20 wallets), what each pays every round, the round length and the deposit."],
  ["Everyone joins", "Each member locks the deposit. The circle starts the moment the last one joins; if it doesn't fill in time, everyone takes their deposit back."],
  ["Pay in, take turns", "Every round each member pays in and one member takes the whole pot. Missed payments come out of deposits, and deposits come back at the end."],
] as const;

export default function Home() {
  return (
    <div id="top">
      <Header />
      <main className="mx-auto max-w-[1240px] space-y-4 px-4 pb-16 sm:px-6">
        <div className="py-8 sm:py-12">
          <span className="label !text-sea">Rotating savings on Elysium mainnet</span>
          <h1 className="mt-3 max-w-[900px] text-[32px] font-semibold leading-[1.08] tracking-tight sm:text-[48px]">
            Save together. <span className="text-gold">Everyone takes the pot in turn.</span>
          </h1>
          <p className="mt-4 max-w-[720px] text-[15px] leading-relaxed text-soft">
            The savings circle people have run with friends and family for generations, kept by a contract instead of a treasurer. Nobody holds the money, every
            payment is on-chain, and deposits cover anyone who misses a round.
          </p>
        </div>
        <Section id="make" index="01" title="Make a circle">
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
            <CircleForm />
            <ol className="space-y-4 self-start border border-line bg-panel-2 p-4">
              {STEPS.map(([t, d], i) => (
                <li key={t} className="flex gap-3">
                  <span className="num text-[12px] text-sea">{String(i + 1).padStart(2, "0")}</span>
                  <span>
                    <span className="block text-[14px] font-semibold text-text">{t}</span>
                    <span className="mt-1 block text-[13px] leading-relaxed text-soft">{d}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </Section>
        <Mine index="02" />
        <Newest index="03" />
        <Lookup index="04" />
        <Contracts index="05" />
      </main>
      <Footer />
    </div>
  );
}
