import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import PublicSite from './PublicSite'
import './index.css'
import { api, settings } from './lib/server'

const live = Boolean(settings.csrf)
if (live) {
  document.querySelector('link[href="/assets/style.css"]')?.remove()
  // Keep the loading skeleton (public/loading.js) up until the app has drawn; it removes itself.
  document.body.replaceChildren(...document.querySelectorAll('.sk-cover'), Object.assign(document.createElement('div'), { id: 'root' }))
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {live ? <App api={api} /> : <PublicSite />}
  </React.StrictMode>,
)
