const { Engine } = require('json-rules-engine');
const axios = require('axios');
const { MongoClient } = require('mongodb');
const localRules = require('./rules.json'); // Fallback rules
const express = require('express');
const app = express();

app.use(express.json());

const PORT = process.env.PORT || 3000;
const CLOUD_URL = "https://cloud-brain.onrender.com/analyze";
const MONGO_URI = "mongodb+srv://shanmathibubbly_db_user:WAhb2iWIhdYPEZ4S@ps11.ed5cswy.mongodb.net/?retryWrites=true&w=majority&appName=ps11";

// 1. GLOBAL ENGINE VARIABLE
let engine = new Engine(localRules);

// 2. FUNCTION TO SYNC RULES FROM CLOUD (MongoDB)
async function syncRulesFromCloud() {
    const client = new MongoClient(MONGO_URI);
    try {
        await client.connect();
        const database = client.db('fraud_db');
        const remoteRules = await database.collection('rules').find({}).toArray();

        if (remoteRules.length > 0) {
            // Re-initialize engine with Cloud rules if they exist
            engine = new Engine(remoteRules);
            console.log(`🔄 [CLOUD SYNC] Branch ${PORT} updated with latest Cloud DSL rules.`);
        } else {
            console.log("⚠️ No remote rules found. Using local fallback rules.");
        }
    } catch (error) {
        console.error("❌ Cloud Rule Sync Failed. Staying with local rules.", error.message);
    } finally {
        await client.close();
    }
}
// NEW ENDPOINT: Fetch logs from the "logs" collection only
app.get('/api/dashboard-data', async (req, res) => {
    const client = new MongoClient(MONGO_URI);
    try {
        await client.connect();
        const database = client.db('fraud_db');
        const logsCollection = database.collection('logs');
        
        const logs = await logsCollection
            .find({})
            .sort({ timestamp: -1 })
            .limit(50)
            .toArray();
            
        // SUCCESS LOG: Confirms data was found and sent
        console.log(`✅ [DASHBOARD SYNC] Successfully fetched ${logs.length} logs from Atlas.`);
        
        res.status(200).json(logs);
    } catch (error) {
        console.error("❌ MongoDB Fetch Error:", error.message);
        res.status(500).json({ error: "Failed to fetch logs from Atlas" });
    } finally {
        await client.close();
    }
});
// 3. THE EDGE DETECTION ENDPOINT
app.post('/process-transaction', async (req, res) => {
    const transaction = req.body;

    try {
        // STEP 1: Local DSL Check (The Edge)
        const { events } = await engine.run(transaction);

        if (events.length > 0) {
            const decision = events[0].params.action;
            const message = events[0].params.message;

            console.log(`🛑 [EDGE BLOCK] at Branch ${transaction.location}: ${message}`);

            return res.status(403).json({
                status: decision,
                reason: message,
                location: `Edge Node @ ${transaction.location}`,
                triggered_rule: events[0].type
            });
        }

        // STEP 2: Forwarding to Central Cloud (The Network part)
        console.log(`🔗 [EDGE PASS] Forwarding Tx ${transaction.transactionId} from ${transaction.location} to Cloud...`);

        const cloudResponse = await axios.post(CLOUD_URL, transaction);

        // STEP 3: Combine Results
        res.status(200).json({
            status: "PROCESSED",
            edge_result: "PASSED",
            cloud_verdict: cloudResponse.data.verdict,
            risk_score: cloudResponse.data.risk_score,
            message: "Transaction analyzed by local and central layers."
        });

    } catch (error) {
        console.error("❌ Cloud Connection Failed!");
        res.status(500).json({
            error: "Cloud is offline. Edge node cannot verify high-level risk.",
            edge_status: "PASSED_BUT_INCOMPLETE"
        });
    }
});

const readline = require('readline');

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

function startBranchUI() {
    console.log(`\n--- 🏦 BRANCH LOGIN: ${process.env.LOCATION || 'Global'} ---`);
    rl.question('Enter Staff PIN: ', (pin) => {
        if (pin === '1234') { // Simple login for demo
            console.log("✅ Login Successful!");
            showTransactionMenu();
        } else {
            console.log("❌ Invalid PIN. Try again.");
            startBranchUI();
        }
    });
}

function showTransactionMenu() {
    console.log("\n--- NEW TRANSACTION ---");
    rl.question('Enter Amount: ', (amt) => {
        rl.question('Enter Source IP: ', async (ip) => {
            const currentPort = process.env.PORT || 3000; // Force capture the port

            const tx = {
                transactionId: `TX-${Math.floor(Math.random() * 10000)}`,
                amount: parseFloat(amt),
                location: process.env.LOCATION || "Branch-Node",
                ip: ip,
                isKnownMaliciousIP: (ip === "10.0.0.66") // This triggers your new rule
            };

            console.log("\n📡 Processing local check...");

            try {
                // Using 127.0.0.1 is safer than 'localhost' for local routing
                const response = await axios.post(`http://127.0.0.1:${currentPort}/process-transaction`, tx);

                console.log("-----------------------------------------");
                console.log("🟢 RESULT:", response.data.message);
                console.log("✅ CLOUD VERDICT:", response.data.cloud_verdict);
                console.log("✅ RISK SCORE:", response.data.risk_score);
                console.log("-----------------------------------------");

            } catch (err) {
                console.log("-----------------------------------------");
                // If it's a 403, it means the Edge Blocked it (as intended!)
                if (err.response && err.response.status === 403) {
                    console.log("🛑 FRAUD BLOCKED AT EDGE");
                    console.log("🔴 REASON:", err.response.data.reason);
                } else {
                    console.log("🔴 ERROR DETAIL:", err.message);
                    console.log("🔴 RESULT: System Error - Check if server is fully started.");
                }
                console.log("-----------------------------------------");
            }

            showTransactionMenu(); // Loop back for next transaction
        });
    });
}

// Start UI after rule sync
app.listen(PORT, '0.0.0.0', async () => {
    console.log(`🏢 Branch Edge Node running on port ${PORT}`);
    await syncRulesFromCloud();
    startBranchUI(); // Trigger the UI
});