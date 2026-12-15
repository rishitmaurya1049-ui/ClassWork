import crypto from 'node:crypto';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';

function firebase() {
  const app = getApps()[0] || initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON)) });
  return { auth: getAuth(app), db: getFirestore(app), messaging: getMessaging(app) };
}

function setCors(req, res) {
  const origin = req.headers.origin;
  if (['https://classwork-blue.vercel.app', 'https://localhost', 'capacitor://localhost'].includes(origin)) res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
}

function tomorrowInMumbai() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const today = `${parts.find((part) => part.type === 'year').value}-${parts.find((part) => part.type === 'month').value}-${parts.find((part) => part.type === 'day').value}`;
  const date = new Date(`${today}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

function currentTimeInMumbai() {
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());
}

export default async function handler(req, res) {
  setCors(req, res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (!['POST', 'DELETE', 'GET'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST, DELETE');
    return res.status(405).json({ error: 'Method not allowed.' });
  }
  if (!process.env.FIREBASE_SERVICE_ACCOUNT_JSON) return res.status(503).json({ error: 'FIREBASE_SERVICE_ACCOUNT_JSON is not set in Vercel.' });

  try {
    const { auth, db, messaging } = firebase();
    if (req.method === 'GET') {
      const secret = process.env.CRON_SECRET;
      if (!secret || req.headers.authorization !== `Bearer ${secret}`) return res.status(401).json({ error: 'Unauthorized.' });
      const dueDate = tomorrowInMumbai();
      const reminderTime = currentTimeInMumbai();
      const deadlines = await db.collection('deadlines').where('date', '==', dueDate).get();
      const submissions = deadlines.docs.map((doc) => ({ id: doc.id, ...doc.data() })).filter((item) => item.type === 'submission');
      const tokens = await db.collection('reminderTokens').get();
      let sent = 0;
      for (const item of submissions) {
        const eligible = tokens.docs.filter((doc) => {
          const tokenData = doc.data();
          const batch = tokenData.batch;
          const matchesBatch = !item.batch || item.batch === 'all' || !['A', 'B', 'C'].includes(item.batch) || item.batch === batch;
          return matchesBatch && (tokenData.reminderTime || '09:00') === reminderTime;
        });
        const groups = [];
        for (let offset = 0; offset < eligible.length; offset += 500) groups.push(eligible.slice(offset, offset + 500));
        for (const group of groups) {
          const response = await messaging.sendEachForMulticast({
            tokens: group.map((doc) => doc.data().token),
            notification: {
              title: `Submission due tomorrow: ${item.title || 'Assignment'}`,
              body: [item.subject, item.batch && item.batch !== 'all' ? `Batch ${item.batch}` : 'Whole class'].filter(Boolean).join(' · ')
            },
            data: { deadlineId: item.id, dueDate, url: '/' },
            webpush: { fcmOptions: { link: 'https://classwork-blue.vercel.app/' } }
          });
          sent += response.successCount;
          const stale = response.responses.flatMap((result, index) => !result.success && ['messaging/registration-token-not-registered', 'messaging/invalid-registration-token'].includes(result.error?.code) ? [group[index]] : []);
          await Promise.all(stale.map((doc) => doc.ref.delete()));
        }
      }
      return res.status(200).json({ dueDate, reminderTime, submissions: submissions.length, sent });
    }

    const token = req.headers.authorization?.replace(/^Bearer\s+/i, '') || '';
    let user;
    try { user = await auth.verifyIdToken(token); }
    catch { return res.status(401).json({ error: 'Please sign in with Google again.' }); }
    if (req.method === 'DELETE') {
      const registrations = await db.collection('reminderTokens').where('uid', '==', user.uid).get();
      const batch = db.batch();
      registrations.docs.forEach((doc) => batch.delete(doc.ref));
      await batch.commit();
      return res.status(200).json({ removed: registrations.size });
    }
    const tokenValue = String(req.body?.token || '');
    if (!tokenValue || tokenValue.length > 4096) return res.status(400).json({ error: 'A valid notification token is required.' });
    const ref = db.collection('reminderTokens').doc(crypto.createHash('sha256').update(`${user.uid}:${tokenValue}`).digest('hex'));
    const profile = await db.collection('users').doc(user.uid).get();
    if (!profile.exists || !['A', 'B', 'C'].includes(profile.data().batch)) return res.status(400).json({ error: 'Save your class batch before enabling reminders.' });
    const reminderTime = String(req.body?.reminderTime || profile.data().reminderTime || '09:00');
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(reminderTime)) return res.status(400).json({ error: 'Choose a valid notification time.' });
    await ref.set({ uid: user.uid, batch: profile.data().batch, token: tokenValue, reminderTime, updatedAt: FieldValue.serverTimestamp() });
    return res.status(200).json({ enabled: true });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: 'Could not update or send reminders.' });
  }
}
