import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api, useApi } from '../api'
import { Badge, Form, Modal, Status } from '../components/ui'
import WhatsAppButton from '../components/WhatsApp'
import { STAGES, dmy, inr, label } from '../utils'
import { LEAD_FIELDS } from './Leads'

export default function LeadDetail() {
  const { id } = useParams()
  const { data: lead, error, reload } = useApi(`/leads/${id}`)
  const [editing, setEditing] = useState(false)
  const [logKey, setLogKey] = useState(0)
  const [failed, setFailed] = useState('')
  const navigate = useNavigate()
  if (!lead) return <Status data={lead} error={error} />

  const run = fn => async () => { setFailed(''); try { await fn() } catch (e) { setFailed(e.message) } }
  const save = body => api(`/leads/${id}`, { method: 'PUT', body })

  return (
    <>
      <div className="title"><h1>{lead.name}</h1><Badge kind={lead.stage} /></div>
      <p className="muted">{lead.phone}{lead.city && ` · ${lead.city}`} · {label(lead.product)}
        {lead.expected_premium ? ` · ${inr(lead.expected_premium)}` : ''} · Next follow-up: {dmy(lead.next_followup)}</p>
      <ol className="steps">
        {STAGES.map(s => (
          <li key={s}><button className={s === lead.stage ? 'small' : 'small secondary'}
            onClick={run(async () => { await save({ ...lead, stage: s }); reload() })}>{label(s)}</button></li>
        ))}
      </ol>
      <div className="actions">
        <a className="button small secondary" href={`tel:${lead.phone}`}>Call</a>
        <WhatsAppButton target={{ lead_id: lead.id }} prefer="Lead follow-up" />
        <button className="small secondary" onClick={() => setEditing(true)}>Edit</button>
        <button className="small" onClick={run(async () => {
          const c = await api(`/leads/${id}/convert`, { method: 'POST' }); navigate(`/clients/${c.id}`)
        })}>Convert to client</button>
        <button className="small danger" onClick={run(async () => {
          if (confirm(`Delete ${lead.name}?`)) { await api(`/leads/${id}`, { method: 'DELETE' }); navigate('/leads') }
        })}>Delete</button>
      </div>
      {failed && <p className="error">{failed}</p>}

      <div className="columns">
        <section className="card">
          <h2>Log a follow-up</h2>
          <Form key={logKey} submit="Add to timeline"
            fields={[
              { name: 'kind', label: 'Type', options: ['call', 'meeting', 'note'] },
              { name: 'next_followup', label: 'Next follow-up', type: 'date' },
              { name: 'body', label: 'What happened?', type: 'textarea', required: true },
            ]}
            onSubmit={async v => { await api(`/leads/${id}/activities`, { method: 'POST', body: v }); setLogKey(k => k + 1); reload() }} />
        </section>
        <section className="card">
          <h2>Progress timeline</h2>
          {!lead.activities.length && <p className="muted">No activity yet.</p>}
          <ul className="timeline">
            {lead.activities.map(a => (
              <li key={a.id}><span className="muted">{dmy(a.created_at)} · {label(a.kind)}</span><p>{a.body}</p></li>
            ))}
          </ul>
        </section>
      </div>
      {editing && (
        <Modal title="Edit lead" onClose={() => setEditing(false)}>
          <Form fields={LEAD_FIELDS} initial={lead} onSubmit={async v => { await save(v); setEditing(false); reload() }} />
        </Modal>
      )}
    </>
  )
}
