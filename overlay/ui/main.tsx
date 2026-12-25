import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Control } from './Control.tsx'
import { Panel } from './Screen.tsx'
import '../../src/styles/tokens.css'
import '../../src/styles/base.css'
import '../../src/styles/components.css'
import '../../src/styles/game.css'
import './overlay.css'

const isPanel = location.hash === '#panel'
document.documentElement.classList.add(isPanel ? 'is-panel' : 'is-control')
createRoot(document.getElementById('root')!).render(<StrictMode>{isPanel ? <Panel /> : <Control />}</StrictMode>)
