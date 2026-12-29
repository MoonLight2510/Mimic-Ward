import { createRoot } from 'react-dom/client';
import App from './ui/App';
import './ui/styles.css';
import { preloadCharacters, preloadMonster } from './engine/skinned';
import { installVolumetricFog } from './engine/volFog';

// sis gölgelendiricisi her malzemeden önce kurulmalı (telefonda gürültüsüz, daha ucuz sürüm)
installVolumetricFog(matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window);

preloadCharacters();
preloadMonster();

createRoot(document.getElementById('root')!).render(<App />);
