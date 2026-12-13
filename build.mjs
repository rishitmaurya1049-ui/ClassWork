import { mkdir, readFile, writeFile } from 'node:fs/promises';

const config = {
  apiKey: process.env.FIREBASE_API_KEY || '',
  authDomain: process.env.FIREBASE_AUTH_DOMAIN || '',
  projectId: process.env.FIREBASE_PROJECT_ID || '',
  storageBucket: process.env.FIREBASE_STORAGE_BUCKET || '',
  messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID || '',
  appId: process.env.FIREBASE_APP_ID || ''
};
await mkdir('dist', { recursive: true });
for (const file of ['index.html', 'styles.css', 'app.js']) {
  await writeFile(`dist/${file}`, await readFile(file));
}
const configured = Object.values(config).every(Boolean);
if (!configured) console.warn('WARNING: Firebase is NOT connected. Missing values:', Object.keys(config).filter((key) => !config[key]).join(', '));
await writeFile('dist/firebase-config.js', `window.CLASSWORK_FIREBASE_CONFIG = ${JSON.stringify(configured ? config : null)};\n`);
const htmlPath = 'dist/index.html';
let html = await readFile(htmlPath, 'utf8');
html = html.replace('<script src="app.js"></script>', '<script src="firebase-config.js"></script>\n  <script src="app.js"></script>');
await writeFile(htmlPath, html);
