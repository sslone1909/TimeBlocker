import { Link } from 'react-router-dom'
import { Logo } from '../components/Logo'

export default function AuthLayout({ subtitle, children }: { subtitle: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-gradient-to-br from-purple-50 to-slate-100 flex items-center justify-center px-4 py-10">
      <div className="flex flex-col items-center">
        <div className="text-center mb-8">
          <Link to="/" className="inline-block" aria-label="Listen to Signal home">
            <Logo size="lg" />
          </Link>
          <p className="text-slate-500 mt-2 text-sm">{subtitle}</p>
        </div>
        {children}
      </div>
    </div>
  )
}
