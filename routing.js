// Triage + routing logic
// ------------------------------------------------------------------
// Decides which campus office a student message goes to and how urgent
// it is. Three layers, in order of authority:
//
//   1. SAFETY RULES   deterministic keyword rules for crisis / safety /
//                     emergencies. These always win: a model can never
//                     downgrade a crisis message.
//   2. LLM CLASSIFIER Ollama (mistral by default) picks an office from the
//                     fixed OFFICES list, using JSON-schema output so the
//                     answer is always parseable. Retrieved policy titles
//                     are given as hints.
//   3. KEYWORD RULES  fallback when Ollama is unreachable or returns junk.
//
// After that, a deadline / time-pressure check can bump urgency one level.
// Office names must match ROUTES in frontend/src/data/scenarios.js.
// ------------------------------------------------------------------

require("dotenv").config();

const { ollamaChat } = require("./ollama");

const OFFICES = [
    {
        name: "Counseling & Psychological Services",
        description: "Mental health, stress, anxiety, depression, loneliness, crisis or self-harm language, including worry about another student's mental health.",
        rules: []
    },
    {
        name: "Basic Needs Center",
        description: "Food insecurity, housing insecurity, homelessness, emergency funds, the Bronco Care Center.",
        rules: ["CARE_CENTER", "HOUSING_UNITS"]
    },
    {
        name: "Dean of Students",
        description: "Personal safety, harassment, threats, student conduct, family or medical emergencies.",
        rules: []
    },
    {
        name: "Academic Advising",
        description: "Academic standing, probation, academic notice, notice contracts, advising holds, degree planning, unit loads, whether to drop a class, choosing courses or a major, advising appointments, general questions.",
        rules: ["ACAD_NOTICE", "NOTICE_CONTRACT", "ADVISING_HOLD_22", "VET_CERT", "NCAA_D2"]
    },
    {
        name: "Financial Aid",
        description: "FAFSA, verification, Satisfactory Academic Progress (SAP) and appeals, Pell Grant, loans, scholarships, aid disbursement, aid after withdrawing.",
        rules: ["FA_VERIFICATION", "SAP_STANDARDS", "SAP_STATUS", "SAP_APPEAL", "PELL_INTENSITY", "AID_HALFTIME", "CROSS_ENROLL", "WITHDRAW_AID", "BFH_HOLD"]
    },
    {
        name: "Registrar",
        description: "Registration, enrollment errors, registration holds, permission numbers, prerequisites / requisite errors, course withdrawal, transcripts, transfer credit, graduation application.",
        rules: ["HOLD_OWNER", "PERMISSION_NUMBERS", "REQUISITE_ERROR_CHART", "PREREQ_PETITION", "COURSE_WITHDRAWAL", "TRANSFER_CREDIT_FAQ", "TRANSFER_CREDIT_REPORT", "TRANSFER_TRANSCRIPT", "GRAD_APP_HOLD", "ACAD_CALENDAR"]
    },
    {
        name: "Career Center",
        description: "Resumes, internships, jobs, career planning.",
        rules: []
    },
    {
        name: "Disability Resources",
        description: "Accommodations, disabilities, testing accommodations, extra time.",
        rules: []
    },
    {
        name: "IT Help Desk",
        description: "Passwords, login problems, BroncoDirect/portal access, Wi-Fi, laptops, email accounts.",
        rules: []
    }
];

const OFFICE_NAMES = OFFICES.map(o => o.name);
const URGENCIES = ["high", "medium", "low"];

// Layer 1: safety rules. Always high urgency, never overridden.
const SAFETY_RULES = [
    {
        re: /(kill myself|suicid|end it all|end my life|don'?t see the point|can'?t keep going|hurt myself|self[- ]harm|want to die)/i,
        route: "Counseling & Psychological Services",
        category: "Mental health / crisis",
        flags: ["crisis language", "immediate escalation"]
    },
    {
        re: /(unsafe|harass|stalk|assault|threat|following me|abus)/i,
        route: "Dean of Students",
        category: "Safety / harassment",
        flags: ["personal safety"]
    },
    {
        re: /(evict|nowhere to (sleep|stay|go)|homeless|sleeping in my car|locked out.*(tonight|nowhere))/i,
        route: "Basic Needs Center",
        category: "Housing insecurity",
        flags: ["housing"]
    },
    {
        re: /(in the hospital|hospitali[sz]ed|passed away|died|funeral|family emergency|medical emergency)/i,
        route: "Dean of Students",
        category: "Family / medical emergency",
        flags: ["emergency"]
    }
];

// Layer 3: keyword fallback (used only when the LLM is unavailable).
const KEYWORD_RULES = [
    { re: /(food|meal|hungry|can'?t afford to eat)/i, urgency: "medium", route: "Basic Needs Center", category: "Food insecurity", flags: ["food insecurity"] },
    { re: /(anxi|stress|depress|overwhelm|can'?t sleep|lonely|panic)/i, urgency: "medium", route: "Counseling & Psychological Services", category: "Stress / anxiety", flags: ["wellbeing"] },
    { re: /(accommodat|disabilit|adhd|extra time)/i, urgency: "medium", route: "Disability Resources", category: "Accommodations", flags: [] },
    { re: /(fafsa|financial aid|scholarship|refund|loan|grant|pell|verification|\bsap\b|satisfactory academic)/i, urgency: "low", route: "Financial Aid", category: "Financial aid", flags: [] },
    { re: /(probation|academic notice|academic standing|notice contract|advising hold|change (my )?major|degree plan)/i, urgency: "low", route: "Academic Advising", category: "Academic standing / advising", flags: [] },
    { re: /(transcript|graduat|hold|register|registration|enroll|permission number|prereq|requisite|withdraw|transfer credit)/i, urgency: "low", route: "Registrar", category: "Records / registration", flags: [] },
    { re: /(resume|internship|job|career)/i, urgency: "low", route: "Career Center", category: "Career", flags: [] },
    { re: /(password|log ?in|portal|laptop|wi-?fi|email account|duo|broncodirect (is )?down)/i, urgency: "low", route: "IT Help Desk", category: "Technology", flags: [] }
];

const DEADLINE_RE = /(today|tonight|tomorrow|deadline|due|last day|asap|urgent|by friday|this week)/i;
const BUMP = { low: "medium", medium: "high", high: "high" };

function detectSafety(message) {
    return SAFETY_RULES.find(rule => rule.re.test(message)) || null;
}

function keywordTriage(message) {
    const rule = KEYWORD_RULES.find(r => r.re.test(message));
    if (!rule) {
        return {
            urgency: "low",
            route: "Academic Advising",
            category: "General inquiry",
            confidence: 0.5,
            flags: ["low confidence"],
            rationale: "No keyword rule matched; defaulted to Academic Advising."
        };
    }
    return {
        urgency: rule.urgency,
        route: rule.route,
        category: rule.category,
        confidence: 0.7,
        flags: [...rule.flags],
        rationale: `Keyword rule matched "${rule.category}".`
    };
}

// Map policy RULES ids (from document headers) to the office that owns them.
function officeForRules(rules = []) {
    for (const office of OFFICES) {
        if (rules.some(rule => office.rules.includes(rule))) {
            return office.name;
        }
    }
    return null;
}

const TRIAGE_SCHEMA = {
    type: "object",
    properties: {
        route: { type: "string", enum: OFFICE_NAMES },
        urgency: { type: "string", enum: URGENCIES },
        category: { type: "string" },
        confidence: { type: "number" },
        flags: { type: "array", items: { type: "string" } },
        rationale: { type: "string" }
    },
    required: ["route", "urgency", "category", "confidence", "flags", "rationale"]
};

function buildTriagePrompt(message, channel, hints) {
    const officeList = OFFICES
        .map(o => `- ${o.name}: ${o.description}`)
        .join("\n");

    const hintText = hints.length
        ? hints.map(h => `- ${h.title}${h.office ? ` (owned by ${h.office})` : ""}`).join("\n")
        : "- none";

    return `You triage student messages for Cal Poly Pomona advisors.

Choose exactly ONE office from this list:
${officeList}

Urgency (default to low; escalate only when the message clearly shows it):
- high: someone may be unsafe (crisis, self-harm, serious worry about another
  person's wellbeing), an emergency, losing housing now, or an action that must
  happen TODAY or the student loses enrollment, standing, or aid.
- medium: wellbeing or basic needs are affected but no one is in danger
  (stress, skipped meals, money running short), or a real problem must be
  fixed within the next several days.
- low: questions, how-to requests, eligibility questions, routine account or
  login problems, and planning ahead. Mentioning a date or deadline does NOT
  make a question urgent by itself.

Calibration examples:
- "How do I request an official transcript?" -> low
- "When does summer registration open?" -> low
- "My Wi-Fi keeps disconnecting in the library." -> low
- "I'm behind on rent and only have enough for groceries this week." -> medium
- "I've felt really down and isolated for weeks." -> medium
- "My registration hold has to be cleared by Monday or my classes get dropped." -> medium
- "Today is the last day to pay or my classes get cancelled and I can't pay." -> high
- "My friend texted me goodbye and isn't answering." -> high

Most relevant CPP policy documents (hints only, may be imperfect):
${hintText}

Channel: ${channel}
Student message: """${message}"""

Return JSON with: route (exact office name), urgency, category (2-4 words),
confidence (0 to 1), flags (short tags, may be empty), rationale (one sentence).`;
}

function sanitize(raw) {
    if (!raw || !OFFICE_NAMES.includes(raw.route) || !URGENCIES.includes(raw.urgency)) {
        return null;
    }
    const confidence = Number(raw.confidence);
    return {
        route: raw.route,
        urgency: raw.urgency,
        category: String(raw.category || "General inquiry").slice(0, 60),
        confidence: Number.isFinite(confidence) ? Math.min(1, Math.max(0, confidence)) : 0.6,
        flags: Array.isArray(raw.flags) ? raw.flags.map(String).slice(0, 5) : [],
        rationale: String(raw.rationale || "").slice(0, 400)
    };
}

async function llmTriage(message, channel, hints) {
    const content = await ollamaChat(
        [{ role: "user", content: buildTriagePrompt(message, channel, hints) }],
        { format: TRIAGE_SCHEMA, temperature: 0 }
    );
    return sanitize(JSON.parse(content));
}

// Main entry point. `retrieve` is optional (query) => sources[], used for hints.
async function triage(message, channel = "Chat", { retrieve } = {}) {
    const start = Date.now();
    let result;
    let method;
    let relatedSources = [];

    // Policy hints from the RAG index (cheap: one embedding call)
    if (retrieve) {
        try {
            relatedSources = (await retrieve(message, 3)).map(doc => ({
                title: doc.title,
                source: doc.source,
                score: doc.score,
                office: officeForRules(doc.rules)
            }));
        } catch (error) {
            console.warn("Triage retrieval failed:", error.message);
        }
    }

    const safety = detectSafety(message);

    if (safety) {
        // Layer 1: deterministic, no model call
        method = "safety-rule";
        result = {
            urgency: "high",
            route: safety.route,
            category: safety.category,
            confidence: 0.95,
            flags: [...safety.flags],
            rationale: `Safety rule matched (${safety.category}); escalated without waiting on the model.`
        };
    } else {
        try {
            // Layer 2: LLM classifier
            result = await llmTriage(message, channel, relatedSources);
            method = "llm";
            if (!result) {
                throw new Error("Model returned an invalid office or urgency.");
            }
        } catch (error) {
            // Layer 3: keyword fallback
            console.warn("LLM triage failed, using keyword rules:", error.message);
            result = keywordTriage(message);
            result.flags.push("model unavailable");
            method = "keyword-fallback";
        }
    }

    // The model weighs deadlines itself; only the keyword fallback needs a bump
    if (method === "keyword-fallback" && DEADLINE_RE.test(message) && result.urgency !== "high") {
        result.urgency = BUMP[result.urgency];
        result.flags.push("time-sensitive");
    }

    result.flags = [...new Set(result.flags)];

    return {
        ...result,
        method,
        relatedSources,
        triageTimeSec: Number(((Date.now() - start) / 1000).toFixed(1))
    };
}

module.exports = {
    OFFICES,
    OFFICE_NAMES,
    triage,
    detectSafety,
    keywordTriage,
    officeForRules
};

// Quick manual test: node routing.js "your message"
if (require.main === module) {
    const message = process.argv.slice(2).join(" ") ||
        "My FAFSA verification is still incomplete and classes start tomorrow.";
    const { retrieveDocuments } = require("./rag");
    triage(message, "Chat", { retrieve: retrieveDocuments })
        .then(result => console.log(JSON.stringify(result, null, 2)))
        .catch(error => {
            console.error(error);
            process.exitCode = 1;
        });
}
