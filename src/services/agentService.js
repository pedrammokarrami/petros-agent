const OpenAI = require('openai');
const { agents, conversations } = require('../storage/db');

const client = new OpenAI({
  apiKey: process.env.OPENROUTER_API_KEY,
  baseURL: 'https://openrouter.ai/api/v1',
  defaultHeaders: {
    'HTTP-Referer': 'http://localhost:3001',
    'X-Title': 'Petros Agent Service'
  }
});

const FREE_MODELS = [
  'meta-llama/llama-3.3-70b-instruct:free',
  'google/gemma-4-31b-it:free',
  'qwen/qwen3-next-80b-a3b-instruct:free',
  'openai/gpt-oss-120b:free',
  'moonshotai/kimi-k2.6:free',
  'nvidia/nemotron-3-super-120b-a12b:free'
];

/**
 * Race all free models — return the first successful response.
 * Staggered start: model[0] starts immediately, model[1] after 2s, etc.
 * This avoids hammering all models at once while still ensuring fast fallback.
 */
async function raceModels(messages) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let errors = 0;
    const total = FREE_MODELS.length;

    FREE_MODELS.forEach((model, i) => {
      setTimeout(async () => {
        if (settled) return;
        try {
          console.log(`[AI] → ${model.split('/').pop().replace(':free','')}`);
          const res = await client.chat.completions.create({
            model,
            messages,
            max_tokens: 1024,
            temperature: 0.7
          });
          const text = res.choices?.[0]?.message?.content;
          if (!text) throw new Error('empty response');
          if (settled) return;
          settled = true;
          console.log(`[AI] ✓ winner: ${model.split('/').pop().replace(':free','')}`);
          resolve({ text, model });
        } catch (err) {
          errors++;
          console.log(`[AI] ✗ ${model.split('/').pop().replace(':free','')} — ${err.message?.slice(0,60)}`);
          if (!settled && errors === total) {
            reject(new Error('همه مدل‌ها در دسترس نیستند. چند ثانیه صبر کنید.'));
          }
        }
      }, i * 2000); // stagger: 0s, 2s, 4s, 6s, 8s, 10s
    });
  });
}

function buildSystemPrompt(agentConfig) {
  const {
    businessName, businessType, description,
    language = 'fa', tone = 'professional',
    capabilities = [], contactInfo = {}, customInstructions = ''
  } = agentConfig;

  const toneMap = {
    professional: 'حرفه‌ای و رسمی',
    friendly:     'دوستانه و صمیمی',
    formal:       'رسمی و دقیق',
    casual:       'غیررسمی و راحت'
  };

  return `تو دستیار هوشمند "${businessName}" هستی.
${language === 'fa' ? 'همیشه به فارسی پاسخ بده.' : 'Always respond in English.'}

نوع: ${businessType} | لحن: ${toneMap[tone] || tone}
درباره ما: ${description}
${capabilities.length ? `\nقابلیت‌ها:\n${capabilities.map(c => `- ${c}`).join('\n')}` : ''}
${contactInfo.phone   ? `\n📞 ${contactInfo.phone}`   : ''}
${contactInfo.email   ? `\n📧 ${contactInfo.email}`   : ''}
${contactInfo.address ? `\n📍 ${contactInfo.address}` : ''}
${customInstructions  ? `\nدستور اضافی: ${customInstructions}` : ''}

قانون: پاسخ کوتاه، مفید و مرتبط با کسب‌وکار باش.`.trim();
}

async function chat(agentId, sessionId, userMessage) {
  const agent = agents.getById(agentId);
  if (!agent) throw new Error(`Agent ${agentId} not found`);

  conversations.addMessage(agentId, sessionId, 'user', userMessage);

  const history = conversations.getHistory(agentId, sessionId);
  const messages = [
    { role: 'system', content: buildSystemPrompt(agent) },
    ...history.slice(-20).map(m => ({ role: m.role, content: m.content }))
  ];

  const { text, model } = await raceModels(messages);

  conversations.addMessage(agentId, sessionId, 'assistant', text);
  return { message: text, sessionId, agentId, model };
}

module.exports = { chat, buildSystemPrompt, FREE_MODELS };
