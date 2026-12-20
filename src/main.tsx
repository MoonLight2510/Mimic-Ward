import { createRoot } from 'react-dom/client';
import App from './ui/App';
import './ui/styles.css';
import { preloadCharacters, preloadMonster } from './engine/skinned';

preloadCharacters();
preloadMonster();

createRoot(document.getElementById('root')!).render(<App />);
