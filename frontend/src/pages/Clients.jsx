import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, useApi } from '../api'
import { CONSENT, Form, Modal, PERSON_FIELDS, Status } from '../components/ui'
import WhatsAppButton from '../components/WhatsApp'

export const CLIENT_FIELDS = [
  ...PERSON_FIELDS,
  { name: 'date_of_birth', label: 'Date of birth', type: 'date', wide: true },
  { name: 'notes', label: 'Notes', type: 'textarea' },
  CONSENT,
]

export default function Clients() {
  const [q, setQ] = useState('')
  const [adding, setAdding] = useState(false)
  const { data, error } = useApi(`/clients?${new URLSearchParams({ q })}`)
  const navigate = useNavigate()
  return (
    <>
      <div className="title"><h1>Clients</h1><button onClick={() => setAdding(true)}>+ New client</button></div>
      <div className="filters"><input placeholder="Search name or number" value={q} onChange={e => setQ(e.target.value)} /></div>
      <section className="card">
        <Status data={data} error={error} />
        {data && !data.length && <p className="muted">No clients found.</p>}
        <ul className="rows">
          {data?.map(c => (
            <li key={c.id}>
              <div><Link to={`/clients/${c.id}`}><strong>{c.name}</strong></Link>
                <span className="muted">{c.phone}{c.city && ` · ${c.city}`}</span></div>
              <div className="right"><span className="muted">{c.policies.length} {c.policies.length === 1 ? 'policy' : 'policies'}</span></div>
              <div className="actions"><WhatsAppButton target={{ client_id: c.id }} /></div>
            </li>
          ))}
        </ul>
      </section>
      {adding && (
        <Modal title="New client" onClose={() => setAdding(false)}>
          <Form fields={CLIENT_FIELDS}
            onSubmit={async v => { const c = await api('/clients', { method: 'POST', body: v }); navigate(`/clients/${c.id}`) }} />
        </Modal>
      )}
    </>
  )
}
