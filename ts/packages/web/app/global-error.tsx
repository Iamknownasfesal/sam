'use client';

/** Root error boundary (catches errors in the root layout). Must render its own <html>/<body>. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#080808',
          color: '#fff',
          fontFamily: 'ui-monospace, monospace',
          textAlign: 'center',
          padding: '24px',
        }}
      >
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700 }}>Something went wrong</h1>
          <p style={{ marginTop: 12, color: '#8a8a8a', fontSize: 14 }}>Please reload the page.</p>
          <button
            onClick={reset}
            style={{ marginTop: 24, padding: '12px 24px', background: '#86efac', color: '#080808', fontWeight: 600, border: 'none', cursor: 'pointer' }}
          >
            Reload
          </button>
        </div>
      </body>
    </html>
  );
}
