import { SignIn } from '@clerk/react'
import AuthLayout from './AuthLayout'

// Clerk's sign-in form includes "Forgot password?" (emailed reset code).
export default function LoginPage() {
  return (
    <AuthLayout subtitle="Welcome back">
      <SignIn routing="path" path="/login" signUpUrl="/signup" fallbackRedirectUrl="/app" />
    </AuthLayout>
  )
}
