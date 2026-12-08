import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import { applyThemeMode } from './themeMode.js'

// Light / dark mode before the first render, so the page doesn't flash
applyThemeMode()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
