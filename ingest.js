
require("dotenv").config();

const fs = require("fs");
const path = require("path");

// Knowledge-base folders, comma-separated. Missing folders are skipped,
// so a folder can be listed before it exists (e.g. a teammate's docs).
// DATA_DIR (single folder) is still honored for backward compatibility.
const DATA_DIRS = (
    process.env.DATA_DIRS ||
    process.env.DATA_DIR ||
    "cpp_docs_jasmine,cpp_docs,cpp_docs_extra"
)
    .split(",")
    .map(dir => dir.trim())
    .filter(Boolean)
    .map(dir => path.resolve(__dirname, dir));

// Clean extracted document text
function cleanText(text) {
    return text
        .replace(/﻿/g, "")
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

// The same page saved twice (http vs https, www or not) counts once
function normalizeSource(url) {
    return url
        .toLowerCase()
        .replace(/^https?:\/\//, "")
        .replace(/^www\./, "")
        .replace(/\/$/, "");
}

// Read a "NAME: value" header line from the top of a document
function readHeader(rawText, name) {
    const match = rawText.match(new RegExp(`^${name}:\\s*(.+)$`, "m"));
    return match ? match[1].trim() : "";
}

// Load CPP policy documents from every configured folder
async function loadDocuments() {
    const { Document } = await import(
        "@langchain/core/documents"
    );

    const documents = [];
    const seenSources = new Map();

    for (const dataDir of DATA_DIRS) {
        const folder = path.basename(dataDir);

        if (!fs.existsSync(dataDir)) {
            console.warn(`Docs folder not found, skipping: ${folder}`);
            continue;
        }

        const files = fs.readdirSync(dataDir)
            .filter(file => file.endsWith(".txt"));

        for (const file of files) {
            const rawText = fs.readFileSync(
                path.join(dataDir, file),
                "utf8"
            );

            // Header lines: SOURCE (required), RULES, TITLE, OFFICE (optional)
            const source = readHeader(rawText, "SOURCE");

            const rules = readHeader(rawText, "RULES")
                .split(",")
                .map(rule => rule.trim())
                .filter(Boolean);

            const title = readHeader(rawText, "TITLE") ||
                file.replace(".txt", "").replace(/_/g, " ");

            const office = readHeader(rawText, "OFFICE");

            // Remove metadata from document body
            const body = rawText
                .replace(/^(SOURCE|RULES|TITLE|OFFICE):.*$/gm, "");

            const cleanedText = cleanText(body);

            if (!source || cleanedText.length < 100) {
                console.warn(`Review required, skipped: ${folder}/${file}`);
                continue;
            }

            const key = normalizeSource(source);
            if (seenSources.has(key)) {
                console.log(
                    `Duplicate source, skipped: ${folder}/${file} ` +
                    `(already loaded from ${seenSources.get(key)})`
                );
                continue;
            }
            seenSources.set(key, `${folder}/${file}`);

            documents.push(
                new Document({
                    pageContent: cleanedText,
                    metadata: {
                        filename: file,
                        folder: folder,
                        source: source,
                        rules: rules,
                        office: office,
                        title: title
                    }
                })
            );

            console.log(`Loaded: ${folder}/${file}`);
        }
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
        chunkSize: Number(process.env.CHUNK_SIZE) || 1000,
        chunkOverlap: Number(process.env.CHUNK_OVERLAP) || 200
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

    const chunks = await splitDocuments(documents);

    return { documents, chunks };
}

module.exports = {
    DATA_DIRS,
    loadDocuments,
    splitDocuments,
    prepareDocuments
};

// Allow independent testing
if (require.main === module) {
    prepareDocuments()
        .then(({ chunks }) => {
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
