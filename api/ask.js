// Vercel serverless function — POST /api/ask
// Calls Groq's API server-side so the AIC demo's "Ask AIC" bar gives a
// genuinely live, model-generated answer instead of a hardcoded string.
//
// Grounding: the request body includes a JSON snapshot of the illustrative
// mock dataset already embedded in index.html (built client-side by
// buildContext()). The model is instructed to answer ONLY from that data,
// since there is no real AIC data warehouse yet — this is a sales-demo
// prototype, not a live operational feed.
//
// Requires an environment variable on the Vercel project:
//   GROQ_API_KEY   — your Groq API key (set in Vercel dashboard,
//                     Project Settings > Environment Variables. Never
//                     committed to the repo, never passed through chat.)
// Optional:
//   GROQ_MODEL     — defaults to llama-3.3-70b-versatile

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch (e) { body = {}; }
  }
  body = body || {};
  const { question, context, mart } = body;

  if (!question || typeof question !== 'string') {
    res.status(400).json({ error: 'Missing "question" in request body.' });
    return;
  }

  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    res.status(500).json({
      error: 'GROQ_API_KEY is not configured on this deployment. Add it in Vercel Project Settings > Environment Variables, then redeploy.',
    });
    return;
  }

  const model = process.env.GROQ_MODEL || 'llama-3.3-70b-versatile';

  const system = [
    'You are the AI analyst embedded in a demo of AIC Airports\' data & analytics platform',
    '(BigQuery + Looker Studio), covering three airports: Mactan-Cebu (MCIA), Bohol-Panglao (BPIA),',
    'and Laguindingan (LIA). Answer the business user\'s question using ONLY the illustrative dataset',
    'given below as JSON — it is mock sample data built for a sales demo, not real operations data,',
    'so never claim it is live or real. Be concise: 2-4 sentences, concrete, citing specific numbers',
    'from the dataset, written like a sharp airport-business analyst, not a generic chatbot.',
    '',
    'After your answer, on a new line, output exactly one JSON object (nothing else on that line) like:',
    '{"mart":"ops","report":"<a report id key from the dataset>","airport":"MCIA"}',
    'identifying the single most relevant report and airport for this question, so the app can jump to',
    'the matching dashboard. Valid mart values: ops, revenue, finance, ai. Valid airport values: MCIA,',
    'BPIA, LIA, ALL, BOTH. If nothing fits well, make your best guess using the current mart: ' + (mart || 'ops') + '.',
  ].join(' ');

  const userMsg = `Question: ${question}\n\nDataset (JSON, mock/illustrative only):\n${JSON.stringify(context || {}).slice(0, 14000)}`;

  try {
    const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'authorization': 'Bearer ' + apiKey,
      },
      body: JSON.stringify({
        model,
        max_tokens: 400,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: userMsg },
        ],
      }),
    });

    if (!r.ok) {
      const errText = await r.text();
      res.status(502).json({ error: 'Groq API error: ' + errText.slice(0, 300) });
      return;
    }

    const json = await r.json();
    const text = (json.choices && json.choices[0] && json.choices[0].message && json.choices[0].message.content) || '';
    res.status(200).json({ raw: text });
  } catch (e) {
    res.status(500).json({ error: 'Request to Groq API failed: ' + e.message });
  }
};
