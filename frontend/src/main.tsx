import React from 'react';
import ReactDOM from 'react-dom/client';
import { installAuthFetch } from './lib/installAuthFetch';
import App from './App';
import './styles/index.css';
import './pages/admin/admin.css';

installAuthFetch();

const root = ReactDOM.createRoot(
  document.getElementById('root') as HTMLElement
);

root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
