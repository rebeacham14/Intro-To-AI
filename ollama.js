// Shared Ollama client used by triage (routing.js) and RAG answers (llm.js)

require("dotenv").config();

const OLLAMA_BASE_URL =
    process.env.OLLAMA_BASE_URL || "http://localhost:11434";

const OLLAMA_MODEL =
    process.env.OLLAMA_MODEL || "mistral";

const OLLAMA_TIMEOUT_MS =
    Number(process.env.OLLAMA_TIMEOUT_MS) || 120000;

// Reasoning models (e.g. deepseek-r1) emit <think>...</think> blocks that
// would break citations and JSON parsing. Strip them defensively.
function stripThinking(text) {
    return text.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
}

async function ollamaChat(messages, { format, temperature = 0.2 } = {}) {
    const response = await fetch(`${OLLAMA_BASE_URL}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            model: OLLAMA_MODEL,
            messages,
            stream: false,
            ...(format ? { format } : {}),
            options: {
                temperature,
                num_ctx: Number(process.env.OLLAMA_NUM_CTX) || 8192
            }
        }),
        signal: AbortSignal.timeout(OLLAMA_TIMEOUT_MS)
    });

    if (!response.ok) {
        throw new Error(`Ollama API error: ${response.status} ${await response.text()}`);
    }

    const data = await response.json();

    if (typeof data.message?.content !== "string") {
        throw new Error("Invalid Ollama response.");
    }

    return stripThinking(data.message.content);
}

// Health check: is Ollama up, and are the configured models pulled?
async function ollamaStatus(requiredModels = []) {
    try {
        const response = await fetch(`${OLLAMA_BASE_URL}/api/tags`, {
            signal: AbortSignal.timeout(3000)
        });
        const data = await response.json();
        const installed = (data.models || []).map(m => m.name);
        const missing = requiredModels.filter(model =>
            !installed.some(name => name === model || name.startsWith(`${model}:`))
        );
        return { reachable: true, missing };
    } catch {
        return { reachable: false, missing: requiredModels };
    }
}

module.exports = {
    OLLAMA_BASE_URL,
    OLLAMA_MODEL,
    ollamaChat,
    ollamaStatus
};
