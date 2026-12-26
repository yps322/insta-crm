import { useCallback, useEffect, useState } from 'react'
import { getToken, setToken } from './auth'

const BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000'

export async function api(path, { method = 'GET', body } = {}) {
  const token = getToken()
  const res = await fetch(`${BASE}/api${path}`, {
    method,
    headers: {
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(body && { 'Content-Type': 'application/json' }),
    },
    body: body && JSON.stringify(body),
  })
  if (res.status === 204) return null
  const json = await res.json().catch(() => ({}))
  if (res.status === 401 && token) setToken(null) // expired: back to sign in
  if (!res.ok) {
    const d = json.detail
    throw new Error(Array.isArray(d) ? d.map(e => e.msg.replace('Value error, ', '')).join(', ') : d || 'Request failed')
  }
  return json
}

/** Loads a GET endpoint; reload() refreshes it. */
export function useApi(path) {
  const [state, setState] = useState({ data: null, error: '' })
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let live = true
    api(path)
      .then(data => live && setState({ data, error: '' }))
      .catch(e => live && setState(s => ({ ...s, error: e.message })))
    return () => { live = false }
  }, [path, tick])
  return { ...state, reload: useCallback(() => setTick(t => t + 1), []) }
}
