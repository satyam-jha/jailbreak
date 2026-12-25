import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import './ui/styles.css';
import { createWorld } from './world/createWorld';

createWorld(document.getElementById('world')!);
createRoot(document.getElementById('ui')!).render(<App />);
