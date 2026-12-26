import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api, useApi } from '../api'
import { PayModal } from '../components/PremiumList'
import { Badge, Form, Modal, Status } from '../components/ui'
import WhatsAppButton from '../components/WhatsApp'
import { FREQUENCIES, PRODUCTS, dmy, inr, label } from '../utils'
import { CLIENT_FIELDS } from './Clients'

const POLICY_FIELDS = [
  { name: 'insurer', label: 'Insurer (LIC, HDFC Life…)', required: true },
  { name: 'plan_name', label: 'Plan name', required: true },
  { name: 'policy_number', label: 'Policy number', required: true },
  { name: 'product', label: 'Type', options: PRODUCTS },
  { name: 'sum_assured', label: 'Sum assured (₹)', type: 'number' },
  { name: 'premium_amount', label: 'Premium incl. GST (₹)', type: 'number', required: true },
  { name: 'frequency', label: 'Frequency', options: ['yearly', ...FREQUENCIES.filter(f => f !== 'yearly')] },
  { name: 'first_due_date', label: 'Next premium due date', type: 'date', required: true },
  { name: 'premium_end_date', label: 'Last premium date', type: 'date' },
  { name: 'grace_days', label: 'Grace days (blank = 15 monthly, 30 other, 0 motor)', type: 'number' },
]

export default function ClientDetail() {
  const { id } = useParams()
  const { data: c, error, reload } = useApi(`/clients/${id}`)
  const [modal, setModal] = useState(null)
  const [failed, setFailed] = useState('')
  const navigate = useNavigate()
  if (!c) return <Status data={c} error={error} />
  const close = () => setModal(null)
  const done = () => { close(); reload() }

  return (
    <>
      <div className="title"><h1>{c.name}</h1></div>
      <p className="muted">{c.phone}{c.email && ` · ${c.email}`}{c.city && ` · ${c.city}`}{c.date_of_birth && ` · Born ${dmy(c.date_of_birth)}`}</p>
      <div className="actions">
        <a className="button small secondary" href={`tel:${c.phone}`}>Call</a>
        <WhatsAppButton target={{ client_id: c.id }} />
        <button className="small secondary" onClick={() => setModal({ type: 'edit' })}>Edit</button>
        <button className="small" onClick={() => setModal({ type: 'policy' })}>+ Add policy</button>
        <button className="small danger" onClick={async () => {
          if (!confirm(`Delete ${c.name} and all their policies and payment records?`)) return
          try { await api(`/clients/${id}`, { method: 'DELETE' }); navigate('/clients') } catch (e) { setFailed(e.message) }
        }}>Delete</button>
      </div>
      {failed && <p className="error">{failed}</p>}

      {!c.policies.length && <section className="card"><p className="muted">No policies yet.</p></section>}
      {c.policies.map(p => {
        const pending = p.premiums.find(x => x.status === 'pending')
        return (
          <section className="card" key={p.id}>
            <div className="title"><h2>{p.insurer} · {p.plan_name}</h2><Badge kind={p.status} /></div>
            <p className="muted">{p.policy_number} · {label(p.product)} · {inr(p.premium_amount)} {label(p.frequency).toLowerCase()}
              {p.sum_assured ? ` · Sum assured ${inr(p.sum_assured)}` : ''}</p>
            <table>
              <thead><tr><th>#</th><th>Due date</th><th>Amount</th><th>Status</th></tr></thead>
              <tbody>{p.premiums.map(x => (
                <tr key={x.id}><td>{x.installment_no}</td><td>{dmy(x.due_date)}</td><td>{inr(x.amount)}</td>
                  <td>{x.status === 'paid' ? `Paid ${dmy(x.paid_on)} ${x.payment_mode || ''}` : 'Pending'}</td></tr>
              ))}</tbody>
            </table>
            <div className="actions">
              {pending && <>
                <WhatsAppButton target={{ premium_id: pending.id }} prefer="Premium reminder" text="Remind" />
                <button className="small secondary" onClick={() => setModal({ type: 'pay', premium: pending })}>Mark paid</button>
              </>}
              <button className="small secondary" onClick={() => setModal({ type: 'change', policy: p, pending })}>Change amount / date / status</button>
            </div>
          </section>
        )
      })}

      {c.messages.length > 0 && (
        <section className="card"><h2>Messages</h2>
          <ul className="timeline">{c.messages.map(m => (
            <li key={m.id}><span className="muted">{dmy(m.created_at)} · {m.status === 'opened' ? 'Opened in WhatsApp' : label(m.status)}</span><p>{m.body}</p></li>
          ))}</ul>
        </section>
      )}

      {modal?.type === 'edit' && <Modal title="Edit client" onClose={close}>
        <Form fields={CLIENT_FIELDS} initial={c} onSubmit={async v => { await api(`/clients/${id}`, { method: 'PUT', body: v }); done() }} />
      </Modal>}
      {modal?.type === 'policy' && <Modal title="Add policy" onClose={close}>
        <Form fields={POLICY_FIELDS} onSubmit={async v => { await api('/policies', { method: 'POST', body: { ...v, client_id: id } }); done() }} />
      </Modal>}
      {modal?.type === 'change' && <Modal title="Change policy" onClose={close}>
        <Form fields={[
          { name: 'premium_amount', label: 'Premium (₹)', type: 'number', required: true },
          { name: 'status', label: 'Status', options: ['active', 'lapsed', 'matured', 'surrendered', 'cancelled'] },
          ...(modal.pending ? [{ name: 'due', label: 'Next due date', type: 'date', required: true }] : []),
        ]}
          initial={{ premium_amount: modal.policy.premium_amount, status: modal.policy.status, due: modal.pending?.due_date }}
          onSubmit={async ({ due, ...v }) => {
            const body = { ...v, ...(due && due !== modal.pending.due_date && { first_due_date: due }) }
            await api(`/policies/${modal.policy.id}`, { method: 'PATCH', body }); done()
          }} />
      </Modal>}
      {modal?.type === 'pay' && <PayModal premium={modal.premium} onClose={close} onDone={done} />}
    </>
  )
}
