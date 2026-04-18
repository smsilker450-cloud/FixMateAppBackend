import express from "express";

function extractFallbackKeywords(text) {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .map((word) => word.trim())
    .filter((word) => word.length > 3)
    .filter((word, index, words) => words.indexOf(word) === index)
    .slice(0, 8);
}

export default function createKeywordRouter({ openai, authMiddleware }) {
  const router = express.Router();

  router.post("/ai/keywords", authMiddleware, async (req, res) => {
    try {
      const { text } = req.body;

      if (!text || !text.trim()) {
        return res.status(400).json({ error: "text required" });
      }

      if (!process.env.OPENAI_API_KEY) {
        return res.json({
          keywords: extractFallbackKeywords(text),
          source: "fallback",
        });
      }

      const response = await openai.responses.create({
        model: "gpt-4.1-mini",
        input: [
          {
            role: "system",
            content: `
Sen bir servis marketplace AI'sısın.

Görev:
Verilen metinden kısa ve anlamlı Türkçe servis anahtar kelimeleri üret.

Kurallar:
- SADECE JSON dön
- Format:
{"keywords":["kelime1","kelime2"]}
- Maksimum 8 keyword
- Tek kelime veya kısa phrase kullan
- Açıklama yazma
- Noktalama, ekstra text yok
            `.trim(),
          },
          {
            role: "user",
            content: text,
          },
        ],
      });

      let raw = response.output_text?.trim() || "{}";
      let parsed;

      try {
        parsed = JSON.parse(raw);
      } catch {
        const match = raw.match(/\{[\s\S]*\}/);
        if (!match) {
          return res.json({
            keywords: extractFallbackKeywords(text),
            source: "fallback",
          });
        }
        parsed = JSON.parse(match[0]);
      }

      let keywords = Array.isArray(parsed.keywords) ? parsed.keywords : [];

      keywords = keywords
        .map((k) => String(k).toLowerCase().trim())
        .filter(Boolean)
        .filter((k) => k.length > 2)
        .slice(0, 8);

      if (!keywords.length) {
        keywords = extractFallbackKeywords(text);
      }

      res.json({
        keywords,
        source: "openai",
      });
    } catch (err) {
      console.error("AI KEYWORD ERROR:", err);
      res.json({
        keywords: extractFallbackKeywords(req.body?.text || ""),
        source: "fallback",
      });
    }
  });

  return router;
}
