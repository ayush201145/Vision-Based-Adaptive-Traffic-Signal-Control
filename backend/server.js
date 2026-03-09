const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const { spawn } = require('child_process');
const path = require('path');
const cors = require('cors');
const multer = require('multer');
const fs = require('fs');

const app = express();
app.use(cors());
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

const uploadDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir);

// Non-blocking storage
const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, uploadDir),
    filename: (req, file, cb) => cb(null, file.fieldname + '_' + Date.now() + '.mp4')
});
const upload = multer({ storage: storage });

let clients = [];
wss.on('connection', (ws) => {
    clients.push(ws);
    ws.on('close', () => clients = clients.filter(c => c !== ws));
});

// We keep track of the running AI engine here
let pythonProcess = null;

app.post('/upload', upload.any(), (req, res) => {
    console.log("📥 New video feeds received. Initializing VATSC Engine...");

    // 1. KILL the old Python process if it is still running or stuck
    if (pythonProcess) {
        console.log("🛑 Terminating previous Python instance...");
        pythonProcess.kill();
        pythonProcess = null;
    }

    // 2. SPAWN a fresh Python process for this specific run
    const pythonPath = path.join(__dirname, '../ml_services/inference_engine.py');
    pythonProcess = spawn('python', [pythonPath]);

    // 3. BROADCAST Python's output to the React frontend
    pythonProcess.stdout.on('data', (data) => {
        const lines = data.toString().split('\n');
        lines.forEach(line => {
            if (line.trim().startsWith('{')) {
                const message = line.trim();
                clients.forEach(c => c.readyState === WebSocket.OPEN && c.send(message));
            }
        });
    });

    pythonProcess.stderr.on('data', (data) => {
        console.error(`PY-LOG: ${data}`);
    });

    pythonProcess.on('close', (code) => {
        console.log(`✅ Python engine finished and exited with code ${code}`);
        pythonProcess = null; // Clear it out so it's ready for next time
    });

    res.status(200).json({ status: 'success', message: 'Engine started' });
});

server.listen(8000, () => console.log("🚀 CityPulse-X Server Running on Port 8000"));