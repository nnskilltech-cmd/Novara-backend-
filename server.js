const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const { MsEdgeTTS, OUTPUT_FORMAT } = require('msedge-tts');

dotenv.config();
const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' }));

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

// Health Check Endpoint
app.get('/', (req, res) => {
  res.json({ status: 'Novara SkillTech Video Backend Running', version: '2.0.0' });
});

// 1. Translate Tamil / Tanglish / English script into clean English Captions + Dynamic Scene Titles
app.post('/api/prepare-scenes', async (req, res) => {
  try {
    const { script, theme } = req.body;
    if (!script) return res.status(400).json({ success: false, error: 'Script is required' });

    const model = genAI.getGenerativeModel({ model: 'models/gemini-1.5-flash' });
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

    const result = await model.generateContent(prompt);
    let rawText = result.response.text().trim();
    rawText = rawText.replace(/^```json/i, '').replace(/```$/i, '').trim();

    const scenes = JSON.parse(rawText);
    res.json({ success: true, scenes });
  } catch (error) {
    console.error('Scene Error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// 2. Native Clear Tamil Voiceover Generator (Fallback if ElevenLabs MP3 is not uploaded)
app.post('/api/generate-tts', async (req, res) => {
  try {
    const { text, voice } = req.body;
    if (!text) return res.status(400).json({ error: 'Text is required' });

    const tts = new MsEdgeTTS();
    await tts.setMetadata(voice || 'ta-IN-ValluvarNeural', OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(text);

    res.setHeader('Content-Type', 'audio/mpeg');
    audioStream.pipe(res);
  } catch (error) {
    console.error('TTS Error:', error);
    res.status(500).json({ error: 'Failed to generate Tamil TTS audio' });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Novara Backend Server running on port ${PORT}`);
});
