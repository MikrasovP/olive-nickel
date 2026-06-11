import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.tsx';
import { ToastProvider } from './components/Toast.tsx';

const root = createRoot(document.getElementById('root')!);

// Dev-only widget harness gets its own root here, so App carries no dev code.
// The DEV guard lets Vite drop the chunk from production builds entirely.
const isWidgetPreview =
  import.meta.env.DEV && new URLSearchParams(window.location.search).get('dev') === 'widget';

if (isWidgetPreview) {
  void import('./dev/WidgetPreview').then(({ WidgetPreview }) => root.render(<WidgetPreview />));
} else {
  root.render(
    <StrictMode>
      <ToastProvider>
        <App />
      </ToastProvider>
    </StrictMode>,
  );
}
