import Link from "next/link"
import { Brand } from "@/components/Brand"
import { ArrowLeft, ShieldCheck } from "lucide-react"

export const metadata = { title: "Privacy and data handling | HabitCoach" }

export default function PrivacyPage() {
  return <main className="privacy-page">
    <Brand/>
    <Link href="/settings" className="text-link"><ArrowLeft size={15}/>Back to settings</Link>
    <header>
      <ShieldCheck size={30} aria-hidden="true"/>
      <h1>Privacy and your records</h1>
      <p className="subtle">How HabitCoach handles your data.</p>
    </header>
    <article className="panel privacy-body">
      <section><h2>Your ledger</h2><p>Demo entries stay in this tab. Device-only records are stored in your browser profile and are not uploaded when you sign in. Account mode uses Supabase to store your profile, expenses, goals and budget. Account access is restricted to your signed-in identity.</p></section>
      <section><h2>Payment alerts</h2><p>Payment text is parsed on the device and is not sent to an AI provider. The Android notification listener is optional and the iPhone companion uses text you share or forward through Shortcuts. Neither reads your bank account. Only the expense fields you approve are recorded. Browser and OS history may temporarily contain the minimal native draft link.</p></section>
      <section><h2>AI explanations</h2><p>Ledger searches and calculations work without a model. Optional explanations send your question and selected facts to the provider shown in the preview only after you choose to explain. OpenAI and Groq receive requests through the HabitCoach API. Other configured endpoints receive browser requests directly. Provider retention and billing are controlled by that provider. Do not paste credentials or account identifiers into prompts.</p><p>API keys remain in tab memory and are forgotten on reload or when switching ledgers.</p></section>
      <section><h2>Export, correction and removal</h2><p>Settings can export expenses as a spreadsheet or a complete JSON backup. A backup is not encrypted; keep it somewhere private. Edit or delete individual expenses and goals in the app. Device records can be cleared in Settings. Signing out does not delete your account.</p><p>For account deletion or account-level data requests, contact the operator who provided your HabitCoach account. Account deletion, its retention policy and a dedicated support channel must be configured by the operator before wider distribution.</p></section>
      <section><h2>Limits</h2><p>HabitCoach tracks spending and savings estimates. It does not initiate payments, hold funds or give regulated financial advice. Always check a payment against your actual statement and make your own financial decisions.</p></section>
    </article>
    <Link className="btn secondary" href="/">Return to overview</Link>
  </main>
}
