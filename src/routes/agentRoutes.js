const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { agents, conversations } = require('../storage/db');
const { chat, buildSystemPrompt } = require('../services/agentService');

const router = express.Router();

// POST /api/agents - Create a new business agent
router.post('/', (req, res) => {
  try {
    const {
      businessName,
      businessType,
      description,
      language,
      tone,
      capabilities,
      contactInfo,
      customInstructions
    } = req.body;

    if (!businessName || !businessType || !description) {
      return res.status(400).json({
        error: 'فیلدهای الزامی: businessName, businessType, description'
      });
    }

    const id = uuidv4();
    const agentData = {
      id,
      businessName,
      businessType,
      description,
      language: language || 'fa',
      tone: tone || 'professional',
      capabilities: capabilities || [],
      contactInfo: contactInfo || {},
      customInstructions: customInstructions || '',
      createdAt: new Date().toISOString()
    };

    agents.save(id, agentData);

    res.status(201).json({
      success: true,
      agent: agentData,
      endpoints: {
        chat: `POST /api/agents/${id}/chat`,
        info: `GET /api/agents/${id}`,
        update: `PUT /api/agents/${id}`,
        delete: `DELETE /api/agents/${id}`,
        history: `GET /api/agents/${id}/history/:sessionId`
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/agents - List all agents
router.get('/', (req, res) => {
  const all = agents.getAll();
  res.json({
    success: true,
    count: Object.keys(all).length,
    agents: Object.values(all)
  });
});

// GET /api/agents/:id - Get agent details
router.get('/:id', (req, res) => {
  const agent = agents.getById(req.params.id);
  if (!agent) return res.status(404).json({ error: 'Agent not found' });
  res.json({ success: true, agent });
});

// PUT /api/agents/:id - Update agent config
router.put('/:id', (req, res) => {
  const existing = agents.getById(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Agent not found' });

  const updated = agents.save(req.params.id, { ...existing, ...req.body, id: req.params.id });
  res.json({ success: true, agent: updated });
});

// DELETE /api/agents/:id - Delete an agent
router.delete('/:id', (req, res) => {
  const existing = agents.getById(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Agent not found' });

  agents.delete(req.params.id);
  res.json({ success: true, message: 'Agent deleted' });
});

// POST /api/agents/:id/chat - Chat with an agent
router.post('/:id/chat', async (req, res) => {
  try {
    const { message, sessionId } = req.body;
    if (!message) return res.status(400).json({ error: 'message is required' });

    const sid = sessionId || uuidv4();
    const result = await chat(req.params.id, sid, message);

    res.json({ success: true, ...result });
  } catch (err) {
    if (err.message.includes('not found')) {
      return res.status(404).json({ error: err.message });
    }
    res.status(500).json({ error: err.message });
  }
});

// GET /api/agents/:id/history/:sessionId - Get conversation history
router.get('/:id/history/:sessionId', (req, res) => {
  const agent = agents.getById(req.params.id);
  if (!agent) return res.status(404).json({ error: 'Agent not found' });

  const history = conversations.getHistory(req.params.id, req.params.sessionId);
  res.json({ success: true, agentId: req.params.id, sessionId: req.params.sessionId, history });
});

// DELETE /api/agents/:id/history/:sessionId - Clear session
router.delete('/:id/history/:sessionId', (req, res) => {
  conversations.clearSession(req.params.id, req.params.sessionId);
  res.json({ success: true, message: 'Session cleared' });
});

// POST /api/agents/:id/task - Execute a specific task
router.post('/:id/task', async (req, res) => {
  try {
    const { taskName, taskLabel, params = {}, sessionId } = req.body;
    if (!taskName) return res.status(400).json({ error: 'taskName is required' });

    const agent = agents.getById(req.params.id);
    if (!agent) return res.status(404).json({ error: 'Agent not found' });

    const sid = sessionId || uuidv4();

    // Build a task-specific prompt
    const paramText = Object.entries(params)
      .filter(([, v]) => v)
      .map(([k, v]) => `${k}: ${v}`)
      .join('\n');

    const taskPrompt = paramText
      ? `کاربر درخواست "${taskLabel || taskName}" دارد.\nاطلاعات وارد شده:\n${paramText}\n\nلطفاً این درخواست را کامل و مفید پردازش کن.`
      : `کاربر روی "${taskLabel || taskName}" کلیک کرد. این وظیفه را کامل، واضح و مفید انجام بده.`;

    const result = await chat(req.params.id, sid, taskPrompt);

    res.json({
      success: true,
      taskName,
      taskLabel,
      params,
      result: result.message,
      sessionId: sid,
      model: result.model
    });
  } catch (err) {
    if (err.message.includes('not found')) return res.status(404).json({ error: err.message });
    res.status(500).json({ error: err.message });
  }
});

// GET /api/agents/:id/prompt - Preview system prompt
router.get('/:id/prompt', (req, res) => {
  const agent = agents.getById(req.params.id);
  if (!agent) return res.status(404).json({ error: 'Agent not found' });

  res.json({ success: true, systemPrompt: buildSystemPrompt(agent) });
});

module.exports = router;
