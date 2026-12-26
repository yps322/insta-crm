import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { dmy, inr, todayIST } from '../utils'
import { Badge, Form, Modal } from './ui'
import WhatsAppButton from './WhatsApp'

export function PayModal({ premium, onClose, onDone }) {
  return (
    <Modal title={`Mark ${inr(premium.amount)} as paid`} onClose={onClose}>
      <Form initial={{ paid_on: todayIST() }} submit="Confirm payment"
        fields={[
          { name: 'paid_on', label: 'Paid on', type: 'date', required: true },
          { name: 'payment_mode', label: 'Mode', options: ['UPI', 'NEFT', 'Cheque', 'Cash', 'Card', 'Auto debit'] },
          { name: 'receipt_ref', label: 'Receipt / reference no.', wide: true },
        ]}
        onSubmit={async v => { await api(`/premiums/${premium.id}/pay`, { method: 'POST', body: v }); onDone() }} />
    </Modal>
  )
}

const when = p => p.state === 'today' ? 'Due today'
  : p.days_left > 0 ? `In ${p.days_left} days` : `${-p.days_left} days late`

export default function PremiumList({ items, onChange }) {
  const [paying, setPaying] = useState(null)
  if (!items.length) return <p className="muted">Nothing here.</p>
  return (
    <ul className="rows">
      {items.map(p => (
        <li key={p.id}>
          <div>
            <Link to={`/clients/${p.policies.clients.id}`}><strong>{p.policies.clients.name}</strong></Link>
            <span className="muted">{p.policies.insurer} · {p.policies.policy_number}</span>
            <span className="muted">Due {dmy(p.due_date)} · grace till {dmy(p.grace_end)}</span>
          </div>
          <div className="right">
            <strong>{inr(p.amount)}</strong>
            <Badge kind={p.state}>{when(p)}</Badge>
          </div>
          <div className="actions">
            <WhatsAppButton target={{ premium_id: p.id }} prefer={p.days_left < 0 ? 'Premium overdue' : 'Premium reminder'} text="Remind" />
            <button className="small secondary" onClick={() => setPaying(p)}>Mark paid</button>
          </div>
        </li>
      ))}
      {paying && <PayModal premium={paying} onClose={() => setPaying(null)} onDone={() => { setPaying(null); onChange() }} />}
    </ul>
  )
}
