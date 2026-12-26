import { useState } from 'react'
import { useApi } from '../api'
import PremiumList from '../components/PremiumList'
import { Status } from '../components/ui'
import { inr } from '../utils'

export default function Premiums() {
  const [days, setDays] = useState(30)
  const { data, error, reload } = useApi(`/premiums?days=${days}`)
  return (
    <>
      <div className="title"><h1>Premiums</h1>
        <select value={days} onChange={e => setDays(+e.target.value)} aria-label="Period">
          {[7, 15, 30, 60, 90, 365].map(d => <option key={d} value={d}>Next {d} days</option>)}
        </select></div>
      <Status data={data} error={error} />
      {data && <>
        <p className="muted">{data.length} unpaid, including late ones · {inr(data.reduce((s, p) => s + p.amount, 0))}</p>
        <section className="card"><PremiumList items={data} onChange={reload} /></section>
      </>}
    </>
  )
}
