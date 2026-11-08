import './services/authRedirect';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { UnsavedChangesProvider } from './hooks/useUnsavedChanges';

createRoot(document.getElementById('root')!).render(
  <UnsavedChangesProvider>
    <App />
  </UnsavedChangesProvider>
);
