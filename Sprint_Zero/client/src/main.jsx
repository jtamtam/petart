import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.jsx';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { SessionProvider } from '@/auth/SessionProvider.jsx';
import { supabaseConfigured } from './supabase.js';

function MissingConfig() {
  return (
    <div className="mx-auto max-w-xl px-6 py-24">
      <h1 className="text-3xl font-medium">PetArt needs its Supabase settings</h1>
      <p className="mt-4">
        Create <code>client/.env</code> with VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY (see client/.env.example),
        then restart <code>npm run dev</code>.
      </p>
    </div>
  );
}

// There is no colour any more (2026-12-02): drop what earlier builds remembered.
try {
  localStorage.removeItem('petart_colour');
  localStorage.removeItem('petart_theme');
} catch {
  // Private mode: nothing was stored.
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <TooltipProvider delayDuration={300}>
      {supabaseConfigured ? (
        <SessionProvider>
          <App />
        </SessionProvider>
      ) : (
        <MissingConfig />
      )}
      <Toaster position="bottom-center" />
    </TooltipProvider>
  </StrictMode>,
);
