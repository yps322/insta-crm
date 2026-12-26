import { useState } from 'react'
import { api, useApi } from '../api'
import { Form, Modal, Status } from '../components/ui'
import { dmy, label } from '../utils'

const FIELDS = [
  { name: 'title', label: 'Title', required: true, wide: true },
  { name: 'body', label: 'Message', type: 'textarea', rows: 6, required: true },
  { name: 'meta_template_name', label: 'Approved Meta template name (optional)' },
  { name: 'meta_language', label: 'Meta language code' },
  { name: 'meta_params', label: 'Meta variables in order, e.g. name,amount,due_date', wide: true },
]

export default function Templates() {
  const templates = useApi('/templates')
  const messages = useApi('/messages')
  const me = useApi('/me')
  const [editing, setEditing] = useState(null)
  const [saved, setSaved] = useState(false)
  const done = () => { setEditing(null); templates.reload() }

  return (
    <>
      <div className="title"><h1>Messages</h1><button onClick={() => setEditing({ meta_language: 'en' })}>+ New template</button></div>
      <p className="muted">Placeholders: {'{name} {agent_name} {agent_phone} {amount} {due_date} {grace_date} {policy_number} {insurer} {plan}'}</p>
      <section className="card">
        <Status data={templates.data} error={templates.error} />
        <ul className="rows">{templates.data?.map(t => (
          <li key={t.id}><div><strong>{t.title}</strong><span className="muted">{t.body}</span></div>
            <div className="actions">
              <button className="small secondary" onClick={() => setEditing(t)}>Edit</button>
              <button className="small danger" onClick={() => confirm('Delete template?') && api(`/templates/${t.id}`, { method: 'DELETE' }).then(templates.reload)}>Delete</button>
            </div></li>
        ))}</ul>
      </section>

      <section className="card"><h2>Recent messages</h2>
        {messages.data && !messages.data.length && <p className="muted">No messages yet.</p>}
        <ul className="timeline">{messages.data?.map(m => (
          <li key={m.id}><span className="muted">{dmy(m.created_at)} · {m.clients?.name || m.leads?.name || m.phone} · {m.status === 'opened' ? 'Opened in WhatsApp' : label(m.status)}</span><p>{m.body}</p></li>
        ))}</ul>
      </section>

      <section className="card"><h2>Your details (used in messages)</h2>
        {me.data && <Form fields={[{ name: 'full_name', label: 'Name', required: true }, { name: 'phone', label: 'Mobile' }]}
          initial={me.data} onSubmit={async v => { await api('/me', { method: 'PATCH', body: v }); setSaved(true) }} />}
        {saved && <p className="ok">Saved.</p>}
      </section>

      {editing && <Modal title={editing.id ? 'Edit template' : 'New template'} onClose={() => setEditing(null)}>
        <Form fields={FIELDS} initial={editing} onSubmit={async v => {
          await api(editing.id ? `/templates/${editing.id}` : '/templates', { method: editing.id ? 'PUT' : 'POST', body: v }); done()
        }} />
      </Modal>}
    </>
  )
}
