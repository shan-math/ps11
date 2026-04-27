const express = require('express');
const path = require('path');
const { Engine } = require('json-rules-engine');
const axios = require('axios');
const { MongoClient } = require('mongodb');
const crypto = require('crypto');
const localRules = require('./rules.json');

const app = express();

app.use(express.json());

// 1. Point explicitly to the directory where index.js is sitting
const currentDir = __dirname; 

// 2. Serve static files (CSS/JS) from this folder
app.use(express.static(currentDir));

// 3. Register the HOME route FIRST before other logic
app.get('/', (req, res) => {
    const targetFile = path.join(currentDir, 'index.html');
    res.sendFile(targetFile, (err) => {
        if (err) {
            console.log("❌ UI ERROR: Looking for index.html at:", targetFile);
            res.status(404).send(`Cannot find index.html. Server is looking in: ${targetFile}`);
        } else {
            console.log("📂 Successfully served index.html");
        }
    });
});
const PORT = process.env.PORT || 3000;
const CLOUD_URL = "https://cloud-brain.onrender.com/analyze";
const MONGO_URI = "mongodb+srv://shanmathibubbly_db_user:WAhb2iWIhdYPEZ4S@ps11.ed5cswy.mongodb.net/?retryWrites=true&w=majority&appName=ps11";
const OTP_EXPIRY_MS = 5 * 60 * 1000;

const users = {
    "shanmathibubbly@gmail.com": { pin: "1234" },
    "2023cs0154@svce.ac.in": { pin: "5678" }
};

const sessions = new Map(); // token -> email
const otpStore = new Map(); // sessionToken -> { otp, expiresAt }

let nodemailer = null;
try {
    // Optional dependency: if unavailable, OTP is logged for demo usage.
    nodemailer = require('nodemailer');
} catch (_) {
    console.warn("⚠️ nodemailer not installed. OTP email delivery will use console fallback.");
}

function generateOtp() {
    return Math.floor(100000 + Math.random() * 900000).toString();
}

function isHighRiskTransaction(transaction) {
    return Number(transaction.amount) > 50000 || Boolean(transaction.isKnownMaliciousIP);
}

async function sendOtpEmail(toEmail, otp) {
    const smtpUser = process.env.SMTP_USER;
    const smtpPass = process.env.SMTP_PASS;

    if (nodemailer && smtpUser && smtpPass) {
        const transporter = nodemailer.createTransport({
            service: "gmail",
            auth: {
                user: smtpUser,
                pass: smtpPass
            }
        });

        await transporter.sendMail({
            from: smtpUser,
            to: toEmail,
            subject: "Branch MFA OTP Verification",
            text: `Your OTP is ${otp}. It expires in 5 minutes.`,
            html: `<p>Your OTP is <b>${otp}</b>. It expires in 5 minutes.</p>`
        });
        return;
    }

    console.log(`📧 [OTP FALLBACK] OTP for ${toEmail}: ${otp}`);
}

app.post('/auth/login', (req, res) => {
    const { email, pin } = req.body || {};
    const normalizedEmail = String(email || "").trim().toLowerCase();
    const enteredPin = String(pin || "").trim();

    if (!users[normalizedEmail] || users[normalizedEmail].pin !== enteredPin) {
        return res.status(401).json({ status: "DENIED", message: "Invalid email or PIN." });
    }

    const sessionToken = crypto.randomBytes(24).toString('hex');
    sessions.set(sessionToken, normalizedEmail);
    otpStore.delete(sessionToken);

    return res.status(200).json({
        status: "AUTHENTICATED",
        email: normalizedEmail,
        sessionToken
    });
});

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
    const sessionToken = req.headers['x-session-token'];
    const userEmail = sessions.get(sessionToken);
    let mfaVerified = false;

    if (!sessionToken || !userEmail) {
        return res.status(401).json({
            status: "AUTH_REQUIRED",
            message: "Please login with email and PIN."
        });
    }

    try {
        // STEP 0: MFA OTP for risky transactions
        if (isHighRiskTransaction(transaction)) {
            const submittedOtp = String(transaction.mfaOtp || "").trim();
            const otpRecord = otpStore.get(sessionToken);
            const now = Date.now();

            if (!submittedOtp) {
                const otp = generateOtp();
                otpStore.set(sessionToken, { otp, expiresAt: now + OTP_EXPIRY_MS });
                await sendOtpEmail(userEmail, otp);

                return res.status(401).json({
                    status: "MFA_REQUIRED",
                    reason: "High risk transaction detected. OTP sent to registered email.",
                    otpSentTo: userEmail
                });
            }

            if (!otpRecord || now > otpRecord.expiresAt || submittedOtp !== otpRecord.otp) {
                return res.status(401).json({
                    status: "MFA_FAILED",
                    reason: "Invalid or expired OTP."
                });
            }

            otpStore.delete(sessionToken);
            mfaVerified = true;
        }

        // STEP 1: Local DSL Check (The Edge)
        const { events } = await engine.run(transaction);
        const effectiveEvents = mfaVerified
            ? events.filter((event) => !["HIGH_VALUE_TRANSACTION", "FRAUD_BLOCK"].includes(event.type))
            : events;

        if (effectiveEvents.length > 0) {
            const decision = effectiveEvents[0].params.action;
            const message = effectiveEvents[0].params.message;
            
            console.log(`🛑 [EDGE BLOCK] at Branch ${transaction.location}: ${message}`);
            
            return res.status(403).json({
                status: decision,
                reason: message,
                location: `Edge Node @ ${transaction.location}`,
                triggered_rule: effectiveEvents[0].type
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

app.listen(PORT, '0.0.0.0', async () => {
    console.log(`🚀 SERVER ACTIVE`);
    console.log(`🏠 Local UI: http://localhost:${PORT}`);
    console.log(`🌐 Network UI: http://YOUR_IP_HERE:${PORT}`);
    
    await syncRulesFromCloud();
    // startBranchUI(); <--- REMOVE THIS CALL
});