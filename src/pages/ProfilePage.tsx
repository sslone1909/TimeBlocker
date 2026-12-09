import { Link } from 'react-router-dom'
import { UserProfile } from '@clerk/react'
import { Logo } from '../components/Logo'
import PlanCard from '../billing/PlanCard'

// My Profile: Plan & billing (Stripe), then Clerk's account screen (name, photo,
// email addresses, password, signed-in devices, delete account).
export default function ProfilePage() {
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-slate-200 shadow-sm">
        <div className="max-w-5xl mx-auto px-4 py-2.5 flex items-center justify-between">
          <Link to="/app" aria-label="Back to the app"><Logo /></Link>
          <Link
            to="/app"
            className="text-sm font-medium text-purple-600 hover:text-purple-800 px-3 py-1.5 rounded-lg hover:bg-purple-50 transition-colors"
          >
            ← Back to app
          </Link>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-8">
        <h1 className="text-2xl font-bold text-slate-800 mb-6">My Profile</h1>
        <div className="flex flex-col items-center">
          <PlanCard />
          <UserProfile routing="path" path="/profile" />
        </div>
      </main>
    </div>
  )
}
