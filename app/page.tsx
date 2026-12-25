import { WalletStatus } from '@/components/wallet-status'

export default function Home() {
  return (
    <main className="page-shell">
      <section className="hero">
        <p className="eyebrow">Boiler Blockchain</p>
        <h1>BoilerMarket</h1>
        <p className="intro">A social forecasting platform where predictions build reputation.</p>
        <WalletStatus />
        <p className="scope-note">
          Sign in with a message on Sepolia. Each wallet starts with $1,000 in play money.
        </p>
      </section>
    </main>
  )
}
