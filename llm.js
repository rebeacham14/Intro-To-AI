
require("dotenv").config();

const { retrieveDocuments } = require("./rag");

const {
    buildSystemPrompt,
    buildUserPrompt
} = require("./prompts");

const OLLAMA_BASE_URL =
    process.env.OLLAMA_BASE_URL || "http://localhost:11434";

const OLLAMA_MODEL =
    process.env.OLLAMA_MODEL || "llama3.2";

    // Check whether generated citations exist
function validateCitations(reply, documents) {
    const validIds = new Set(
        documents.map(doc => doc.id)
    );

    const matches = [
        ...reply.matchAll(/\[(S\d+)\]/gi)
    ];

    const citedIds = [
        ...new Set(
            matches.map(match => match[1].toUpperCase())
        )
    ];

    const validCitations = citedIds.filter(
        id => validIds.has(id)
    );

    const invalidCitations = citedIds.filter(
        id => !validIds.has(id)
    );

    return {
        valid: invalidCitations.length === 0,
        hasCitations: citedIds.length > 0,
        validCitations,
        invalidCitations
    };
}

async function generateResponse(message) {

    // Retrieve relevant CPP policy passages
    const documents = await retrieveDocuments(message);

    // Build system and user prompts
    const systemPrompt = buildSystemPrompt();

    const userPrompt = buildUserPrompt(
        message,
        documents
    );

    // Send grounded prompt to Ollama
    const response = await fetch(
        `${OLLAMA_BASE_URL}/api/chat`,
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                model: OLLAMA_MODEL,
                messages: [
                    {
                        role: "system",
                        content: systemPrompt
                    },
                    {
                        role: "user",
                        content: userPrompt
                    }
                ],
                stream: false,
                options: {
                    temperature: 0.2
                }
            }),
            signal: AbortSignal.timeout(120000)
        }
    );

    if (!response.ok) {
        throw new Error(
            `Ollama API error: ${response.status}`
        );
    }

    const data = await response.json();

    if (typeof data.message?.content !== "string") {
        throw new Error("Invalid Ollama response.");
    }

    
    let reply = data.message.content.trim();

    // Validate generated citation IDs
    const citationCheck = validateCitations(
        reply,
        documents
    );

    // Withhold responses containing invalid citations
    if (!citationCheck.valid) {
        console.warn(
            "Invalid citations:",
            citationCheck.invalidCitations
        );
    

    reply =
        "I could not reliably verify the policy " +
        "references in my answer. Please contact " +
        "the appropriate CPP office for confirmation.";
    }

    // Preserve retrieved policy information
    const retrievedSources = documents.map(doc => ({
        id: doc.id,
        title: doc.title,
        source: doc.source,
        score: doc.score,
        rules: doc.rules,
        content: doc.content
    }));

// Identify sources cited in the delivered answer
const citations = citationCheck.valid
    ? retrievedSources.filter(doc =>
        citationCheck.validCitations.includes(doc.id)
    ).map(doc => ({
        id: doc.id,
        title: doc.title,
        source: doc.source
    }))
    : [];

return {
    reply,
    citations,
    citationValidation: citationCheck,
    retrievedSources
};

}

module.exports = {
    generateResponse,
    validateCitations
};