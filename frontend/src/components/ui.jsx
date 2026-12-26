import { useState } from 'react'
import { label } from '../utils'

export function Modal({ title, onClose, children }) {
  return (
    <div className="overlay" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <header><h2>{title}</h2><button className="ghost" onClick={onClose} aria-label="Close">✕</button></header>
        {children}
      </div>
    </div>
  )
}

/** fields: [{name, label, type, options, required, wide}] */
export function Form({ fields, initial = {}, onSubmit, submit = 'Save' }) {
  const [values, setValues] = useState(() => Object.fromEntries(fields.map(f =>
    [f.name, initial[f.name] ?? (f.type === 'checkbox' ? false : f.options ? f.options[0] : '')])))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k, v) => setValues(s => ({ ...s, [k]: v }))

  async function send(e) {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      await onSubmit(Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v === '' ? null : v])))
    } catch (err) { setError(err.message) }
    setBusy(false)
  }

  return (
    <form onSubmit={send} className="grid-form">
      {fields.map(f => f.type === 'checkbox' ? (
        <label key={f.name} className="check wide">
          <input type="checkbox" checked={values[f.name]} onChange={e => set(f.name, e.target.checked)} />
          {f.label}
        </label>
      ) : (
        <label key={f.name} className={f.wide || f.type === 'textarea' ? 'wide' : ''}>
          {f.label}{f.required && ' *'}
          {f.options ? (
            <select value={values[f.name]} onChange={e => set(f.name, e.target.value)}>
              {f.options.map(o => <option key={o} value={o}>{label(o)}</option>)}
            </select>
          ) : f.type === 'textarea' ? (
            <textarea rows={f.rows || 3} value={values[f.name]} required={f.required} onChange={e => set(f.name, e.target.value)} />
          ) : (
            <input type={f.type || 'text'} step={f.type === 'number' ? '0.01' : undefined} min={f.type === 'number' ? 0 : undefined}
              value={values[f.name]} required={f.required} onChange={e => set(f.name, e.target.value)} />
          )}
        </label>
      ))}
      {error && <p className="error wide">{error}</p>}
      <button className="wide" disabled={busy}>{busy ? 'Saving…' : submit}</button>
    </form>
  )
}

export const PERSON_FIELDS = [
  { name: 'name', label: 'Full name', required: true },
  { name: 'phone', label: 'Mobile number', type: 'tel', required: true },
  { name: 'email', label: 'Email', type: 'email' },
  { name: 'city', label: 'City' },
]
export const CONSENT = { name: 'whatsapp_opt_in', label: 'Has agreed to receive WhatsApp messages', type: 'checkbox' }

export const Badge = ({ kind, children }) => <span className={`badge ${kind}`}>{children || label(kind)}</span>
export const Status = ({ data, error }) => error ? <p className="error">{error}</p> : !data ? <p className="muted">Loading…</p> : null
