import { useEffect, useState } from 'react'
import { api, useApi } from '../api'
import { Modal } from './ui'

/** target: {lead_id} | {client_id} | {premium_id}; prefer: template title to preselect */
function Composer({ target, prefer, onClose }) {
  const templates = useApi('/templates')
  const me = useApi('/me')
  const [templateId, setTemplateId] = useState(null)
  const [preview, setPreview] = useState(null)
  const [body, setBody] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  // only templates whose placeholders can be filled for this target
  const usable = (templates.data || []).filter(t => target.premium_id || !/\{(amount|due_date|grace_date|policy_number|insurer|plan)\}/.test(t.body))

  useEffect(() => {
    if (templates.data && templateId === null)
      setTemplateId((usable.find(t => t.title === prefer) || usable[0])?.id || '')
  }, [templates.data])

  useEffect(() => {
    if (templateId === null) return
    let live = true
    setPreview(null); setError('')
    api('/messages/preview', { method: 'POST', body: { ...target, template_id: templateId || null } })
      .then(p => { if (live) { setPreview(p); setBody(p.body) } })
      .catch(e => live && setError(e.message))
    return () => { live = false }
  }, [templateId])

  const template = usable.find(t => t.id === templateId)
  const record = channel => api('/messages', { method: 'POST', body: { ...target, template_id: templateId || null, channel, body } })

  async function sendDirect() {
    setBusy(true); setError('')
    try { await record('cloud_api'); setNotice('Accepted by WhatsApp.') }
    catch (e) { setError(e.message) }
    setBusy(false)
  }

  return (
    <Modal title={preview ? `WhatsApp ${preview.name}` : 'WhatsApp'} onClose={onClose}>
      <div className="stack">
        {preview && <p className="muted">{preview.phone}{!preview.opted_in && ' · consent not recorded'}</p>}
        <label>Template
          <select value={templateId || ''} onChange={e => setTemplateId(e.target.value)}>
            {usable.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}
            <option value="">Write my own</option>
          </select>
        </label>
        <label>Message<textarea rows={7} value={body} onChange={e => setBody(e.target.value)} /></label>
        {error && <p className="error">{error}</p>}
        {notice && <p className="ok">{notice}</p>}
        {preview && body.trim() && (
          // a real link, so phones and popup blockers open WhatsApp reliably
          <a className="button wa" target="_blank" rel="noreferrer"
            href={`https://wa.me/${preview.phone.slice(1)}?text=${encodeURIComponent(body)}`}
            onClick={() => record('link').then(() => setNotice('Logged. Press send inside WhatsApp.')).catch(e => setError(e.message))}>
            Open in WhatsApp
          </a>
        )}
        {me.data?.cloud_api && template?.meta_template_name && (
          <button className="secondary" disabled={busy || !preview?.opted_in} onClick={sendDirect}>
            Send approved template “{template.meta_template_name}” from business number
          </button>
        )}
      </div>
    </Modal>
  )
}

export default function WhatsAppButton({ target, prefer, text = 'WhatsApp' }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button className="wa small" onClick={() => setOpen(true)}>{text}</button>
      {open && <Composer target={target} prefer={prefer} onClose={() => setOpen(false)} />}
    </>
  )
}
