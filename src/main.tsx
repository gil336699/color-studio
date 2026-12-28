import { createRoot, type Root } from 'react-dom/client'
import { App } from './App'
import { ErrorBoundary } from './components/ErrorBoundary'
import './styles.css'
import './frame.css'
import './views/curves.css'
import './components/apart.css'

// Reuse the root across hot reloads in development.
const container = document.getElementById('root') as HTMLElement & { __root?: Root }
container.__root ??= createRoot(container)
container.__root.render(<ErrorBoundary><App /></ErrorBoundary>)
