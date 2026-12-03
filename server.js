
const express = require("express");
const cors = require("cors");
require("dotenv").config();

const { generateResponse } = require("./llm");
const { initializeRAG, retrieveDocuments, getSourceCatalog } = require("./rag");
const { triage, OFFICES } = require("./routing");
const { ollamaStatus, OLLAMA_MODEL } = require("./ollama");
const { loadScenarios } = require("./scenarios");

const app = express();
const PORT = Number(process.env.PORT) || 5000;
const EMBEDDING_MODEL = process.env.EMBEDDING_MODEL || "nomic-embed-text";

let ragState = { ready: false, error: null };

// Middleware
app.use(cors());
app.use(express.json({ limit: "50kb" }));

function readMessage(req, res) {
    const { message } = req.body || {};
    if (typeof message !== "string" || !message.trim()) {
        res.status(400).json({ error: "A message is required." });
        return null;
    }
    if (message.length > 4000) {
        res.status(400).json({ error: "Message is too long (4000 characters max)." });
        return null;
    }
    return message.trim();
}

// Test route
app.get("/", (req, res) => {
    res.json({ message: "Billy-PECAR backend is running!" });
});

// Health: is the server up, is the knowledge base built, is Ollama ready?
app.get("/api/health", async (req, res) => {
    const ollama = await ollamaStatus([OLLAMA_MODEL, EMBEDDING_MODEL]);
    res.json({
        status: "ok",
        rag: {
            ready: ragState.ready,
            error: ragState.error,
            documents: getSourceCatalog().length
        },
        ollama: { ...ollama, model: OLLAMA_MODEL, embeddingModel: EMBEDDING_MODEL }
    });
});

// Synthetic evaluation scenarios (with real model predictions if evaluated)
app.get("/api/scenarios", async (req, res) => {
    try {
        res.json(await loadScenarios());
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: "Unable to load scenarios." });
    }
});

// Knowledge base contents + office list
app.get("/api/sources", (req, res) => {
    res.json({
        ready: ragState.ready,
        documents: getSourceCatalog(),
        offices: OFFICES.map(({ name, description }) => ({ name, description }))
    });
});

// Triage: urgency + office routing for one message
app.post("/api/triage", async (req, res) => {
    const message = readMessage(req, res);
    if (!message) return;

    const channel = ["Chat", "SMS", "Email"].includes(req.body.channel)
        ? req.body.channel
        : "Chat";

    try {
        const retrieve = ragState.ready ? retrieveDocuments : undefined;
        res.json(await triage(message, channel, { retrieve }));
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: "Unable to triage the message." });
    }
});

// RAG chat: grounded answer with verified citations
app.post("/api/chat", async (req, res) => {
    const message = readMessage(req, res);
    if (!message) return;

    try {
        res.json(await generateResponse(message));
    } catch (error) {
        console.error(error);
        res.status(500).json({
            error: "Unable to generate an AI response. Is Ollama running?"
        });
    }
});

// Start listening right away; the knowledge base builds in the background
// and /api/health reports when it is ready.
app.listen(PORT, "127.0.0.1", () => {
    console.log(`Billy-PECAR backend running on http://localhost:${PORT}`);

    initializeRAG()
        .then(() => {
            ragState = { ready: true, error: null };
        })
        .catch(error => {
            ragState = { ready: false, error: error.message };
            console.error("RAG initialization failed:", error);
            console.error("Is Ollama running? Try: ollama pull " + EMBEDDING_MODEL);
        });
});
