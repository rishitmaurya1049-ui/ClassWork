import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';

const localConfig = JSON.parse(await readFile('firebase-config.json', 'utf8').catch(() => '{}'));
const config = {
  apiKey: process.env.FIREBASE_API_KEY || localConfig.apiKey || '',
  authDomain: process.env.FIREBASE_AUTH_DOMAIN || localConfig.authDomain || '',
  projectId: process.env.FIREBASE_PROJECT_ID || localConfig.projectId || '',
  storageBucket: process.env.FIREBASE_STORAGE_BUCKET || localConfig.storageBucket || '',
  messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID || localConfig.messagingSenderId || '',
  appId: process.env.FIREBASE_APP_ID || localConfig.appId || '',
  webPushVapidKey: process.env.FIREBASE_WEB_PUSH_VAPID_KEY || localConfig.webPushVapidKey || ''
};
await mkdir('dist', { recursive: true });
for (const file of ['index.html', 'styles.css', 'app.js']) {
  await writeFile(`dist/${file}`, await readFile(file));
}
await build({ entryPoints: ['../android-app/capacitor-plugins.js'], outfile: 'dist/capacitor-plugins.js', bundle: true, nodePaths: ['node_modules'], external: ['firebase/app', 'firebase/auth'], format: 'iife', platform: 'browser', target: 'es2020' });
const configured = ['apiKey', 'authDomain', 'projectId', 'storageBucket', 'messagingSenderId', 'appId'].every((key) => Boolean(config[key]));
if (!configured) console.warn('WARNING: Firebase is NOT connected. Missing values:', Object.keys(config).filter((key) => !config[key]).join(', '));
await writeFile('dist/firebase-config.js', `window.CLASSWORK_FIREBASE_CONFIG = ${JSON.stringify(configured ? config : null)};\n`);
await writeFile('dist/firebase-messaging-sw.js', configured ? `importScripts('https://www.gstatic.com/firebasejs/11.6.0/firebase-app-compat.js');\nimportScripts('https://www.gstatic.com/firebasejs/11.6.0/firebase-messaging-compat.js');\nfirebase.initializeApp(${JSON.stringify(config)});\nfirebase.messaging();\n` : `self.addEventListener('install', () => self.skipWaiting());\n`);
const htmlPath = 'dist/index.html';
let html = await readFile(htmlPath, 'utf8');
html = html.replace('<script src="app.js"></script>', '<script src="firebase-config.js"></script>\n  <script src="capacitor-plugins.js"></script>\n  <script src="app.js"></script>');
await writeFile(htmlPath, html);
