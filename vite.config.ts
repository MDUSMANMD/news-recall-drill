import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
    base: '/news-recall-drill/',
    plugins: [react()],
});
