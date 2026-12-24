import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/global.css';

async function iniciar() {
  const App = import.meta.env.MODE === 'piloto'
    ? (await import('./piloto/Piloto')).default
    : (await import('./App')).App;
  createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
}
void iniciar();
