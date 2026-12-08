# Circles ($CIRCLE)

Saving circles on **Elysium mainnet** (chain 99901). A few people each put in the same amount every round, and each
round one of them takes the whole pot, in an order fixed when the circle is made. Everyone locks a deposit when they
join, so a missed payment is covered from the missed member's own deposit instead of shrinking someone else's pot.
The contract holds the money and pays out by the rules. No one runs the circle.

| Folder | What's in it |
|---|---|
| `contracts/` | Foundry: `Circles`, `CirclesFeeVault`, tests (incl. a fuzz test and a fork test), deploy and verify scripts |
| `web/` | Next.js site: make a circle (members in payout order, coin, amount, round length, deposit, time to join), each circle's page (schedule, members, join, pay, top up, pay out, take back deposit), your circles, any wallet's circles, docs |
| `brand/` | Token image, X profile picture and banner |

## The contract

- **Making a circle.** `create(name, token, contribution, deposit, roundLength, joinBy, members)`. Between 2 and 20
  members, listed in payout order (member 1 takes round 1's pot, and so on), with no wallet twice. `token` 0 is HYPE.
  Rounds last 1 to 60 days. The deposit is between one and `members` contributions. Everyone has until `joinBy` (at most
  30 days away) to join.
- **Joining.** `join(id)`: a listed member locks the deposit (send HYPE with the call, or approve the coin first). The
  last member to join starts round 1. Before that, `leave(id)` returns the deposit. If not everyone joins in time, the
  circle never starts and everyone who joined takes their deposit back with `leave`.
- **Paying.** `contribute(id)` pays your next unpaid round. You can't pay ahead of the current round.
- **Paying out.** `close(id)`: anyone can call it once a round has ended, or sooner once every active member has paid.
  A missed payment is taken from that member's deposit (they can `topUp` it back). A member whose deposit can't cover a
  miss is out, and what's left of their deposit goes into that round's pot. The pot goes to that round's member. If
  that member is out, it's shared equally among the active members. After the last round every remaining deposit is
  returned.
- **Payments that bounce.** HYPE is sent with limited gas. If a wallet refuses it or burns the gas, the amount is kept
  for it and it can `withdraw` later. One wallet can't block a payout.
- **Coins.** Any ERC-20 works. A coin that takes a cut on transfer is refused, because the amounts have to add up exactly.
- **Fees.** `feeBps` (0.5% at launch, capped at 2%) is fixed per circle when it's made and taken only from HYPE pots,
  out of what the round's member receives. It goes to the fee vault. Coin circles carry no fee. Deposits are returned
  in full.
- **Reading.** `getCircle(s)` (members, pots, round, state), `circlesOf`, `createdBy`, `owedMany`, `circleCount`.
- **Owner:** can change only the fee for circles made later. It can't change a circle or move anyone's money.

A circle works only as well as its members keep paying. The deposit makes a miss cost the person who missed. It can't
make up for more misses than that person's deposit covers, so pick people you trust and a deposit that matches.

## Tests

```bash
cd contracts && npm install && forge test        # 12 tests incl. a fuzz test: any members, amounts, misses and fee add up
ELYSIUM_RPC_URL=https://rpc.elysium.kinetiq.xyz forge test --match-contract CirclesFork -vv
cd ../web && npm install && npm run typecheck && npm run build
```

On the fork, a 3-member, 10 HYPE circle paid each member 29.85 HYPE when it was their turn, and the vault got 0.45 HYPE.
A $ROOM circle paid out with no fee. The contract held nothing afterwards.

The site was also tested end to end on a fork with browser wallets:
- the form refused a wallet listed twice, and showed a 29.85 HYPE pot after the 0.5% fee for 3 × 10 HYPE;
- all three members joined; the last join started round 1, and its message stayed on screen;
- round 1: everyone paid, another member paid it out early, and member 1 got 29.85 HYPE;
- round 2: one member didn't pay. After the round ended, the round's member paid it out and got the full 29.85 HYPE,
  covered from the missing member's deposit; that member then topped the deposit back up;
- after round 3 the circle was finished, deposits were back, the contract held nothing, and each member was down only
  the fee and gas;
- a $ROOM circle: one member approved and joined, it didn't fill in time, and they took the deposit back;
- the home page lists and Find ("#1") worked; no page errors; no horizontal overflow on a phone.

## Launch runbook

1. **Deploy** from a fresh wallet: `forge script script/Deploy.s.sol --rpc-url https://rpc.elysium.kinetiq.xyz --broadcast --account <keystore>`.
   Optional env: `OWNER`, `TREASURY`, `FEE_BPS`.
2. **Verify**: `OWNER=0x… ./script/verify.sh <vault> <circles>`.
3. **Fill in `web/src/config/site.ts`** (`circles`, `feeVault`, `deployBlock`) and put the site on Vercel (root `web`).
4. **Before launching $CIRCLE**: `python3 tools/launch-check.py bots` from the Flip repo; afterwards its `report` command.
5. **After $CIRCLE launches**: set `addresses.token`.
