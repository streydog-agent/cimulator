import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app/App'
import { migrateBoardLesson } from './app/preferences'
import './app/style.css'

migrateBoardLesson()
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
