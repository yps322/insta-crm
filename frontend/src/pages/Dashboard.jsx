import { Link } from 'react-router-dom'
import { useApi } from '../api'
import { Status } from '../components/ui'
import PremiumList from '../components/PremiumList'
import WhatsAppButton from '../components/WhatsApp'
import { STAGES, dmy, inr, label } from '../utils'

export default function Dashboard() {
  const { data: d, error, reload } = useApi('/dashboard')
  if (!d) return <Status data={d} error={error} />
  const most = Math.max(1, ...Object.values(d.stages))
  return (
    <>
      <h1>Today <span className="muted">{dmy(d.today)}</span></h1>
      <div className="stats">
        <div className="card"><span>Follow-ups due</span><strong>{d.followups.length}</strong></div>
        <div className="card"><span>Late premiums ({d.late.length})</span><strong className="red">{inr(d.late_amount)}</strong></div>
        <div className="card"><span>Due in 30 days ({d.upcoming.length})</span><strong>{inr(d.upcoming_amount)}</strong></div>
        <div className="card"><span>Collected this month</span><strong className="green">{inr(d.collected_this_month)}</strong></div>
      </div>

      <div className="columns">
        <section className="card">
          <h2>Follow up now</h2>
          {!d.followups.length && <p className="muted">All caught up.</p>}
          <ul className="rows">
            {d.followups.map(l => (
              <li key={l.id}>
                <div><Link to={`/leads/${l.id}`}><strong>{l.name}</strong></Link>
                  <span className="muted">{label(l.product)} · {label(l.stage)} · {dmy(l.next_followup)}</span></div>
                <div className="actions">
                  <a className="button small secondary" href={`tel:${l.phone}`}>Call</a>
                  <WhatsAppButton target={{ lead_id: l.id }} prefer="Lead follow-up" />
                </div>
              </li>
            ))}
          </ul>
        </section>
        <section className="card">
          <h2>Lead pipeline</h2>
          {STAGES.map(s => (
            <Link to={`/leads?stage=${s}`} className="bar" key={s}>
              <span>{label(s)}</span><i style={{ width: `${(d.stages[s] / most) * 100}%` }} /><b>{d.stages[s]}</b>
            </Link>
          ))}
          {d.birthdays.length > 0 && <>
            <h2>Birthdays this week</h2>
            <ul className="rows">{d.birthdays.map(c => (
              <li key={c.id}><div><strong>{c.name}</strong><span className="muted">{dmy(c.date_of_birth).slice(0, 6)}</span></div>
                <div className="actions"><WhatsAppButton target={{ client_id: c.id }} prefer="Birthday wish" text="Wish" /></div></li>
            ))}</ul>
          </>}
        </section>
      </div>

      <section className="card"><h2>Late premiums</h2><PremiumList items={d.late} onChange={reload} /></section>
      <section className="card"><h2>Upcoming premiums</h2><PremiumList items={d.upcoming} onChange={reload} /></section>
    </>
  )
}
