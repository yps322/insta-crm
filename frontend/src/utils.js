export const inr = n => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2, minimumFractionDigits: 0 }).format(n || 0)
export const dmy = d => d ? new Date(d.length === 10 ? d + 'T00:00:00' : d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'
export const todayIST = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date())
export const label = s => (s || '').replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase())
export const PRODUCTS = ['life', 'term', 'health', 'motor', 'investment', 'other']
export const STAGES = ['new', 'contacted', 'meeting', 'proposal', 'documents', 'won', 'lost']
export const FREQUENCIES = ['monthly', 'quarterly', 'half_yearly', 'yearly', 'single']
