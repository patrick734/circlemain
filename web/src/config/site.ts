/**
 * Every setting for the Circles site lives here. Until the Circles contract's address is set, the site shows its
 * pre-launch state.
 */

export const SITE = {
  brand: {
    name: "Circles",
    ticker: "CIRCLE",
    tagline: "Rotating savings on Elysium. A group pays in every round and each member takes the whole pot in turn, with deposits that cover missed payments.",
  },

  /** On-chain addresses on Elysium mainnet (chain 99901). Empty = not deployed yet. */
  addresses: {
    circles: "0x7A639b5bC6eb77061ada6A7732F6B8fE15785655" as `0x${string}` | "",
    feeVault: "0x3AA9d3c93f586F31FBef9957D92529769482028E" as `0x${string}` | "",
    /** The $CIRCLE token, once launched on Montra. */
    token: "0x60bd42a4a438ce222ee6609871bac8d898fbee82" as `0x${string}` | "",
  },
  /** Block Circles was deployed at. */
  deployBlock: 20055324,

  /** ElyNames on Elysium, for typing wallets as name.ely and showing names next to wallets. */
  elyNames: {
    resolver: "0xa4E247B5ACE7c8dCD0215018B296e6FBE2AD0B25" as `0x${string}`,
    reverse: "0xCa82F7456C08E7412F5F861D1eBA488428D9f283" as `0x${string}`,
  },

  /** How ipfs:// links (coin metadata and images) are fetched. */
  ipfsGateway: "https://ipfs.io/ipfs/",
  circle: {
    /** Must match the contract's limits. */
    minMembers: 2,
    maxMembers: 20,
    maxName: 48,
    /** Member rows a new circle starts with. */
    startRows: 3,
    /** Round lengths offered on the form, in days (the contract allows 1 to 60). */
    roundDays: [7, 14, 30],
    defaultRoundDays: 7,
    /** Deposit choices, in contributions (capped at the number of members). */
    depositRounds: [1, 2, 3],
    /** How long members have to join, in days (the contract allows up to 30). */
    joinDays: [1, 3, 7],
    defaultJoinDays: 3,
  },
  /** How many of the newest circles the home page lists. */
  circlesShown: 12,

  links: {
    /** The site's own address: share cards and links on X use it. NEXT_PUBLIC_SITE_URL overrides it. */
    site: process.env.NEXT_PUBLIC_SITE_URL || "https://circles.example",
    montraTrade: "https://montramarkets.xyz",
    x: "",
    telegram: "",
  },
} as const;

/** Elysium mainnet (Kinetiq's Hyperliquid L2). */
export const ELYSIUM = {
  id: 99901,
  name: "Elysium",
  rpc: process.env.NEXT_PUBLIC_ELYSIUM_RPC_URL || "https://rpc.elysium.kinetiq.xyz",
  explorer: "https://elysium.kinetiq.xyz/explorer",
  multicall3: "0xcA11bde05977b3631167028862bE2a173976CA11" as `0x${string}`,
} as const;

/** Live once the Circles contract's address is set. */
export const IS_LIVE = Boolean(SITE.addresses.circles);
