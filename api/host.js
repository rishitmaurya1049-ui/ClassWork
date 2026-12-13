import crypto from 'node:crypto';

function sign(value, secret) {
  const payload = Buffer.from(JSON.stringify(value)).toString('base64url');
  const signature = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}
function verify(token, secret) {
  if (!token || !secret) return null;
  const [payload, signature] = token.split('.');
  if (!payload || !signature) return null;
  const expected = crypto.createHmac('sha256', secret).update(payload).digest();
  let actual;
  try { actual = Buffer.from(signature, 'base64url'); } catch { return null; }
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return null;
  try {
    const session = JSON.parse(Buffer.from(payload, 'base64url').toString());
    return session.expiresAt > Date.now() ? session : null;
  } catch { return null; }
}
export default async function handler(req, res) {
  const key = process.env.CLASS_HOST_KEY;
  if (!key) return res.status(503).json({ error: 'Host access is not configured.' });
  if (req.method === 'POST') {
    const { key: provided, rollNumber } = req.body || {};
    const left = Buffer.from(String(provided || ''));
    const right = Buffer.from(key);
    if (left.length !== right.length || !crypto.timingSafeEqual(left, right)) return res.status(401).json({ error: 'Invalid host key.' });
    return res.status(200).json({ token: sign({ rollNumber: String(rollNumber || '').slice(0, 24), expiresAt: Date.now() + 8 * 60 * 60 * 1000 }, key) });
  }
  if (req.method === 'DELETE') {
    const secret = req.headers.authorization?.replace(/^Bearer\s+/i, '');
    if (!verify(secret, key)) return res.status(401).json({ error: 'Host session expired.' });
    const { rollNumber } = req.body || {};
    if (!rollNumber) return res.status(400).json({ error: 'Roll number is required.' });
    if (!process.env.FIREBASE_SERVICE_ACCOUNT_JSON) return res.status(503).json({ error: 'Classmate removal needs Firebase Admin credentials.' });
    try {
      const admin = await import('firebase-admin');
      const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
      const app = admin.getApps().length ? admin.getApp() : admin.initializeApp({ credential: admin.cert(serviceAccount) });
      const db = admin.getFirestore(app);
      for (const collectionName of ['deadlines', 'notices']) {
        const matches = await db.collection(collectionName).where('rollNumber', '==', String(rollNumber).toUpperCase()).get();
        for (const doc of matches.docs) await doc.ref.delete();
      }
      return res.status(200).json({ removed: true });
    } catch (error) {
      console.error(error);
      return res.status(500).json({ error: 'Could not remove classmate data.' });
    }
  }
  res.setHeader('Allow', 'POST, DELETE');
  return res.status(405).json({ error: 'Method not allowed.' });
}
