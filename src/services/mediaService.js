const https = require('https');
const http  = require('http');
const fs    = require('fs');
const path  = require('path');
const { v4: uuidv4 } = require('uuid');
const { MsEdgeTTS, OUTPUT_FORMAT } = require('msedge-tts');

const MEDIA_DIR = path.join(__dirname, '../../public/media');
if (!fs.existsSync(MEDIA_DIR)) fs.mkdirSync(MEDIA_DIR, { recursive: true });

/* ─────────────────────────────────────────
   IMAGE  — Procedural SVG art (instant, no API needed)
   تولید SVG هنری مبتنی بر کلیدواژه‌های prompt
───────────────────────────────────────── */
function promptToColors(prompt) {
  const p = prompt.toLowerCase();
  if (/sunset|sunrise|دریا|غروب|طلوع|orange|gold/.test(p))   return ['#ff6b35','#f7c59f','#e8a87c','#ffd700','#ff4500'];
  if (/ocean|sea|water|آب|دریا|blue/.test(p))                return ['#0077be','#00a8cc','#87ceeb','#1e90ff','#4169e1'];
  if (/forest|tree|garden|جنگل|باغ|گل|flower|green/.test(p)) return ['#228b22','#32cd32','#7cfc00','#00ff7f','#2e8b57'];
  if (/night|star|moon|شب|ستاره|ماه|dark/.test(p))           return ['#191970','#000080','#4b0082','#6a0dad','#0d0d2b'];
  if (/fire|flame|red|hot|آتش|قرمز/.test(p))                 return ['#ff0000','#ff4500','#dc143c','#ff6347','#b22222'];
  if (/snow|ice|winter|برف|زمستان|white/.test(p))            return ['#b0e0e6','#e0ffff','#f0f8ff','#87ceeb','#add8e6'];
  if (/desert|sand|بیابان|شن|earth|brown/.test(p))           return ['#c2b280','#d2b48c','#deb887','#f4a460','#8b4513'];
  // default — colorful abstract
  const hash = [...prompt].reduce((a, c) => a + c.charCodeAt(0), 0);
  const hue = hash % 360;
  return [`hsl(${hue},80%,50%)`,`hsl(${(hue+60)%360},70%,60%)`,`hsl(${(hue+120)%360},75%,55%)`,`hsl(${(hue+180)%360},65%,45%)`,`hsl(${(hue+240)%360},80%,40%)`];
}

function generateProceduralSVG(prompt, width, height) {
  const colors = promptToColors(prompt);
  const [c1,c2,c3,c4,c5] = colors;
  const seed = [...prompt].reduce((a,c)=>a+c.charCodeAt(0),0);
  const rnd = (n, s=0) => ((seed * (n+1) * 2654435761 + s) >>> 0) % 100;

  const circles = Array.from({length: 8}, (_,i) => {
    const cx = Math.round((rnd(i,1) / 100) * width);
    const cy = Math.round((rnd(i,2) / 100) * height);
    const r  = Math.round(30 + (rnd(i,3) / 100) * (Math.min(width,height)/3));
    const col = colors[i % colors.length];
    const op  = 0.3 + (rnd(i,4) / 100) * 0.5;
    return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${col}" opacity="${op.toFixed(2)}"/>`;
  }).join('\n  ');

  const waves = Array.from({length:4}, (_,i) => {
    const y = Math.round((height * 0.3) + (i * height * 0.15));
    const amp = 20 + rnd(i,5) / 2;
    const freq = 2 + (i % 3);
    const points = Array.from({length:20}, (_,j) => {
      const x = Math.round((j / 19) * width);
      const yy = Math.round(y + Math.sin((j/19)*Math.PI*freq + rnd(i,6)/20) * amp);
      return `${x},${yy}`;
    }).join(' ');
    return `<polyline points="${points}" fill="none" stroke="${colors[i%5]}" stroke-width="${2+i}" opacity="0.4"/>`;
  }).join('\n  ');

  const stars = Array.from({length:12}, (_,i) => {
    const x = Math.round((rnd(i,7)/100)*width);
    const y = Math.round((rnd(i,8)/100)*height);
    const s = 2 + rnd(i,9)%6;
    return `<polygon points="${x},${y-s} ${x+s*0.6},${y+s*0.4} ${x-s*0.6},${y+s*0.4}" fill="${colors[i%5]}" opacity="0.7"/>`;
  }).join('\n  ');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <radialGradient id="bg" cx="50%" cy="40%" r="70%">
      <stop offset="0%" stop-color="${c1}"/>
      <stop offset="50%" stop-color="${c2}"/>
      <stop offset="100%" stop-color="${c3}"/>
    </radialGradient>
    <filter id="blur"><feGaussianBlur stdDeviation="8"/></filter>
  </defs>
  <rect width="${width}" height="${height}" fill="url(#bg)"/>
  <g filter="url(#blur)">
  ${circles}
  </g>
  ${waves}
  ${stars}
  <text x="${width/2}" y="${height-20}" text-anchor="middle" font-family="Arial,sans-serif" font-size="11" fill="white" opacity="0.6">${prompt.slice(0,60)}</text>
</svg>`;
}

async function generateImage({ prompt, width = 512, height = 512 }) {
  const HF_KEY    = process.env.HF_API_KEY;
  const OR_KEY    = process.env.OPENROUTER_API_KEY;

  // ── روش ۱: OpenRouter Gemini Flash Image (سریع، ارزان، بدون نیاز به key جدید) ──
  if (OR_KEY) {
    try {
      console.log('[IMG] OpenRouter gemini-2.5-flash-image...');
      const res = await new Promise((resolve, reject) => {
        const body = JSON.stringify({
          model: 'google/gemini-2.5-flash-image',
          messages: [{ role: 'user', content: `Generate a high quality image: ${prompt}` }]
        });
        const req = https.request({
          hostname: 'openrouter.ai', path: '/api/v1/chat/completions', method: 'POST',
          headers: { 'Authorization': `Bearer ${OR_KEY}`, 'Content-Type': 'application/json',
                     'HTTP-Referer': 'http://localhost:3001', 'X-Title': 'Petros Agent' }
        }, r => {
          let d = ''; r.on('data', c => d += c);
          r.on('end', () => {
            try { resolve(JSON.parse(d)); }
            catch { reject(new Error('JSON parse failed')); }
          });
        });
        req.on('error', reject);
        req.setTimeout(25000, () => { req.destroy(); reject(new Error('timeout')); });
        req.write(body); req.end();
      });

      if (res.error) throw new Error(res.error.message || JSON.stringify(res.error));
      const msg = res.choices?.[0]?.message;
      const images = msg?.images;
      if (!images?.length) throw new Error('no images in response');

      const imgUrl = images[0]?.image_url?.url || '';
      if (!imgUrl.startsWith('data:image')) throw new Error('unexpected image format');

      const base64 = imgUrl.replace(/^data:image\/\w+;base64,/, '');
      const ext = imgUrl.match(/data:image\/(\w+)/)?.[1] || 'png';
      const filename = `img_${uuidv4()}.${ext}`;
      fs.writeFileSync(path.join(MEDIA_DIR, filename), Buffer.from(base64, 'base64'));
      console.log('[IMG] OpenRouter image OK');
      return { type: 'image', url: `/media/${filename}`, prompt, model: 'gemini-2.5-flash-image', width, height, format: ext };
    } catch (e) {
      console.log('[IMG] OpenRouter failed:', e.message?.slice(0, 80));
    }
  }

  // ── روش ۲: HuggingFace FLUX.1-schnell (بهترین کیفیت) ─────────────────
  if (HF_KEY) {
    try {
      console.log('[IMG] HuggingFace FLUX.1-schnell...');
      const buf = await hfInference(
        'black-forest-labs/FLUX.1-schnell',
        JSON.stringify({ inputs: prompt, parameters: { width, height, num_inference_steps: 4 } }),
        HF_KEY
      );
      const filename = `img_${uuidv4()}.jpg`;
      fs.writeFileSync(path.join(MEDIA_DIR, filename), buf);
      return { type: 'image', url: `/media/${filename}`, prompt, model: 'FLUX.1-schnell', width, height, format: 'jpg' };
    } catch (e) {
      console.log('[IMG] HF FLUX failed:', e.message?.slice(0, 60));
    }
    try {
      console.log('[IMG] HuggingFace SDXL fallback...');
      const buf = await hfInference(
        'stabilityai/stable-diffusion-xl-base-1.0',
        JSON.stringify({ inputs: prompt }),
        HF_KEY
      );
      const filename = `img_${uuidv4()}.jpg`;
      fs.writeFileSync(path.join(MEDIA_DIR, filename), buf);
      return { type: 'image', url: `/media/${filename}`, prompt, model: 'SDXL', width, height, format: 'jpg' };
    } catch (e) {
      console.log('[IMG] HF SDXL failed:', e.message?.slice(0, 60));
    }
  }

  // ── روش ۲: Stable Horde (رایگان، بدون API key) ───────────────────────
  try {
    console.log('[IMG] Stable Horde (free, no key)...');
    const buf = await stableHordeGenerate(prompt, width, height);
    const filename = `img_${uuidv4()}.jpg`;
    fs.writeFileSync(path.join(MEDIA_DIR, filename), buf);
    return { type: 'image', url: `/media/${filename}`, prompt, model: 'stable-horde/Deliberate', width, height, format: 'jpg' };
  } catch (e) {
    console.log('[IMG] Stable Horde failed:', e.message?.slice(0, 60));
  }

  // ── روش ۳: SVG از AI (fallback نهایی) ────────────────────────────────
  try {
    const { callWithFallback } = require('./agentService');
    let engPrompt = prompt;
    if (/[؀-ۿ]/.test(prompt)) {
      try {
        const tr = await callWithFallback([
          { role: 'system', content: 'Translate Persian to English for image generation. Return ONLY English.' },
          { role: 'user', content: prompt }
        ], { maxTokens: 80 });
        engPrompt = tr.text.trim();
      } catch {}
    }
    const result = await callWithFallback([
      { role: 'system', content: 'You are an SVG artist. Return ONLY valid SVG code. No markdown, no explanation.' },
      { role: 'user', content: `Draw a detailed SVG (${width}x${height}) of: "${engPrompt}". Return only the <svg> element.` }
    ], { maxTokens: 2048 });
    let raw = result.text.trim().replace(/^```(?:svg|xml)?\s*/i,'').replace(/\s*```\s*$/,'').trim();
    const m = raw.match(/<svg[\s\S]*<\/svg>/i);
    if (m) {
      let svg = m[0];
      if (!svg.match(/\bwidth=/)) svg = svg.replace('<svg', `<svg width="${width}" height="${height}"`);
      const filename = `img_${uuidv4()}.svg`;
      fs.writeFileSync(path.join(MEDIA_DIR, filename), svg, 'utf8');
      return { type: 'image', url: `/media/${filename}`, prompt, model: `ai-svg/${result.model.split('/').pop()}`, width, height, format: 'svg' };
    }
  } catch (e) {
    console.log('[IMG] AI-SVG failed:', e.message?.slice(0, 60));
  }

  // ── روش ۴: procedural (آخرین راه) ───────────────────────────────────
  const svg = generateProceduralSVG(prompt, width, height);
  const filename = `img_${uuidv4()}.svg`;
  fs.writeFileSync(path.join(MEDIA_DIR, filename), svg, 'utf8');
  return { type: 'image', url: `/media/${filename}`, prompt, model: 'procedural-svg', width, height, format: 'svg' };
}

/* ─────────────────────────────────────────
   AUDIO  — Microsoft Edge TTS (free)
   صداهای فارسی و انگلیسی
───────────────────────────────────────── */
const VOICES = {
  fa_male:    'fa-IR-FaridNeural',
  fa_female:  'fa-IR-DilaraNeural',
  en_male:    'en-US-GuyNeural',
  en_female:  'en-US-JennyNeural',
  en_news:    'en-US-AriaNeural',
};

async function generateAudio({ text, voice = 'fa_female', rate = '+0%', pitch = '+0Hz' }) {
  const voiceName = VOICES[voice] || VOICES.fa_female;
  const filename  = `audio_${uuidv4()}.mp3`;
  const filepath  = path.join(MEDIA_DIR, filename);

  const tts = new MsEdgeTTS();
  await tts.setMetadata(voiceName, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);

  const { audioStream } = tts.toStream(text);
  await new Promise((resolve, reject) => {
    const ws = fs.createWriteStream(filepath);
    audioStream.on('data', chunk => ws.write(chunk));
    audioStream.on('end', () => { ws.end(); resolve(); });
    audioStream.on('error', reject);
    ws.on('error', reject);
  });

  return {
    type:  'audio',
    url:   `/media/${filename}`,
    text:  text.slice(0, 100),
    voice: voiceName,
    model: 'microsoft-edge-tts'
  };
}

/* ─────────────────────────────────────────
   VIDEO  — HuggingFace free inference
   (zeroscope-v2-xl text-to-video)
───────────────────────────────────────── */
async function generateVideo({ prompt, frames = 24, fps = 8 }) {
  const HF_KEY = process.env.HF_API_KEY;

  // اگر HuggingFace key نداشت، با AI-SVG چند تصویر کادربندی بساز
  if (!HF_KEY) {
    const images = [];
    const scenes = [
      `${prompt}, establishing wide shot, cinematic`,
      `${prompt}, medium close-up shot`,
      `${prompt}, dramatic action scene`,
      `${prompt}, final frame, resolution`,
    ];
    for (const scene of scenes) {
      const img = await generateImage({ prompt: scene, width: 512, height: 288 });
      images.push(img.url);
    }
    return {
      type:    'video_frames',
      frames:  images,
      prompt,
      model:   'ai-svg/storyboard',
      note:    'استوری‌بورد SVG — برای ویدیو واقعی HF_API_KEY را در .env تنظیم کنید'
    };
  }

  // HuggingFace zeroscope
  const body = JSON.stringify({ inputs: prompt, parameters: { num_frames: frames } });
  const data = await hfInference('ali-vilab/text-to-video-ms-1.7b', body, HF_KEY);

  const filename = `video_${uuidv4()}.mp4`;
  fs.writeFileSync(path.join(MEDIA_DIR, filename), data);

  return {
    type:  'video',
    url:   `/media/${filename}`,
    prompt,
    model: 'huggingface/text-to-video'
  };
}

/* ─────────────────────────────────────────
   STABLE HORDE — رایگان، بدون API key
   poll تا تصویر آماده بشه (max 90s)
───────────────────────────────────────── */
function stableHordeGenerate(prompt, width = 512, height = 512) {
  return new Promise(async (resolve, reject) => {
    try {
      // مطمئن بشیم width/height مضرب ۶۴ هستن
      const w = Math.round(width / 64) * 64 || 512;
      const h = Math.round(height / 64) * 64 || 512;

      // ارسال درخواست
      const submitBody = JSON.stringify({
        prompt,
        params: { width: w, height: h, steps: 20, cfg_scale: 7, n: 1, sampler_name: 'k_euler' },
        models: ['Deliberate'],
        r2: false,
      });
      const submitRes = await new Promise((res2, rej2) => {
        const req = https.request({
          hostname: 'stablehorde.net', path: '/api/v2/generate/async', method: 'POST',
          headers: { 'Content-Type': 'application/json', apikey: process.env.HORDE_API_KEY || '0000000000' }
        }, r => { let d=''; r.on('data',c=>d+=c); r.on('end',()=>res2(JSON.parse(d))); });
        req.on('error', rej2);
        req.write(submitBody); req.end();
      });

      const jobId = submitRes.id;
      if (!jobId) throw new Error('No job ID from Stable Horde: ' + JSON.stringify(submitRes));
      console.log('[HORDE] job', jobId, 'submitted');

      // poll با check endpoint (سبک), بعد status endpoint برای دریافت تصویر
      // max 60 poll × 3s = 180s (3 min) timeout
      let attempts = 0;
      const poll = setInterval(async () => {
        attempts++;
        if (attempts > 60) { clearInterval(poll); return reject(new Error('Stable Horde queue too long (>3min)')); }
        try {
          // check endpoint: {done, wait_time, queue_position, ...}
          const check = await new Promise((rs, rj) => {
            https.get(`https://stablehorde.net/api/v2/generate/check/${jobId}`, r => {
              let d=''; r.on('data',c=>d+=c); r.on('end',()=>rs(JSON.parse(d)));
            }).on('error', rj);
          });
          if (!check.done) {
            const wait = check.wait_time ?? '?';
            const pos  = check.queue_position ?? '?';
            console.log(`[HORDE] waiting... ${wait}s queue#${pos}`);
            return;
          }
          clearInterval(poll);
          // status endpoint: {generations: [{img, ...}]}
          const statusRes = await new Promise((rs, rj) => {
            https.get(`https://stablehorde.net/api/v2/generate/status/${jobId}`, r => {
              let d=''; r.on('data',c=>d+=c); r.on('end',()=>rs(JSON.parse(d)));
            }).on('error', rj);
          });
          const gen = statusRes.generations?.[0];
          if (!gen) return reject(new Error('No generation in response'));
          const imgSrc = gen.img;
          if (imgSrc.startsWith('http')) {
            const imgBuf = await new Promise((rr, rx) => {
              https.get(imgSrc, r => { const c=[]; r.on('data',x=>c.push(x)); r.on('end',()=>rr(Buffer.concat(c))); }).on('error',rx);
            });
            resolve(imgBuf);
          } else {
            resolve(Buffer.from(imgSrc, 'base64'));
          }
        } catch (err) { console.log('[HORDE] poll error:', err.message); }
      }, 3000);

    } catch (e) { reject(e); }
  });
}

/* ─────────────────────────────────────────
   HELPERS
───────────────────────────────────────── */
function downloadFile(url, dest) {
  return new Promise((resolve, reject) => {
    const proto = url.startsWith('https') ? https : http;
    const file  = fs.createWriteStream(dest);
    proto.get(url, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        file.close(() => downloadFile(res.headers.location, dest).then(resolve).catch(reject));
        return;
      }
      if (res.statusCode !== 200) {
        reject(new Error(`HTTP ${res.statusCode} from image service`));
        return;
      }
      res.pipe(file);
      file.on('finish', () => file.close(resolve));
    }).on('error', err => { fs.unlink(dest, () => {}); reject(err); });
  });
}

function hfInference(model, body, key) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: 'api-inference.huggingface.co',
      path:     `/models/${model}`,
      method:   'POST',
      headers:  { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
    };
    const req = https.request(options, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        if (res.statusCode !== 200) reject(new Error(`HF ${res.statusCode}: ${buf.toString().slice(0,200)}`));
        else resolve(buf);
      });
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

module.exports = { generateImage, generateAudio, generateVideo, VOICES };
