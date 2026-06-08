require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');

const agentRoutes = require('./routes/agentRoutes');
const mediaRoutes = require('./routes/mediaRoutes');
const { FREE_MODELS } = require('./services/agentService');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

// API Routes
app.use('/api/agents', agentRoutes);
app.use('/api/media',  mediaRoutes);

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'Petros Agent Service',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
    provider: 'OpenRouter',
    apiKeySet: !!process.env.OPENROUTER_API_KEY,
    models: FREE_MODELS
  });
});

// API Docs
app.get('/api/docs', (req, res) => {
  res.json({
    service: 'Petros Agent Service API',
    version: '1.0.0',
    endpoints: {
      'POST /api/agents': {
        description: 'ساخت ایجنت جدید برای یک کسب‌وکار',
        body: {
          businessName: 'string (required) - نام کسب‌وکار',
          businessType: 'string (required) - نوع کسب‌وکار (restaurant/store/clinic/...)',
          description: 'string (required) - توضیحات کسب‌وکار',
          language: 'string - زبان پاسخ (fa/en) default: fa',
          tone: 'string - لحن (professional/friendly/formal/casual) default: professional',
          capabilities: 'array - قابلیت‌ها',
          contactInfo: 'object - {phone, email, address, website}',
          customInstructions: 'string - دستورالعمل اضافی'
        }
      },
      'GET /api/agents': 'لیست همه ایجنت‌ها',
      'GET /api/agents/:id': 'دریافت اطلاعات ایجنت',
      'PUT /api/agents/:id': 'بروزرسانی ایجنت',
      'DELETE /api/agents/:id': 'حذف ایجنت',
      'POST /api/agents/:id/chat': {
        description: 'ارسال پیام به ایجنت',
        body: {
          message: 'string (required)',
          sessionId: 'string (optional) - برای حفظ تاریخچه مکالمه'
        }
      },
      'GET /api/agents/:id/history/:sessionId': 'تاریخچه مکالمه',
      'DELETE /api/agents/:id/history/:sessionId': 'پاک کردن مکالمه',
      'GET /api/agents/:id/prompt': 'مشاهده system prompt ایجنت'
    }
  });
});

app.listen(PORT, () => {
  console.log(`\n🚀 Petros Agent Service running on http://localhost:${PORT}`);
  console.log(`📚 API Docs: http://localhost:${PORT}/api/docs`);
  console.log(`🧪 Test UI:  http://localhost:${PORT}`);
  console.log(`\n${process.env.OPENROUTER_API_KEY ? '✅ OpenRouter API Key: SET' : '⚠️  OpenRouter API Key: NOT SET'}`);
  console.log(`🤖 Primary model: ${FREE_MODELS[0]}\n`);
});
