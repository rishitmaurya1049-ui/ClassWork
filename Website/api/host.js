import crypto from 'node:crypto';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

function firebase() {
  const app = getApps()[0] || initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON)) });
  return { auth: getAuth(app), db: getFirestore(app) };
}

function setCors(req, res) {
  const origin = req.headers.origin;
  if (['https://classwork-blue.vercel.app', 'https://localhost', 'capacitor://localhost'].includes(origin)) res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
}

export default async function handler(req, res) {
  setCors(req, res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (!['POST', 'DELETE'].includes(req.method)) {
    res.setHeader('Allow', 'POST, DELETE');
    return res.status(405).json({ error: 'Method not allowed.' });
  }
  if (!process.env.FIREBASE_SERVICE_ACCOUNT_JSON) return res.status(503).json({ error: 'FIREBASE_SERVICE_ACCOUNT_JSON is not set in Vercel.' });

  try {
    const { auth, db } = firebase();
    const token = req.headers.authorization?.replace(/^Bearer\s+/i, '') || '';
    let user;
    try { user = await auth.verifyIdToken(token); }
    catch { return res.status(401).json({ error: 'Please sign in with Google again.' }); }
    const adminRef = db.collection('admins').doc(user.uid);

    if (req.method === 'POST') {
      if (req.body?.action === 'restore-legacy-whole-class') {
        if (!(await adminRef.get()).exists) return res.status(403).json({ error: 'Admin access required.' });
        let restored = 0;
        for (const name of ['deadlines', 'notices']) {
          const snapshot = await db.collection(name).get();
          const legacy = snapshot.docs.filter((doc) => {
            const batch = doc.data().batch;
            return batch == null || batch === '' || batch === 'Whole class' || batch === 'Whole Class';
          });
          for (let offset = 0; offset < legacy.length; offset += 400) {
            const update = db.batch();
            for (const doc of legacy.slice(offset, offset + 400)) update.update(doc.ref, { batch: 'all' });
            await update.commit();
          }
          restored += legacy.length;
        }
        return res.status(200).json({ restored });
      }

      const key = process.env.CLASS_HOST_KEY;
      if (!key) return res.status(503).json({ error: 'CLASS_HOST_KEY is not set in Vercel.' });
      const left = Buffer.from(String(req.body?.key || ''));
      const right = Buffer.from(key);
      if (left.length !== right.length || !crypto.timingSafeEqual(left, right)) return res.status(401).json({ error: 'Invalid admin key.' });
      await adminRef.set({ email: user.email || '', grantedAt: FieldValue.serverTimestamp() });
      return res.status(200).json({ admin: true });
    }

    if (!(await adminRef.get()).exists) return res.status(403).json({ error: 'Admin access required.' });
    const rollNumber = String(req.body?.rollNumber || '').trim();
    if (!rollNumber) return res.status(400).json({ error: 'Roll number is required.' });
    for (const name of ['deadlines', 'notices']) {
      const matches = await db.collection(name).where('rollNumber', '==', rollNumber).get();
      for (const doc of matches.docs) await doc.ref.delete();
    }
    return res.status(200).json({ removed: true });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: 'Server error. Check the Vercel function logs.' });
  }
}
