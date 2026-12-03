
require("dotenv").config();

const { prepareDocuments } = require("./ingest");

const OLLAMA_BASE_URL =
    process.env.OLLAMA_BASE_URL || "http://localhost:11434";

const EMBEDDING_MODEL =
    process.env.EMBEDDING_MODEL || "nomic-embed-text";

const RAG_TOP_K =
    Number(process.env.RAG_TOP_K) || 4;

let vectorStore = null;

// Initialize the RAG knowledge base
async function initializeRAG() {
    if (vectorStore) {
        return vectorStore;
    }

    const { OllamaEmbeddings } = await import(
        "@langchain/ollama"
    );

    const { MemoryVectorStore } = await import(
        "@langchain/classic/vectorstores/memory"
    );

    console.log("Initializing Billy-PECAR RAG pipeline...");

    // Load and split official CPP documents
    const chunks = await prepareDocuments();

    // Configure the local embedding model
    const embeddings = new OllamaEmbeddings({
        model: EMBEDDING_MODEL,
        baseUrl: OLLAMA_BASE_URL
    });

    console.log("Generating document embeddings...");

    // Build the searchable vector store
    vectorStore = await MemoryVectorStore.fromDocuments(
        chunks,
        embeddings
    );

    console.log("RAG knowledge base initialized.");
    console.log(`Indexed chunks: ${chunks.length}`);

    return vectorStore;
}

// Retrieve relevant policy passages
async function retrieveDocuments(query) {
    if (typeof query !== "string" || !query.trim()) {
        throw new Error("A valid search query is required.");
    }

    const store = await initializeRAG();

    const results = await store.similaritySearchWithScore(
        query,
        RAG_TOP_K
    );

    return results.map(([document, score], index) => ({
        id: `S${index + 1}`,
        content: document.pageContent,
        title: document.metadata.title,
        source: document.metadata.source,
        filename: document.metadata.filename,
        rules: document.metadata.rules,
        score: score
    }));
}

module.exports = {
    initializeRAG,
    retrieveDocuments
};

// Independently test document retrieval
if (require.main === module) {
    const query = process.argv.slice(2).join(" ") ||
        "What happens if my financial aid verification is incomplete?";

    retrieveDocuments(query)
        .then(results => {
            console.log("\n--- STUDENT QUESTION ---");
            console.log(query);

            console.log("\n--- RETRIEVED POLICIES ---");

            results.forEach(result => {
                console.log(`\n[${result.id}] ${result.title}`);
                console.log(`Source: ${result.source}`);
                console.log(
                    `Similarity: ${result.score.toFixed(4)}`
                );
                console.log(`Rules: ${result.rules.join(", ")}`);
                console.log(`Content:\n${result.content}`);
                console.log("-------------------------");
            });
        })
        .catch(error => {
            console.error("RAG error:", error);
            process.exitCode = 1;
        });
}
