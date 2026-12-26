import { useEffect, useState } from 'react'
import { NavLink, Navigate, Route, Routes } from 'react-router-dom'
import { getToken, onTokenChange, setToken } from './auth'
import ClientDetail from './pages/ClientDetail'
import Clients from './pages/Clients'
import Dashboard from './pages/Dashboard'
import LeadDetail from './pages/LeadDetail'
import Leads from './pages/Leads'
import Login from './pages/Login'
import Premiums from './pages/Premiums'
import Templates from './pages/Templates'

export default function App() {
  const [token, setState] = useState(getToken)
  useEffect(() => onTokenChange(setState), [])

  if (!token) return <Login />

  return (
    <>
      <nav>
        <b>InsureFlow</b>
        <NavLink to="/" end>Today</NavLink>
        <NavLink to="/leads">Leads</NavLink>
        <NavLink to="/clients">Clients</NavLink>
        <NavLink to="/premiums">Premiums</NavLink>
        <NavLink to="/messages">Messages</NavLink>
        <button className="ghost" onClick={() => setToken(null)}>Sign out</button>
      </nav>
      <main>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/leads" element={<Leads />} />
          <Route path="/leads/:id" element={<LeadDetail />} />
          <Route path="/clients" element={<Clients />} />
          <Route path="/clients/:id" element={<ClientDetail />} />
          <Route path="/premiums" element={<Premiums />} />
          <Route path="/messages" element={<Templates />} />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </main>
    </>
  )
}
