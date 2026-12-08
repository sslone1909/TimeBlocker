import { SignUp } from '@clerk/react'
import AuthLayout from './AuthLayout'

export default function SignupPage() {
  return (
    <AuthLayout subtitle="Create your free account">
      <SignUp routing="path" path="/signup" signInUrl="/login" fallbackRedirectUrl="/app" />
    </AuthLayout>
  )
}
