// server.js
// Backend simples (Node.js + Express) que recebe as mensagens do chat
// "Next Up" no front-end e repassa para a API da Groq, usando uma
// chave de API guardada SOMENTE no servidor (nunca exposta ao navegador).

require("dotenv").config();
const express = require("express");
const cors = require("cors");

const app = express();

// Permite receber JSON grande (fotos em base64 podem ser pesadas)
app.use(express.json({ limit: "15mb" }));

// Libera CORS para o seu front-end. Em produção, troque "*" pelo
// domínio real do seu site (ex: "https://meusite.com").
app.use(cors({ origin: "*" }));

const GROQ_API_KEY = process.env.GROQ_API_KEY;
// Modelo multimodal: aceita texto e imagem (necessário porque o app
// permite enviar fotos). Veja outros modelos em console.groq.com/docs/models
const GROQ_MODEL = process.env.GROQ_MODEL || "meta-llama/llama-4-scout-17b-16e-instruct";
const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";

if (!GROQ_API_KEY) {
  console.warn(
    "[AVISO] Variável de ambiente GROQ_API_KEY não definida. " +
    "Crie um arquivo .env com GROQ_API_KEY=sua_chave_aqui"
  );
}

// Rota de saúde, só para checar se o servidor está no ar
app.get("/health", (req, res) => {
  res.json({ ok: true });
});

// Rota principal: o front-end manda { systemPrompt, messages, image }
// e este endpoint repassa pra Groq no formato OpenAI-compatible.
//
// Formato esperado no body:
// {
//   systemPrompt: "texto do system prompt",
//   messages: [{ role: "user"|"ai", text: "..." }, ...],
//   image: { base64: "...", mediaType: "image/jpeg" } // opcional, só na última msg do usuário
// }
app.post("/api/chat", async (req, res) => {
  try {
    if (!GROQ_API_KEY) {
      return res.status(500).json({
        error: "Servidor sem GROQ_API_KEY configurada.",
      });
    }

    const { systemPrompt, messages, image } = req.body;

    if (!Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({ error: "Campo 'messages' inválido." });
    }

    // Monta o array no formato OpenAI-compatible que a Groq espera
    const groqMessages = [
      { role: "system", content: systemPrompt || "Você é um assistente útil." },
    ];

    messages.forEach((m, idx) => {
      const role = m.role === "user" ? "user" : "assistant";
      const isLast = idx === messages.length - 1;

      if (role === "user" && isLast && image) {
        groqMessages.push({
          role,
          content: [
            { type: "text", text: m.text || "" },
            {
              type: "image_url",
              image_url: {
                url: `data:${image.mediaType};base64,${image.base64}`,
              },
            },
          ],
        });
      } else {
        groqMessages.push({ role, content: m.text || "" });
      }
    });

    const groqResponse = await fetch(GROQ_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${GROQ_API_KEY}`,
      },
      body: JSON.stringify({
        model: GROQ_MODEL,
        messages: groqMessages,
        temperature: 0.7,
      }),
    });

    const data = await groqResponse.json();

    if (!groqResponse.ok) {
      const msg =
        (data && data.error && data.error.message) ||
        `Erro HTTP ${groqResponse.status} ao chamar a API da Groq.`;
      return res.status(groqResponse.status).json({ error: msg });
    }

    const reply = data?.choices?.[0]?.message?.content?.trim() || "";

    return res.json({ reply });
  } catch (err) {
    console.error("Erro em /api/chat:", err);
    return res.status(500).json({ error: "Erro interno no servidor." });
  }
});

// Códigos de ativação dos planos pagos.
// Defina esses valores nas variáveis de ambiente do Render —
// NUNCA deixe esses valores escritos direto no código.
// Depois que você confirmar o Pix manualmente, envie o código
// correspondente pro cliente (por WhatsApp, e-mail, etc).
const ACTIVATION_CODES = {
  intermediario: process.env.ACESSFULL,
  plus: process.env.ACTIVATION_CODE_PLUS,
  pro: process.env.ACTIVATION_CODE_PRO,
  nextcode: process.env.ACTIVATION_CODE_NEXTCODE,
};

app.post("/api/activate", (req, res) => {
  const { planId, code } = req.body;

  if (!planId || !code) {
    return res.status(400).json({ ok: false, error: "Dados inválidos." });
  }

  const expectedCode = ACTIVATION_CODES[planId];

  if (!expectedCode) {
    return res.status(400).json({ ok: false, error: "Plano inválido ou sem código configurado." });
  }

  const isValid = code.trim() === expectedCode.trim();

  return res.json({ ok: isValid });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Next Up backend rodando em http://localhost:${PORT}`);
});