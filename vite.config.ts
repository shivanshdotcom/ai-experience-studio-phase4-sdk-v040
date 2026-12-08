import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins:[react()],base:'./',
  build:{sourcemap:false,outDir:'dist',emptyOutDir:true,
    lib:{entry:'src/main.tsx',formats:['es'],fileName:()=> 'ai-experience-studio-phase4-sdk-v040.js'},
    cssCodeSplit:false,
    rollupOptions:{output:{assetFileNames:asset=>asset.name?.endsWith('.css')?'ai-experience-studio-phase4-sdk-v040.css':'assets/[name][extname]'}}
  }
});
