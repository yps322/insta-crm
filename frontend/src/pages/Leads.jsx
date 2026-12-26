import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { api, useApi } from '../api'
import { Badge, CONSENT, Form, Modal, PERSON_FIELDS, Status } from '../components/ui'
import WhatsAppButton from '../components/WhatsApp'
import { PRODUCTS, STAGES, dmy, inr, label, todayIST } from '../utils'

export const LEAD_FIELDS = [
  ...PERSON_FIELDS,
  { name: 'product', label: 'Interested in', options: PRODUCTS },
  { name: 'stage', label: 'Stage', options: STAGES },
  { name: 'expected_premium', label: 'Expected premium (₹/year)', type: 'number' },
  { name: 'next_followup', label: 'Next follow-up', type: 'date' },
  { name: 'source', label: 'Source (referral, walk-in…)', wide: true },
  { name: 'notes', label: 'Notes', type: 'textarea' },
  CONSENT,
]

export default function Leads() {
  const [params, setParams] = useSearchParams()
  const stage = params.get('stage') ?? 'open'
  const [q, setQ] = useState('')
  const [adding, setAdding] = useState(false)
  const { data, error } = useApi(`/leads?${new URLSearchParams({ q, stage })}`)
  const navigate = useNavigate()

  return (
    <>
      <div className="title"><h1>Leads</h1><button onClick={() => setAdding(true)}>+ New lead</button></div>
      <div className="filters">
        <input placeholder="Search name or number" value={q} onChange={e => setQ(e.target.value)} />
        <select value={stage} onChange={e => setParams({ stage: e.target.value })} aria-label="Stage">
          <option value="open">Open leads</option><option value="">All leads</option>
          {STAGES.map(s => <option key={s} value={s}>{label(s)}</option>)}
        </select>
      </div>
      <section className="card">
        <Status data={data} error={error} />
        {data && !data.length && <p className="muted">No leads found.</p>}
        <ul className="rows">
          {data?.map(l => (
            <li key={l.id}>
              <div><Link to={`/leads/${l.id}`}><strong>{l.name}</strong></Link>
                <span className="muted">{l.phone} · {label(l.product)}{l.expected_premium ? ` · ${inr(l.expected_premium)}` : ''}</span></div>
              <div className="right"><Badge kind={l.stage} />
                {l.next_followup && <span className={l.next_followup <= todayIST() ? 'red' : 'muted'}>{dmy(l.next_followup)}</span>}</div>
              <div className="actions"><WhatsAppButton target={{ lead_id: l.id }} prefer="Lead follow-up" /></div>
            </li>
          ))}
        </ul>
      </section>
      {adding && (
        <Modal title="New lead" onClose={() => setAdding(false)}>
          <Form fields={LEAD_FIELDS} initial={{ next_followup: todayIST() }}
            onSubmit={async v => { const l = await api('/leads', { method: 'POST', body: v }); navigate(`/leads/${l.id}`) }} />
        </Modal>
      )}
    </>
  )
}
