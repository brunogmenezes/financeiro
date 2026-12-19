import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';
import { GoogleOAuthProvider } from '@react-oauth/google';

// Aplicar tema salvo do usuário
const user = JSON.parse(localStorage.getItem('user') || '{}');
const tema = user.cor_tema || user.corTema || 'roxo';
document.documentElement.setAttribute('data-theme', tema);

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <GoogleOAuthProvider clientId={process.env.REACT_APP_GOOGLE_CLIENT_ID}>
      <App />
    </GoogleOAuthProvider>
  </React.StrictMode>
);

// Registrar Service Worker leve para habilitar instalação PWA (Android/iOS/Desktop)
if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => {
      console.warn('Falha ao registrar Service Worker PWA:', err);
    });
  });
}
