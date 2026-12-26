// The sign-in token lives in this browser until it expires (12 hours) or the agent signs out.
const KEY = 'insureflow_token'
let listener = () => {}

export const getToken = () => localStorage.getItem(KEY)
export function setToken(token) {
  token ? localStorage.setItem(KEY, token) : localStorage.removeItem(KEY)
  listener(token)
}
export const onTokenChange = fn => { listener = fn }
