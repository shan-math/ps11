const express = require('express');
const { Engine } = require('json-rules-engine');
const axios = require('axios');
const { MongoClient } = require('mongodb');
const localRules = require('./rules.json'); // Fallback rules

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

// 4. STARTUP SEQUENCE
app.listen(PORT, async () => {
    console.log(`🏢 Branch Edge Node running on port ${PORT}`);
    // Sync rules from MongoDB immediately on startup
    await syncRulesFromCloud();
});