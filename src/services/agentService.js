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
  'openai/gpt-oss-120b:free',
  'openai/gpt-oss-20b:free',
  'qwen/qwen3-next-80b-a3b-instruct:free',
  'qwen/qwen3-coder:free',
  'nvidia/nemotron-3-ultra-550b-a55b:free',
  'nvidia/nemotron-3-nano-30b-a3b:free',
  'nvidia/nemotron-nano-9b-v2:free',
  'google/gemma-4-26b-a4b-it:free',
  'google/gemma-4-31b-it:free',
  'moonshotai/kimi-k2.6:free',
  'nousresearch/hermes-3-llama-3.1-405b:free',
  'z-ai/glm-4.5-air:free',
  'liquid/lfm-2.5-1.2b-instruct:free',
  'meta-llama/llama-3.2-3b-instruct:free',
];

/**
 * Race all free models — return the first successful response.
 * Staggered start: model[0] starts immediately, model[1] after 2s, etc.
 * This avoids hammering all models at once while still ensuring fast fallback.
 */
async function raceModels(messages, { maxTokens = 1024 } = {}) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let errors = 0;
    const total = FREE_MODELS.length;

    FREE_MODELS.forEach((model, i) => {
      setTimeout(async () => {
        if (settled) return;
        try {
          console.log(`[AI] → ${model.split('/').pop().replace(':free','')}`);
          const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 25000));
          const res = await Promise.race([
            client.chat.completions.create({ model, messages, max_tokens: maxTokens, temperature: 0.7 }),
            timeout
          ]);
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
      }, i * 1000); // stagger: 0s, 1s, 2s, 3s... (faster fallback)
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

module.exports = { chat, buildSystemPrompt, FREE_MODELS, callWithFallback: raceModels, raceModels };
