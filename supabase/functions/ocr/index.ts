// Label reading with Google Cloud Vision. The cellar password is checked first,
// so strangers cannot spend your Vision quota. Secret needed: GOOGLE_VISION_API_KEY.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const { id, password, image } = await req.json().catch(() => ({}))
  if (typeof image !== 'string' || image.length > 4_000_000) return reply({ error: 'Photo missing or too large' }, 400)

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!)
  const key = Deno.env.get('GOOGLE_VISION_API_KEY')
  if (!key) return reply({ error: 'Label reading is not set up yet' }, 503)
  // checks the password and counts against the daily limit
  const { error } = await db.rpc('use_label_read', { p_id: id, p_password: password })
  if (error) return reply({ error: error.message }, 403)

  const res = await fetch(`https://vision.googleapis.com/v1/images:annotate?key=${key}`, {
    method: 'POST',
    body: JSON.stringify({ requests: [{ image: { content: image }, features: [{ type: 'TEXT_DETECTION' }] }] }),
  })
  if (!res.ok) return reply({ error: 'Label reading failed' }, 502)
  const data = await res.json()
  return reply({ text: data.responses?.[0]?.fullTextAnnotation?.text ?? '' })
})
