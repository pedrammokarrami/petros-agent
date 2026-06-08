const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '../../data');
const AGENTS_FILE = path.join(DATA_DIR, 'agents.json');
const CONVERSATIONS_FILE = path.join(DATA_DIR, 'conversations.json');

function ensureFiles() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(AGENTS_FILE)) fs.writeFileSync(AGENTS_FILE, '{}');
  if (!fs.existsSync(CONVERSATIONS_FILE)) fs.writeFileSync(CONVERSATIONS_FILE, '{}');
}

function readJSON(file) {
  ensureFiles();
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function writeJSON(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
}

const agents = {
  getAll: () => readJSON(AGENTS_FILE),
  getById: (id) => readJSON(AGENTS_FILE)[id] || null,
  save: (id, data) => {
    const db = readJSON(AGENTS_FILE);
    db[id] = { ...data, updatedAt: new Date().toISOString() };
    writeJSON(AGENTS_FILE, db);
    return db[id];
  },
  delete: (id) => {
    const db = readJSON(AGENTS_FILE);
    delete db[id];
    writeJSON(AGENTS_FILE, db);
  }
};

const conversations = {
  getByAgentId: (agentId) => {
    const db = readJSON(CONVERSATIONS_FILE);
    return db[agentId] || [];
  },
  addMessage: (agentId, sessionId, role, content) => {
    const db = readJSON(CONVERSATIONS_FILE);
    const key = `${agentId}:${sessionId}`;
    if (!db[key]) db[key] = [];
    db[key].push({ role, content, timestamp: new Date().toISOString() });
    // keep last 50 messages per session
    if (db[key].length > 50) db[key] = db[key].slice(-50);
    writeJSON(CONVERSATIONS_FILE, db);
    return db[key];
  },
  getHistory: (agentId, sessionId) => {
    const db = readJSON(CONVERSATIONS_FILE);
    return db[`${agentId}:${sessionId}`] || [];
  },
  clearSession: (agentId, sessionId) => {
    const db = readJSON(CONVERSATIONS_FILE);
    delete db[`${agentId}:${sessionId}`];
    writeJSON(CONVERSATIONS_FILE, db);
  }
};

module.exports = { agents, conversations };
