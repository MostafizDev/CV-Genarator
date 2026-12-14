import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/nunito';
import './index.css';
// The web app's design tokens are the single source of truth for colors and type.
import { applyDesignTokens } from '../../../frontend/src/styles/tokens';
import App from './App';

applyDesignTokens();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
