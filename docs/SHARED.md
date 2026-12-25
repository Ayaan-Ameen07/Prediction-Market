# Shared play market

The desktop launcher uses SQLite and profile cookies. To trade across devices, run one Next.js host with the team's Supabase database. Local demo balances, sample markets and cookies stay separate.

## Configuration

1. Use Node 22.21+, Cargo, Python 3.10+ and pnpm. The score adapter uses only the Python standard library. Set BM_PYTHON if the interpreter is outside PATH.
2. Fill the ignored .env.local from .env.example. Set NEXT_PUBLIC_APP_URL (exact origin), SUPABASE_URL, SUPABASE_SECRET_KEY and SEPOLIA_RPC_URL. Leave NEXT_PUBLIC_REOWN_PROJECT_ID empty to use a browser wallet such as MetaMask. For AppKit, supply the public Reown project ID and configure the same origin there.
3. Inspect existing migrations first. Apply missing files from reputation/migrations in order. 001 creates users, markets, trades and reputation_snapshots. 002 creates wallet challenges and sessions. 003 adds the command journal, execution IDs and the commit function. 004 grants server access and indexes foreign keys. Do not rerun the initial migrations on an existing project.
4. Run `pnpm install --frozen-lockfile`, then `cargo build --manifest-path engine/Cargo.toml --bin market` and `pnpm dev` from the repository root. For a shared environment use `pnpm build` and `pnpm start` behind HTTPS with the corresponding public origin set before building. Use a persistent host with the repository, Python scorer, compiled Rust binary and Node processes available. Use a private development environment until rate limits and moderation are in place.

On Windows, Start Shared BoilerMarket.cmd builds the engine, installs missing packages with Corepack and starts Next on localhost:3000. Each computer using this development setup must have a trusted server environment. Never give a server key to traders. For other devices, host the app behind HTTPS and share its URL.

## Trading flow

Sign in on Sepolia and choose Open markets. The first wallet can create a BTC, ETH or SOL price market and post a YES bid for 10 shares at 60 cents. A different wallet can buy 10 NO at 40 cents. If the market settles YES, the expected balances are $1,004 and $996. Check both portfolios for scores and both trade roles in Supabase. Authenticated refreshes trigger server settlement, one due market per refresh. Coinbase Exchange's one-minute USD candle ending at cutoff must close strictly above the strike for YES. Missing data delays payout. The command journal contains the cutoff and settlement evidence. The shared market starts empty. While a signed-in browser refreshes the market, the service prioritizes due settlements and then creates one missing recurring market per refresh, using the same hourly, daily and weekly schedule as the local app. The authenticated wallet identifies the triggering session. The server chooses the market terms and settlement price. When no browser is polling, work resumes on the next authenticated refresh. Missed periods are skipped.

A session maps users.id to engine ID users.id + 2. The server derives identity from the wallet cookie. The client trader field guards against wallet changes. Each Next.js worker reads missing commands before serving requests. The Rust process stays alive across orders. A failed write discards tentative state and triggers replay on the next request. Postgres serializes commits and rejects stale versions and duplicate IDs. The browser refreshes every three seconds.

Scores use the team's provisional Python formula on sales and resolved lots. Only shared journal events feed shared scoring. The earlier standalone run_reputation.py reads the entire trades table including simulations, so it is unnecessary for this flow. The score calculation still scans full fill history. Public hosting, a continuously running settlement worker and load testing remain separate work.
