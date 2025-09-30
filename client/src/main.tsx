import React from 'react';
import { createRoot } from 'react-dom/client';
import { ChessClient } from './ui/ChessClient';

const container = document.getElementById('root');
if (!container) {
  throw new Error('Root container not found');
}

const root = createRoot(container);
root.render(
  <React.StrictMode>
    <div className="w-full h-screen bg-zinc-900 text-white flex items-center justify-center">
      <ChessClient />
    </div>
  </React.StrictMode>
);


