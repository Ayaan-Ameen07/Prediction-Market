# Shared play market

The desktop launcher uses SQLite and profile cookies. To trade across devices, run one Next.js host with the team's Supabase database. Local demo balances, sample markets and cookies stay separate.

## Configuration

1. Use Node 22.21+, Cargo, Python 3.10+ and pnpm. The score adapter uses only the Python standard library. Set BM_PYTHON if the interpreter is outside PATH.
2. Fill the ignored .env.local from .env.example. Set NEXT_PUBLIC_APP_URL (exact origin), SUPABASE_URL, SUPABASE_SECRET_KEY and SEPOLIA_RPC_URL. Leave NEXT_PUBLIC_REOWN_PROJECT_ID empty to use a browser wallet such as MetaMask. For AppKit, supply the public Reown project ID and configure the same origin there.
3. Inspect existing migrations first. Apply missing files from reputation/migrations in order. 001 creates users, markets, trades and reputation_snapshots. 002 creates wallet challenges and sessions. 003 adds the command journal, execution IDs and the commit function. 004 grants server access and indexes foreign keys. Do not rerun the initial migrations on an existing project.
4. Run `pnpm install --frozen-lockfile`, then `cargo build --manifest-path engine/Cargo.toml --bin market` and `pnpm dev` from the repository root. For a shared environment use `pnpm build` and `pnpm start` behind HTTPS with the corresponding public origin set before building. Use a persistent host with the repository, Python scorer, compiled Rust binary and Node processes available. Use a private development environment until rate limits and moderation are in place.

On Windows, Start Shared BoilerMarket.cmd builds the engine, installs missing packages with Corepack and starts Next on localhost:3000. Each computer using this development setup must have a trusted server environment. Never give a server key to traders. For other devices, host the app behind HTTPS and share its URL.

## Trader profiles

Apply 005_trader_profiles.sql after 004. Profiles are optional and scoped to the signed-in wallet's user ID. Use Set profile in the header or Edit profile under Portfolio or Reputation. Choose one of eight built-in avatars, a unique case-insensitive username and an optional 120-character bio. A name change frees the old handle. The shared leaderboard exposes these display fields alongside ranked statistics. The local demo keeps numbered identities.

Profile updates use POST /api/profile and do not affect the exchange journal, balances or scores. The shared exchange still works if profile storage is unavailable.

## Trading flow

Sign in on Sepolia and choose Open markets. The first wallet can create a BTC, ETH or SOL price market and post a YES bid for 10 shares at 60 cents. A different wallet can buy 10 NO at 40 cents. If the market settles YES, the expected balances are $1,004 and $996. Check both portfolios for scores and both trade roles in Supabase. Coinbase Exchange's one-minute USD candle ending at cutoff must close strictly above the strike for YES. Missing data delays payout. The command journal contains the cutoff and settlement evidence. The shared market starts empty. The Next.js Node host starts the scheduler through instrumentation.ts. Keep the host running even with no browsers open. Every five seconds it checks for due payouts, then missing contracts. After each successful command it checks again in one second. It retries storage errors with backoff up to 30 seconds. The reserved system:boilermarket:scheduler user is a non-wallet journal identity. It never submits trades. Reads do not change the journal. If multiple hosts compete, the database sequence check rejects stale commits. After downtime the scheduler catches up on unpaid contracts and skips expired creation periods.

A session maps users.id to engine ID users.id + 2. The server derives identity from the wallet cookie. The client trader field guards against wallet changes. Each Next.js worker reads missing commands before serving requests. The Rust process stays alive across orders. A failed write discards tentative state and triggers replay on the next request. Postgres serializes commits and rejects stale versions and duplicate IDs. The browser refreshes every three seconds.

Scores use the team's provisional Python formula on sales and resolved lots. Only shared journal events feed shared scoring. The earlier standalone run_reputation.py reads the entire trades table including simulations, so it is unnecessary for this flow. The score calculation still scans full fill history. Public hosting and load testing remain separate work.

## Verification

After building the engine, run `node --test app/shared.test.mjs app/scores.test.mjs`. These checks use the real Rust engine and Python scorer with an in-memory command store, simulated clock and Coinbase responses. They do not need wallet keys or network access.

For a live check, start the shared host and connect two browser profiles using separate Sepolia wallets. Check that the nine recurring books appear without user activity. Follow the trading flow above on a private test project. Close both browsers before expiry, keeping the host running. Sign back in and verify payouts, scores and an empty open order list. Sign out and verify that /trade redirects to the sign-in page.

## Private beta operations

The development launcher and pnpm dev bind to localhost. Each new wallet starts at $1,000 in play cash once. No automatic refills or real-money transfers. Market creation and settlement require the host to stay running.

Apply 006_preferences.sql after 005 for notification read state, score history and synced watchlists. A trader can watch up to 200 markets. Previous browser-only watchlists stay in local storage. The shared app uses the database list. The inbox shows up to 100 private fill, settlement and score updates. Use Mark all as read to sync the read time. The public feed shows matched trades without names.

Run Monitor Shared BoilerMarket.cmd on the trusted host to start a separate read-only console. It replays the journal every minute, lists active markets, flags unresolved contracts after 90 seconds and checks the scoring process when trades exist. It writes a verified replay checkpoint on launch and once per new UTC date while running, rotating seven weekday files in ignored out/private-journal. Keep these private. They contain internal identifiers and trade details. This is journal recovery data only. Full database backups, including wallet mappings and profiles, need a separate backup process. The monitor does not restore or modify Supabase.

Set BM_PAUSE_CREATION=1 or BM_PAUSE_ORDERS=1 in .env.local and restart the shared host to suspend new custom markets or new orders. Existing orders remain in the book. Cancellation and settlement continue. Set back to 0 to resume. These host controls do not expose a web administrator account.

Each Node process limits requests in one-minute windows. Each signed-in user can read the exchange 120 times, submit 60 trading commands including three market creations, update preferences 60 times and edit a profile 10 times. Sign-in nonce and verification each allow 100 attempts per minute per process. Restarting clears the counters. Use a shared limiter and independent operational monitoring before exposing multiple hosts.

## Standings and tests

Shared rankings require 15 distinct resolved markets and two distinct counterparties in the selected group. Two accounts alone can still earn private scores. This does not establish independent ownership of wallets. Competitions group markets by actual settlement in UTC. Weeks begin Monday, months follow the calendar and terms are January through May, June through July, August through December. Scores use the last settlement in the period as a common reference time. Ties favor more resolved markets and then the lower trader number. Champions are recomputed from the journal under the current formula. The founding badge goes to the first 100 traders with eligible fills. A win for streaks means positive total profit for a resolved contract including both sides and early exits.

With the Rust binary built, run `node --test app/*.test.mjs` and `pnpm exec tsc --noEmit` from the root. Run `python -m unittest discover -s tests` from reputation and `cargo test --all-targets` from engine. Tests use isolated ledgers and simulated prices. The UI smoke test uses a minimal DOM stand-in. Confirm real browser layout and live settlement independently.
