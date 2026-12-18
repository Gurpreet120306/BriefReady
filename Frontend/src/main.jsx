import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import 'bootstrap/dist/css/bootstrap.min.css'
import 'bootstrap-icons/font/bootstrap-icons.css'
import '@fontsource-variable/space-grotesk'
import './index.css'
import './WorkspaceNavigation.css'
import "./motion.css"
import App from './App.jsx'
import './MobileLayout.css'
import './Theme.css'
import './SiteGlass.css'
import { applyPalette, applyTheme, followSystemTheme, readPalette, readTheme } from './theme'

applyTheme(readTheme())
applyPalette(readPalette())
followSystemTheme()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
