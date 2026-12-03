
const express = require("express");
const cors = require("cors");
require("dotenv").config();

const { generateResponse } = require("./llm");
const { initializeRAG } = require("./rag");

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json());

// Test route
app.get("/", (req, res) => {
    res.json({
        message: "Billy-PECAR backend is running!"
    });
});

// AI chat route
app.post("/api/chat", async (req, res) => {
    try {
        const { message } = req.body || {};

        if (typeof message !== "string" || !message.trim()) {
            return res.status(400).json({
                error: "A message is required."
            });
        }

        const result = await generateResponse(message);

        res.json(result);

    } catch (error) {
        console.error(error);

        res.status(500).json({
            error: "Unable to generate an AI response."
        });
    }
});

// Initialize RAG before starting server
async function startServer() {
    try {
        await initializeRAG();

        app.listen(PORT, "127.0.0.1", () => {
            console.log(
                `Billy-PECAR backend running on http://localhost:${PORT}`
            );
        });

    } catch (error) {
        console.error("Server startup failed:", error);
        process.exitCode = 1;
    }
}

startServer();
