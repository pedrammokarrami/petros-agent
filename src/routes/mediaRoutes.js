const express = require('express');
const { generateImage, generateAudio, generateVideo, VOICES } = require('../services/mediaService');
const { callWithFallback } = require('../services/agentService');

const router = express.Router();

// POST /api/media/image
router.post('/image', async (req, res) => {
  try {
    const { prompt, width, height, model, enhance, style, language = 'en' } = req.body;
    if (!prompt) return res.status(400).json({ error: 'prompt is required' });

    // اگر prompt فارسی است، اول با AI به انگلیسی ترجمه کن (Pollinations انگلیسی بهتر کار می‌کند)
    let finalPrompt = prompt;
    if (language === 'fa' || /[؀-ۿ]/.test(prompt)) {
      try {
        const translated = await callWithFallback([
          { role: 'system', content: 'Translate the following Persian image description to a detailed English prompt for image generation. Return ONLY the English prompt, nothing else.' },
          { role: 'user', content: prompt }
        ]);
        finalPrompt = translated.text.trim();
      } catch { finalPrompt = prompt; }
    }

    if (style) finalPrompt = `${finalPrompt}, ${style}`;

    const result = await generateImage({ prompt: finalPrompt, width, height, model: model||'turbo', enhance });
    res.json({ success: true, ...result, originalPrompt: prompt });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/media/audio
router.post('/audio', async (req, res) => {
  try {
    const { text, voice, rate, pitch } = req.body;
    if (!text) return res.status(400).json({ error: 'text is required' });
    if (text.length > 3000) return res.status(400).json({ error: 'متن بیش از ۳۰۰۰ کاراکتر است' });

    const result = await generateAudio({ text, voice, rate, pitch });
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/media/video
router.post('/video', async (req, res) => {
  try {
    const { prompt, frames, fps, language } = req.body;
    if (!prompt) return res.status(400).json({ error: 'prompt is required' });

    let finalPrompt = prompt;
    if (language === 'fa' || /[؀-ۿ]/.test(prompt)) {
      try {
        const translated = await callWithFallback([
          { role: 'system', content: 'Translate this Persian video description to English for AI video generation. Return ONLY the English prompt.' },
          { role: 'user', content: prompt }
        ]);
        finalPrompt = translated.text.trim();
      } catch { finalPrompt = prompt; }
    }

    const result = await generateVideo({ prompt: finalPrompt, frames, fps });
    res.json({ success: true, ...result, originalPrompt: prompt });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/media/voices — لیست صداهای موجود
router.get('/voices', (req, res) => {
  res.json({
    success: true,
    voices: Object.entries(VOICES).map(([id, name]) => ({
      id,
      name,
      label: {
        fa_male:   'فارسی — فرید (مرد)',
        fa_female: 'فارسی — دلارا (زن)',
        en_male:   'English — Guy (Male)',
        en_female: 'English — Jenny (Female)',
        en_news:   'English — Aria (News)',
      }[id] || name
    }))
  });
});

module.exports = router;
