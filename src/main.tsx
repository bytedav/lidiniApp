import './services/authRedirect';
import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';
import { UnsavedChangesProvider } from './hooks/useUnsavedChanges';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  registerSW({ immediate: true });
}

createRoot(document.getElementById('root')!).render(
  <UnsavedChangesProvider>
    <App />
  </UnsavedChangesProvider>
);
