
require("dotenv").config();

const { retrieveDocuments } = require("./rag");
const { ollamaChat, OLLAMA_MODEL } = require("./ollama");
const { detectSafety, keywordTriage } = require("./routing");

const {
    buildSystemPrompt,
    buildUserPrompt,
    buildCorrectionPrompt
} = require("./prompts");

// Below this similarity, a passage is treated as unrelated to the question
// (measured: on-topic questions score ~0.67-0.81, off-topic ~0.55-0.63)
const RAG_MIN_SCORE =
    Number(process.env.RAG_MIN_SCORE) || 0.64;

// Share of factual sentences that must carry a citation to count as "verified"
const CITATION_MIN_COVERAGE =
    Number(process.env.CITATION_MIN_COVERAGE) || 0.5;

// Share of a cited sentence's key words that must appear in its cited source
const CITATION_MIN_OVERLAP =
    Number(process.env.CITATION_MIN_OVERLAP) || 0.3;

const STOPWORDS = new Set((
    "the and for that this with your you are can will have from not but " +
    "they them their there been were what when which who how about into " +
    "also more may must should would could any all our out its it's than " +
    "then these those only just some such each other does did make sure " +
    "please need needs here help like over very well able based contact"
).split(" "));

function keyWords(text) {
    return (text.toLowerCase().match(/[a-z0-9']+/g) || [])
        .filter(word => word.length > 3 && !STOPWORDS.has(word));
}

function normalizeUrl(url) {
    return url.toLowerCase()
        .replace(/^https?:\/\//, "")
        .replace(/^www\./, "")
        .replace(/[).,;]+$/, "")
        .replace(/\/$/, "");
}

// "[S1]", "[S1][S2]" and "[S1, S2]" all count as citations
function extractCitationIds(text) {
    const ids = [];
    for (const match of text.matchAll(/\[\s*(S\d+(?:\s*[,;]\s*S\d+)*)\s*\]/gi)) {
        for (const id of match[1].split(/[,;]/)) {
            ids.push(id.trim().toUpperCase());
        }
    }
    return ids;
}

// Split an answer into sentences / list items worth checking
function splitClaims(reply) {
    return reply
        .split(/\n+|(?<=[.!])\s+(?=[A-Z0-9*])/)
        .map(part => part.replace(/^\s*(\d+[.)]|[-*•])\s*/, "").trim())
        .filter(part =>
            part.length > 0 &&
            !part.endsWith("?") &&          // questions to the student
            !part.endsWith(":") &&          // list headers
            keyWords(part.replace(/\[[^\]]*\]/g, "")).length >= 4
        );
}

// Check generated citations against the retrieved sources.
//   errors   -> hard failures: answer is retried, then withheld
//   warnings -> answer is shown, but marked "partially verified"
function validateCitations(reply, documents) {
    const byId = new Map(documents.map(doc => [doc.id, doc]));

    const citedIds = [...new Set(extractCitationIds(reply))];
    const validCitations = citedIds.filter(id => byId.has(id));
    const invalidCitations = citedIds.filter(id => !byId.has(id));

    // URLs the model wrote must come from the retrieved sources
    const knownUrls = new Set();
    for (const doc of documents) {
        knownUrls.add(normalizeUrl(doc.source));
        for (const url of doc.content.match(/https?:\/\/\S+/g) || []) {
            knownUrls.add(normalizeUrl(url));
        }
    }
    const inventedUrls = [...new Set(
        (reply.match(/https?:\/\/[^\s)\]]+/g) || [])
            .filter(url => !knownUrls.has(normalizeUrl(url)))
    )];

    // Sentence-level coverage and support
    const claims = splitClaims(reply);
    const uncitedClaims = [];
    const weaklySupported = [];
    let citedClaimCount = 0;

    for (const claim of claims) {
        const ids = extractCitationIds(claim).filter(id => byId.has(id));

        if (ids.length === 0) {
            uncitedClaims.push(claim);
            continue;
        }
        citedClaimCount++;

        const words = [...new Set(keyWords(claim.replace(/\[[^\]]*\]/g, "")))];
        const sourceText = ids.map(id => byId.get(id).content.toLowerCase()).join(" ");
        const found = words.filter(word => sourceText.includes(word)).length;
        const overlap = words.length ? found / words.length : 1;

        if (overlap < CITATION_MIN_OVERLAP) {
            weaklySupported.push({ claim, ids, overlap: Number(overlap.toFixed(2)) });
        }
    }

    const coverage = claims.length ? citedClaimCount / claims.length : 0;

    const errors = [];
    const warnings = [];

    if (invalidCitations.length) {
        errors.push(`Cites sources that were not retrieved: ${invalidCitations.join(", ")}`);
    }
    if (validCitations.length === 0) {
        errors.push("Answer contains no citations.");
    }
    if (inventedUrls.length) {
        errors.push(`Contains links not found in the sources: ${inventedUrls.join(", ")}`);
    }
    if (claims.length && coverage < CITATION_MIN_COVERAGE) {
        warnings.push(
            `Only ${citedClaimCount} of ${claims.length} factual sentences carry a citation.`
        );
    }
    if (weaklySupported.length) {
        warnings.push(
            `${weaklySupported.length} cited sentence(s) share few key words with their source.`
        );
    }

    return {
        status: errors.length ? "failed" : warnings.length ? "partial" : "verified",
        valid: errors.length === 0,
        hasCitations: validCitations.length > 0,
        validCitations,
        invalidCitations,
        inventedUrls,
        coverage: Number(coverage.toFixed(2)),
        claimCount: claims.length,
        citedClaimCount,
        uncitedClaims,
        weaklySupported,
        errors,
        warnings
    };
}

function publicSource(doc, extra = {}) {
    return {
        id: doc.id,
        title: doc.title,
        source: doc.source,
        office: doc.office,
        folder: doc.folder,
        rules: doc.rules,
        score: Number(doc.score.toFixed(3)),
        content: doc.content,
        ...extra
    };
}

const CRISIS_REPLY =
    "I'm really sorry you're going through this, and I'm glad you reached out. " +
    "I'm not able to help with this safely as a chatbot, but people can help right now:\n\n" +
    "1. If you are in immediate danger, call 911.\n" +
    "2. Call or text 988 (Suicide & Crisis Lifeline) any time, day or night.\n" +
    "3. Reach out to CPP Counseling & Psychological Services. Your message has been " +
    "flagged so an advisor can follow up with you.\n\n" +
    "You don't have to handle this alone.";

async function generateResponse(message) {
    const started = Date.now();
    const safety = detectSafety(message);

    // Crisis language: never answer from policy documents
    if (safety && safety.route === "Counseling & Psychological Services") {
        return {
            reply: CRISIS_REPLY,
            status: "safety",
            citations: [],
            citationValidation: null,
            retrievedSources: [],
            suggestedOffice: safety.route,
            safety: { category: safety.category, flags: safety.flags },
            model: null,
            attempts: 0,
            elapsedSec: 0
        };
    }

    // Retrieve relevant CPP policy passages
    const retrieved = await retrieveDocuments(message);
    const relevant = retrieved.filter(doc => doc.score >= RAG_MIN_SCORE);

    // Re-number relevant passages S1..Sn so the IDs the model sees are dense
    const documents = relevant.map((doc, index) => ({ ...doc, id: `S${index + 1}` }));

    const suggestedOffice =
        safety?.route || documents[0]?.office || keywordTriage(message).route;

    const safetyInfo = safety
        ? { category: safety.category, flags: safety.flags }
        : null;

    // Nothing relevant in the knowledge base: don't let the model improvise
    if (documents.length === 0) {
        return {
            reply:
                "I couldn't find a CPP policy in my sources that answers this. " +
                `The best place to ask is likely ${suggestedOffice}. ` +
                "Could you tell me a bit more about your situation?",
            status: "no-context",
            citations: [],
            citationValidation: null,
            retrievedSources: retrieved.map(doc =>
                publicSource(doc, { id: "—", usedInPrompt: false, cited: false })),
            suggestedOffice,
            safety: safetyInfo,
            model: OLLAMA_MODEL,
            attempts: 0,
            elapsedSec: Number(((Date.now() - started) / 1000).toFixed(1))
        };
    }

    const messages = [
        { role: "system", content: buildSystemPrompt() },
        { role: "user", content: buildUserPrompt(message, documents) }
    ];

    let reply = await ollamaChat(messages, { temperature: 0.2 });
    let check = validateCitations(reply, documents);
    let attempts = 1;

    // One corrective retry on hard failures
    if (!check.valid) {
        console.warn("Citation check failed, retrying:", check.errors);
        messages.push(
            { role: "assistant", content: reply },
            { role: "user", content: buildCorrectionPrompt(check, documents) }
        );
        reply = await ollamaChat(messages, { temperature: 0.1 });
        check = validateCitations(reply, documents);
        attempts = 2;
    }

    let status = check.status;

    // Still failing: withhold the answer rather than show unverified policy
    if (!check.valid) {
        console.warn("Citation check failed after retry:", check.errors);
        reply =
            "I could not reliably verify the policy references in my answer, " +
            "so I'm not showing it. The sources I found are listed below. " +
            `Please contact ${suggestedOffice} for confirmation.`;
        status = "withheld";
    }

    const citedIds = new Set(check.valid ? check.validCitations : []);

    const retrievedSources = [
        ...documents.map(doc =>
            publicSource(doc, { usedInPrompt: true, cited: citedIds.has(doc.id) })),
        ...retrieved
            .filter(doc => doc.score < RAG_MIN_SCORE)
            .map(doc => publicSource(doc, { id: "—", usedInPrompt: false, cited: false }))
    ];

    return {
        reply,
        status,
        citations: retrievedSources
            .filter(doc => doc.cited)
            .map(({ id, title, source, office }) => ({ id, title, source, office })),
        citationValidation: check,
        retrievedSources,
        suggestedOffice,
        safety: safetyInfo,
        model: OLLAMA_MODEL,
        attempts,
        elapsedSec: Number(((Date.now() - started) / 1000).toFixed(1))
    };
}

module.exports = {
    generateResponse,
    validateCitations
};

// Manual test: node llm.js "your question"
if (require.main === module) {
    const question = process.argv.slice(2).join(" ") ||
        "I have a financial aid hold, what do I do?";
    generateResponse(question)
        .then(result => {
            console.log(`\n[${result.status}] ${result.model} · ${result.elapsedSec}s · attempts: ${result.attempts}\n`);
            console.log(result.reply);
            console.log("\nCitations:", result.citations.map(c => `${c.id} ${c.title}`));
            if (result.citationValidation) {
                const { coverage, errors, warnings } = result.citationValidation;
                console.log("Coverage:", coverage, "Errors:", errors, "Warnings:", warnings);
            }
        })
        .catch(error => {
            console.error(error);
            process.exitCode = 1;
        });
}
