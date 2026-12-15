const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const { MsEdgeTTS, OUTPUT_FORMAT } = require('msedge-tts');

dotenv.config();
const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' }));

if (!process.env.GEMINI_API_KEY) {
  console.warn('Warning: GEMINI_API_KEY is not set in environment variables.');
}

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || '');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function generateScenesWithRetry(prompt) {
  const modelsToTry = ['gemini-2.5-flash', 'gemini-2.5-flash-lite'];
  let lastError;

  for (const modelName of modelsToTry) {
    const model = genAI.getGenerativeModel({ model: modelName });
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const result = await model.generateContent(prompt);
        const text = result?.response?.text?.();
        if (!text) throw new Error('Empty response from Gemini model');
        return text;
      } catch (err) {
        lastError = err;
        const msg = String(err?.message || '');
        const isTransient =
          msg.includes('503') ||
          msg.includes('429') ||
          msg.toLowerCase().includes('overloaded') ||
          msg.toLowerCase().includes('unavailable');
        if (!isTransient || attempt === 3) break;
        await sleep(800 * attempt);
      }
    }
  }
  throw lastError;
}

function parseScenesJson(rawText, fallbackScript) {
  let cleaned = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();

  const startIdx = cleaned.indexOf('[');
  const endIdx = cleaned.lastIndexOf(']');
  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    cleaned = cleaned.slice(startIdx, endIdx + 1);
  }

  try {
    const parsed = JSON.parse(cleaned);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed
        .map((item, i) => ({
          englishCaption: String(item.englishCaption || '').trim() || `Part ${i + 1} overview.`,
          visualTitle: String(item.visualTitle || 'Cloud DevOps Concept').trim()
        }))
        .filter((s) => s.englishCaption.length > 0);
    }
  } catch (_) {
    // Fallback below if model returned non-JSON text
  }

  const chunks = fallbackScript
    .split(/[.!?\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  return (chunks.length ? chunks : [fallbackScript]).map((text, idx) => ({
    englishCaption: text,
    visualTitle: `Module Segment ${idx + 1}`
  }));
}

app.get('/', (req, res) => {
  res.json({ status: 'Novara SkillTech Video Backend Running', version: '2.1.0' });
});

app.post('/api/prepare-scenes', async (req, res) => {
  try {
    const { script, theme } = req.body || {};
    if (!script || !String(script).trim()) {
      return res.status(400).json({ success: false, error: 'Script is required' });
    }

    const prompt = `
You are an educational video producer for Novara SkillTech (Cloud DevOps & Tech training).
Convert the following Tamil, Tanglish, or English voiceover script into sequential video scenes.

CRITICAL RULES:
1. "englishCaption" MUST be in clear, natural, grammatically accurate ENGLISH ONLY (even if the input is Tamil or Tanglish). Never include Tamil script in englishCaption.
2. Break the script into natural 1-to-2 sentence chunks so visuals change frequently and dynamically.
3. For each chunk, provide a short "visualTitle" (3 to 5 words in English) representing the technical concept on screen.
4. Return ONLY valid JSON array format with no markdown backticks.

Format:
[
  { "englishCaption": "Welcome to Day 1 of our 30-day Cloud DevOps program.", "visualTitle": "30-Day Cloud DevOps" },
  { "englishCaption": "Today we will explore how Linux servers handle cloud workloads.", "visualTitle": "Linux Cloud Architecture" }
]

Theme: ${theme || 'devops'}
Input Script:
${script}
`;

    const rawText = await generateScenesWithRetry(prompt);
    const scenes = parseScenesJson(rawText, String(script));
    return res.json({ success: true, scenes });
  } catch (error) {
    console.error('Scene Error:', error);
    return res.status(500).json({
      success: false,
      error: error?.message || 'Failed to prepare scenes'
    });
  }
});

app.post('/api/generate-tts', async (req, res) => {
  try {
    const { text, voice } = req.body || {};
    if (!text || !String(text).trim()) {
      return res.status(400).json({ error: 'Text is required' });
    }

    const tts = new MsEdgeTTS();
    await tts.setMetadata(
      voice || 'ta-IN-ValluvarNeural',
      OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3
    );
    const { audioStream } = tts.toStream(String(text));

    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Cache-Control', 'no-cache');

    audioStream.on('error', (streamErr) => {
      console.error('TTS Stream Error:', streamErr);
      if (!res.headersSent) {
        res.status(500).json({ error: 'TTS audio stream failed' });
      } else {
        res.end();
      }
    });

    req.on('close', () => {
      if (audioStream && typeof audioStream.destroy === 'function') {
        audioStream.destroy();
      }
    });

    audioStream.pipe(res);
  } catch (error) {
    console.error('TTS Error:', error);
    if (!res.headersSent) {
      return res.status(500).json({ error: 'Failed to generate Tamil TTS audio' });
    }
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, '0.0.0.0', () => {
  console.log(`Novara Backend Server running on port ${PORT}`);
});
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Novara Backend Server running on port ${PORT}`);
});
