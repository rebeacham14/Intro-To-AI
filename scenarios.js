// Synthetic evaluation scenarios
// ------------------------------------------------------------------
// The dataset lives in the frontend (frontend/src/data/scenarios.js) so
// there is one source of truth. `npm run evaluate` runs every scenario
// through the real triage pipeline and saves the model's predictions to
// data/scenario_results.json; /api/scenarios then serves those real
// predictions instead of the placeholder ones in the dataset file.
// ------------------------------------------------------------------

const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");

const DATASET_PATH = path.join(__dirname, "frontend", "src", "data", "scenarios.js");
const RESULTS_PATH = path.join(__dirname, "data", "scenario_results.json");

async function loadDataset() {
    const module = await import(pathToFileURL(DATASET_PATH).href);
    return module.SCENARIOS;
}

async function loadScenarios() {
    const dataset = await loadDataset();

    if (!fs.existsSync(RESULTS_PATH)) {
        return dataset.map(s => ({ ...s, predictedBy: "placeholder" }));
    }

    const results = JSON.parse(fs.readFileSync(RESULTS_PATH, "utf8"));
    const byId = new Map(results.predictions.map(p => [p.id, p.predicted]));

    return dataset.map(s => byId.has(s.id)
        ? { ...s, predicted: byId.get(s.id), predictedBy: results.model }
        : { ...s, predictedBy: "placeholder" });
}

module.exports = {
    RESULTS_PATH,
    loadDataset,
    loadScenarios
};
