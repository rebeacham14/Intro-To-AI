
require("dotenv").config();

const { prepareDocuments } = require("./ingest");
const { officeForRules } = require("./routing");

const OLLAMA_BASE_URL =
    process.env.OLLAMA_BASE_URL || "http://localhost:11434";

const EMBEDDING_MODEL =
    process.env.EMBEDDING_MODEL || "nomic-embed-text";

const RAG_TOP_K =
    Number(process.env.RAG_TOP_K) || 4;

let vectorStore = null;
let initPromise = null;
let sourceCatalog = [];

// nomic-embed-text was trained with task prefixes; using them noticeably
// improves retrieval. Other embedding models get the text unchanged.
async function createEmbeddings() {
    const { OllamaEmbeddings } = await import("@langchain/ollama");

    const base = new OllamaEmbeddings({
        model: EMBEDDING_MODEL,
        baseUrl: OLLAMA_BASE_URL
    });

    if (!EMBEDDING_MODEL.includes("nomic")) {
        return base;
    }

    const embedDocuments = base.embedDocuments.bind(base);
    const embedQuery = base.embedQuery.bind(base);

    base.embedDocuments = texts =>
        embedDocuments(texts.map(text => `search_document: ${text}`));
    base.embedQuery = text =>
        embedQuery(`search_query: ${text}`);

    return base;
}

// Initialize the RAG knowledge base (only once, even if called concurrently)
function initializeRAG() {
    if (!initPromise) {
        initPromise = buildStore().catch(error => {
            initPromise = null;
            throw error;
        });
    }
    return initPromise;
}

async function buildStore() {
    const { MemoryVectorStore } = await import(
        "@langchain/classic/vectorstores/memory"
    );

    console.log("Initializing Billy-PECAR RAG pipeline...");

    // Load and split official CPP documents
    const { documents, chunks } = await prepareDocuments();

    const embeddings = await createEmbeddings();

    console.log("Generating document embeddings...");

    // Build the searchable vector store
    vectorStore = await MemoryVectorStore.fromDocuments(
        chunks,
        embeddings
    );

    // Catalog of loaded documents for the Knowledge Base view
    sourceCatalog = documents.map(doc => ({
        title: doc.metadata.title,
        source: doc.metadata.source,
        folder: doc.metadata.folder,
        filename: doc.metadata.filename,
        rules: doc.metadata.rules,
        office: doc.metadata.office || officeForRules(doc.metadata.rules),
        characters: doc.pageContent.length,
        chunks: chunks.filter(
            chunk => chunk.metadata.source === doc.metadata.source
        ).length
    }));

    console.log("RAG knowledge base initialized.");
    console.log(`Indexed chunks: ${chunks.length}`);

    return vectorStore;
}

// Retrieve relevant policy passages (score = cosine similarity, higher is better)
async function retrieveDocuments(query, k = RAG_TOP_K) {
    if (typeof query !== "string" || !query.trim()) {
        throw new Error("A valid search query is required.");
    }

    const store = await initializeRAG();

    const results = await store.similaritySearchWithScore(query, k);

    return results.map(([document, score], index) => ({
        id: `S${index + 1}`,
        content: document.pageContent,
        title: document.metadata.title,
        source: document.metadata.source,
        filename: document.metadata.filename,
        folder: document.metadata.folder,
        rules: document.metadata.rules,
        office: document.metadata.office ||
            officeForRules(document.metadata.rules),
        score: score
    }));
}

function getSourceCatalog() {
    return sourceCatalog;
}

module.exports = {
    initializeRAG,
    retrieveDocuments,
    getSourceCatalog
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
