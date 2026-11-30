import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.jsx';
import { SessionProvider } from './auth/SessionProvider.jsx';
import { supabaseConfigured } from './supabase.js';

function MissingConfig() {
  return (
    <div style={{ fontFamily: 'Georgia, serif', padding: 48, maxWidth: 640, margin: '0 auto' }}>
      <h1>PetArt needs its Supabase settings</h1>
      <p>Create <code>client/.env</code> with VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY (see client/.env.example), then restart <code>npm run dev</code>.</p>
    </div>
  );
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {supabaseConfigured ? <SessionProvider><App /></SessionProvider> : <MissingConfig />}
  </StrictMode>,
);
