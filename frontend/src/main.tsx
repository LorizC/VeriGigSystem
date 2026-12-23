import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import PublicSite from './PublicSite'
import './index.css'
import { api, settings } from './lib/server'

const live = Boolean(settings.csrf)
if (live) {
  document.querySelector('link[href="/assets/style.css"]')?.remove()
  document.body.replaceChildren(Object.assign(document.createElement('div'), { id: 'root' }))
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {live ? <App api={api} /> : <PublicSite />}
  </React.StrictMode>,
)
