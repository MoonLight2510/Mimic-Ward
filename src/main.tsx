import { createRoot } from 'react-dom/client';
import App from './ui/App';
import './ui/styles.css';
import { preloadCharacters } from './engine/skinned';

preloadCharacters();

createRoot(document.getElementById('root')!).render(<App />);
