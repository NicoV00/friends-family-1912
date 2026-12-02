import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import vercel from '@astrojs/vercel/serverless';

export default defineConfig({ 
  integrations: [react()], 
  devToolbar: { enabled: false },
  output: 'server',
  adapter: vercel({
    webAnalytics: { enabled: true }
  })
});
