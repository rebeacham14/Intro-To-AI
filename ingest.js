
require("dotenv").config();

const fs = require("fs");
const path = require("path");

const DATA_DIR = path.resolve(
    __dirname,
    process.env.DATA_DIR || "cpp_docs_jasmine"
);

// Clean extracted document text
function cleanText(text) {
    return text
        .replace(/\uFEFF/g, "")
        .replace(/â€“/g, "–")
        .replace(/â€™/g, "'")
        .replace(/â€œ/g, '"')
        .replace(/â€\u009d/g, '"')
        .replace(/\r\n/g, "\n")
        .replace(/^(Skip to content|Search)$/gim, "")
        .replace(/[ \t]+/g, " ")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
}

// Load CPP policy documents
async function loadDocuments() {
    const { Document } = await import(
        "@langchain/core/documents"
    );

    if (!fs.existsSync(DATA_DIR)) {
        throw new Error(`Data folder not found: ${DATA_DIR}`);
    }

    const files = fs.readdirSync(DATA_DIR)
        .filter(file => file.endsWith(".txt"));

    const documents = [];

    for (const file of files) {
        const filePath = path.join(DATA_DIR, file);

        const rawText = fs.readFileSync(
            filePath,
            "utf8"
        );

        // Extract original source URL
        const sourceMatch = rawText.match(
            /^SOURCE:\s*(.+)$/m
        );

        // Extract policy rule identifiers
        const rulesMatch = rawText.match(
            /^RULES:\s*(.+)$/m
        );

        const source = sourceMatch
            ? sourceMatch[1].trim()
            : "";

        const rules = rulesMatch
            ? rulesMatch[1].split(",")
                .map(rule => rule.trim())
            : [];

        // Remove metadata from document body
        const body = rawText
            .replace(/^SOURCE:.*$/m, "")
            .replace(/^RULES:.*$/m, "");

        const cleanedText = cleanText(body);

        if (!source || cleanedText.length < 100) {
            console.warn(`Review required, skipped: ${file}`);
            continue;
        }

        documents.push(
            new Document({
                pageContent: cleanedText,
                metadata: {
                    filename: file,
                    source: source,
                    rules: rules,
                    title: file
                        .replace(".txt", "")
                        .replace(/_/g, " ")
                }
            })
        );

        console.log(`Loaded: ${file}`);
    }

    console.log(
        `Total documents loaded: ${documents.length}`
    );

    return documents;
}

// Split documents into searchable chunks
async function splitDocuments(documents) {
    const { RecursiveCharacterTextSplitter } =
        await import("@langchain/textsplitters");

    const splitter = new RecursiveCharacterTextSplitter({
        chunkSize: 1000,
        chunkOverlap: 200
    });

    const chunks = await splitter.splitDocuments(
        documents
    );

    console.log(
        `Total chunks created: ${chunks.length}`
    );

    return chunks;
}

// Run the complete document preparation process
async function prepareDocuments() {
    const documents = await loadDocuments();

    if (documents.length === 0) {
        throw new Error("No usable documents found.");
    }

    return await splitDocuments(documents);
}

module.exports = {
    loadDocuments,
    splitDocuments,
    prepareDocuments
};

// Allow independent testing
if (require.main === module) {
    prepareDocuments()
        .then(chunks => {
            console.log("\n--- Sample Chunk ---");

            if (chunks.length > 0) {
                console.log(chunks[0].pageContent);
                console.log("\nMetadata:");
                console.log(chunks[0].metadata);
            }
        })
        .catch(error => {
            console.error(error);
            process.exitCode = 1;
        });
}
