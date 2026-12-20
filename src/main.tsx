import { createRoot } from 'react-dom/client'
import App from './App'
import './style.css'
import './catalog.css'
import './editor.css'
import './order.css'

const root = document.getElementById('root')
if (!root) throw new Error('В документе отсутствует корневой элемент Pilix.')
createRoot(root).render(<App />)
