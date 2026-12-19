// Handler for POST /api/contact (called from src/worker.js)
// Env vars (Cloudflare Worker > Settings > Variables and Secrets):
//   RESEND_API_KEY  (secret)  - Resend API key
//   CONTACT_TO      - address that receives messages (your Porkbun mailbox)
//   CONTACT_FROM    - sender on your Resend-verified domain, e.g. "Willy Counseling <noreply@yourdomain.com>"

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json' } });

export async function handleContact(request, env) {
  let data;
  try { data = await request.json(); } catch { return json({ error: 'Bad request' }, 400); }

  // Honeypot: bots fill this hidden field; pretend success.
  if (data.website) return json({ ok: true });

  const name = String(data.name || '').trim().slice(0, 200);
  const email = String(data.email || '').trim().slice(0, 200);
  const phone = String(data.phone || '').trim().slice(0, 50);
  const service = String(data.service || '').trim().slice(0, 100);
  const message = String(data.message || '').trim().slice(0, 5000);

  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json({ error: 'Name and a valid email are required.' }, 400);
  }
  if (!env.RESEND_API_KEY || !env.CONTACT_TO || !env.CONTACT_FROM) {
    return json({ error: 'Server not configured.' }, 500);
  }

  const html = `
    <h2>New contact form message</h2>
    <p><b>Name:</b> ${esc(name)}</p>
    <p><b>Email:</b> ${esc(email)}</p>
    <p><b>Phone:</b> ${esc(phone) || '—'}</p>
    <p><b>Interested in:</b> ${esc(service) || '—'}</p>
    <p><b>Message:</b><br>${esc(message).replace(/\n/g, '<br>')}</p>`;

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: env.CONTACT_FROM,
      to: [env.CONTACT_TO],
      reply_to: email,
      subject: `New inquiry from ${name}`,
      html,
    }),
  });

  if (!res.ok) return json({ error: 'Could not send message.' }, 502);
  return json({ ok: true });
}
