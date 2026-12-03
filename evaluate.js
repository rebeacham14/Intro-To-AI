// Run every synthetic scenario through the real triage pipeline.
// Usage: npm run evaluate
// Writes data/scenario_results.json, which /api/scenarios then serves.

require("dotenv").config();

const fs = require("fs");
const path = require("path");
const { triage } = require("./routing");
const { retrieveDocuments } = require("./rag");
const { OLLAMA_MODEL } = require("./ollama");
const { loadDataset, RESULTS_PATH } = require("./scenarios");

async function main() {
    const dataset = await loadDataset();
    const predictions = [];
    let correctRoute = 0;
    let correctUrgency = 0;

    for (const scenario of dataset) {
        const predicted = await triage(
            scenario.studentMessage,
            scenario.channel,
            { retrieve: retrieveDocuments }
        );
        delete predicted.relatedSources;

        const routeOk = predicted.route === scenario.expected.route;
        const urgencyOk = predicted.urgency === scenario.expected.urgency;
        correctRoute += routeOk;
        correctUrgency += urgencyOk;

        console.log(
            `${scenario.id}  route ${routeOk ? "✓" : "✗"}  urgency ${urgencyOk ? "✓" : "✗"}  ` +
            `${predicted.route} / ${predicted.urgency}  (${predicted.method}, ${predicted.triageTimeSec}s)` +
            (routeOk ? "" : `  expected ${scenario.expected.route}`)
        );

        predictions.push({ id: scenario.id, predicted });
    }

    fs.mkdirSync(path.dirname(RESULTS_PATH), { recursive: true });
    fs.writeFileSync(RESULTS_PATH, JSON.stringify({
        model: OLLAMA_MODEL,
        evaluatedAt: new Date().toISOString(),
        predictions
    }, null, 2));

    const n = dataset.length;
    console.log(`\nRouting accuracy: ${correctRoute}/${n} (${Math.round(correctRoute / n * 100)}%)`);
    console.log(`Urgency accuracy: ${correctUrgency}/${n} (${Math.round(correctUrgency / n * 100)}%)`);
    console.log(`Saved to ${path.relative(process.cwd(), RESULTS_PATH)}`);
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
