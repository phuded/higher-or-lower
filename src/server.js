import bodyParser from "body-parser";
import express from "express";
import fs from "fs";
import http from "http";
import mongoose from "mongoose";
import path from "path";
import {fileURLToPath} from "url";
import {WebSocketServer} from "ws";
import {rateLimit} from "express-rate-limit";
import routes from "./api/routes/routes.js";
import Game from "./api/models/game.js";
import {addConnection, removeConnection} from "./api/services/realtime.js";
import {holdsSeat, upgradeOldGames} from "./api/services/access.js";
import {loadSessionSecret} from "./api/services/session.js";
import {loadPushKeys} from "./api/services/push.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const config = JSON.parse(fs.readFileSync(path.join(__dirname, "../config.json"), "utf8"));

const app = express();
const port = process.env.PORT || 8080;

// Behind Caddy: use the client's address from X-Forwarded-For (one proxy hop)
app.set("trust proxy", 1);

app.use(bodyParser.json({limit: "20kb"}));
app.use(bodyParser.urlencoded({ extended: true }));

app.use(express.static(path.join(__dirname, '../public')))

// Rate limits per IP address. Generous for a table of friends on one Wi-Fi, tight enough to stop abuse.
const limit = (windowMs, max, options = {}) => rateLimit({windowMs, limit: max, standardHeaders: "draft-8", legacyHeaders: false, message: {error: "Too many requests, slow down"}, ...options});

app.use("/api", limit(5 * 60 * 1000, 1500));
app.use("/api", limit(60 * 1000, 120, {skip: (req) => req.method === "GET"}));
app.post("/api/session", limit(15 * 60 * 1000, 30));
app.post("/api/games", limit(60 * 60 * 1000, 60));

//register the route
routes(app);

app.use("/:gameId", express.static(path.join(__dirname, '../public')));
app.use("/:gameId/:playerName", express.static(path.join(__dirname, '../public')));

// Generic 404 response for invalid URLs
app.use(function(req, res) {
    res.status(404).send({url: req.originalUrl + ' not found'})
});

const server = http.createServer();

// Also mount the app here
server.on('request', app);

let env = process.env.NODE_ENV;

if(!env){

    env = "production";
}

console.log("Env: " + env);

global.config = config[env];

// MONGO_URL overrides config.json, e.g. mongodb://mongo:27017 in docker-compose
// MONGO_DB overrides the database name (the tests use their own)
mongoose.connect((process.env.MONGO_URL || global.config.url) + "/" + (process.env.MONGO_DB || global.config.dbString));

// If the database stays unreachable, exit so Docker restarts the app with a clean connection
let dbDownTimer = null;

mongoose.connection.on("disconnected", function() {

    console.error("MongoDB disconnected");

    dbDownTimer = dbDownTimer || setTimeout(function() {

        console.error("MongoDB unreachable for 60s, exiting so the container restarts");
        process.exit(1);
    }, 60 * 1000);
});

mongoose.connection.on("connected", function() {

    clearTimeout(dbDownTimer);
    dbDownTimer = null;
});

// A bug in one request shouldn't leave the server half-alive: log it, and let Docker restart on a crash
process.on("unhandledRejection", function(reason) {

    console.error("Unhandled promise rejection:", reason);
});

process.on("uncaughtException", function(error) {

    console.error("Uncaught exception, exiting:", error);
    process.exit(1);
});

mongoose.connection.once('open', async function() {

    await loadSessionSecret();
    await loadPushKeys();
    await upgradeOldGames(Game);


    console.log('Successfully connected to mongodb');

    server.listen(port);

    console.log("Started on port: " + port);
});

// WebSocket server: /ws/<gameId>/<playerName>?k=<seat token>
const wsServer = new WebSocketServer({noServer: true, maxPayload: 1024});

function refuse(socket, status, text) {

    socket.end(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}

server.on("upgrade", async function(request, socket, head) {

    socket.on("error", () => socket.destroy());

    const url = new URL(request.url, "http://localhost");
    const parts = url.pathname.split("/").filter(Boolean);

    if (parts.length !== 3 || parts[0] !== "ws") {

        return refuse(socket, 404, "Not Found");
    }

    let gameId, playerName;

    try {
        gameId = decodeURIComponent(parts[1]);
        playerName = decodeURIComponent(parts[2]);
    }
    catch (e) {
        return refuse(socket, 400, "Bad Request");
    }

    // Only someone holding the seat counts as "here" and gets live updates
    let game;

    try {
        game = await Game.findById(gameId, {ownerToken: 1, "players.name": 1, "players.seatToken": 1}).lean();
    }
    catch (e) {
        game = null;
    }

    if (!game) {

        return refuse(socket, 404, "Not Found");
    }

    if (!holdsSeat(game, playerName, url.searchParams.get("k"))) {

        return refuse(socket, 403, "Forbidden");
    }

    wsServer.handleUpgrade(request, socket, head, function(connection) {

        connection.isAlive = true;

        addConnection(gameId, playerName, connection);

        console.log("Added WS client for game: " + gameId + " - " + playerName);

        connection.on("pong", function() {

            connection.isAlive = true;
        });

        // Clients send "ping" as a heartbeat so they can spot a dead connection quickly
        connection.on("message", function(data, isBinary) {

            connection.isAlive = true;

            const text = isBinary ? "" : data.toString();

            if (text === "ping") {

                connection.send("pong");
            }
            // The page went into the background, or came back
            else if (text === "away" || text === "here") {

                connection.visible = text === "here";
            }
        });

        connection.on("close", function() {

            removeConnection(gameId, playerName, connection);

            console.log("Removed WS client for game: " + gameId + " - " + playerName);
        });

        connection.on("error", function(error) {

            console.error("WS error for " + gameId + " - " + playerName + ": " + error.message);
        });
    });
});

// Server-side heartbeat: drop phones that vanished without closing (so presence stays honest)
const sweep = setInterval(function() {

    wsServer.clients.forEach(function(connection) {

        if (!connection.isAlive) {

            return connection.terminate();
        }

        connection.isAlive = false;
        connection.ping();
    });
}, 30 * 1000);

server.on("close", () => clearInterval(sweep));
