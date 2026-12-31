// Label reading with OCR.space (free key). The cellar password is checked and each read
// counts against a daily limit, so strangers cannot use up the key. Secret: OCRSPACE_API_KEY.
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
  if (typeof image !== 'string' || image.length > 600_000) return reply({ error: 'Photo missing or too large' }, 400)

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!)
  const key = Deno.env.get('OCRSPACE_API_KEY')
  if (!key) return reply({ error: 'Label reading is not set up yet' }, 503)
  // checks the password and counts against the daily limit
  const { error } = await db.rpc('use_label_read', { p_id: id, p_password: password })
  if (error) return reply({ error: error.message }, 403)

  // engine 2 copes best with photos and busy backgrounds
  const form = new FormData()
  form.set('base64Image', `data:image/jpeg;base64,${image}`)
  form.set('OCREngine', '2')
  form.set('scale', 'true')
  form.set('detectOrientation', 'true')
  const res = await fetch('https://api.ocr.space/parse/image', { method: 'POST', headers: { apikey: key }, body: form })
    .catch(() => null)
  // OCR.space reports most failures inside a 200 response
  const data = res?.ok ? await res.json().catch(() => null) : null
  if (!data || data.IsErroredOnProcessing) return reply({ error: 'Label reading failed' }, 502)
  return reply({ text: data.ParsedResults?.[0]?.ParsedText ?? '' })
})
