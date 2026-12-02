// Cloudflare Turnstile, rendered explicitly from Cloudflare's own script (no npm wrapper).
// The widget runs only when asked: ref.current.getToken() runs the check and resolves with a
// fresh single-use token; ref.current.reset() clears it after every attempt.
// shadcn has no component for this, so it is a plain container (logged in docs/decisions.md).
import { useEffect, useImperativeHandle, useRef } from 'react';

const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY;
const TOKEN_TIMEOUT_MS = 30_000;

let scriptPromise = null;

function loadScript() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = SCRIPT_URL;
      script.async = true;
      script.onload = () => resolve(window.turnstile);
      script.onerror = () => {
        scriptPromise = null;
        script.remove();
        reject(new Error('turnstile_unavailable'));
      };
      document.head.appendChild(script);
    });
  }
  return scriptPromise;
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

export default function Turnstile({ ref }) {
  const container = useRef(null);
  const widgetId = useRef(null);
  const ready = useRef(deferred());
  const pending = useRef(null);

  useEffect(() => {
    let cancelled = false;
    const settle = (fn, value) => {
      pending.current?.[fn](value);
      pending.current = null;
    };
    loadScript()
      .then((turnstile) => {
        if (cancelled || !container.current) return;
        widgetId.current = turnstile.render(container.current, {
          sitekey: SITE_KEY,
          execution: 'execute',
          appearance: 'interaction-only',
          theme: 'light',
          callback: (token) => settle('resolve', token),
          'error-callback': () => {
            settle('reject', new Error('turnstile_error'));
            return true;
          },
          'expired-callback': () => settle('reject', new Error('turnstile_expired')),
          'timeout-callback': () => settle('reject', new Error('turnstile_timeout')),
        });
        ready.current.resolve(turnstile);
      })
      .catch((err) => ready.current.reject(err));
    ready.current.promise.catch(() => {}); // handled in getToken

    return () => {
      cancelled = true;
      if (widgetId.current !== null) window.turnstile?.remove(widgetId.current);
      widgetId.current = null;
      ready.current = deferred();
    };
  }, []);

  useImperativeHandle(ref, () => ({
    async getToken() {
      if (!SITE_KEY) throw new Error('turnstile_not_configured');
      const turnstile = await ready.current.promise;
      pending.current?.reject(new Error('turnstile_superseded'));
      const wait = deferred();
      pending.current = wait;
      turnstile.reset(widgetId.current);
      turnstile.execute(widgetId.current);
      const timer = setTimeout(() => wait.reject(new Error('turnstile_timeout')), TOKEN_TIMEOUT_MS);
      try {
        return await wait.promise;
      } finally {
        clearTimeout(timer);
      }
    },
    reset() {
      if (widgetId.current !== null) window.turnstile?.reset(widgetId.current);
    },
  }));

  return <div ref={container} className="empty:hidden" data-testid="turnstile" />;
}
