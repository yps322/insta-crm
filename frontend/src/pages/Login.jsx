import { useState } from 'react'
import { api } from '../api'
import { setToken } from '../auth'
import { Form } from '../components/ui'

export default function Login() {
  const [signup, setSignup] = useState(false)

  async function submit(values) {
    const { token } = await api(signup ? '/auth/register' : '/auth/login', { method: 'POST', body: values })
    setToken(token)
  }

  return (
    <div className="login card">
      <h1>InsureFlow</h1>
      <p className="muted">Leads, renewals and reminders for insurance advisors</p>
      <Form key={String(signup)} submit={signup ? 'Create account' : 'Sign in'} onSubmit={submit}
        fields={[
          ...(signup ? [{ name: 'full_name', label: 'Your name', required: true, wide: true },
                        { name: 'phone', label: 'Your mobile', type: 'tel', wide: true }] : []),
          { name: 'email', label: 'Email', type: 'email', required: true, wide: true },
          { name: 'password', label: signup ? 'Password (8+ characters)' : 'Password', type: 'password', required: true, wide: true },
        ]} />
      <button className="ghost" onClick={() => setSignup(!signup)}>
        {signup ? 'I already have an account' : 'New agent? Create an account'}
      </button>
    </div>
  )
}
