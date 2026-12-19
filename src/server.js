import bodyParser from "body-parser";
import express from "express";
import routes from "./api/routes/routes";
import path from "path";
import config from "../config.json";
import mongoose from "mongoose";
import http from "http";
import WebSocketServer from "websocket";
import "@babel/polyfill";
import {addConnection, removeConnection} from "./api/services/realtime";
import rateLimit from "express-rate-limit";
import Game from "./api/models/game";
import {holdsSeat} from "./api/services/access";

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
app.post("/api/players", limit(60 * 60 * 1000, 30));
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
mongoose.connect((process.env.MONGO_URL || global.config.url) + "/" + global.config.dbString);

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

mongoose.connection.once('open', function() {

    console.log('Successfully connected to mongodb');

    server.listen(port);

    console.log("Started on port: " + port);
});

// Create the Web Socket server
const wsServer = new WebSocketServer.server({
    httpServer: server
});

// WebSocket server: /ws/<gameId>/<playerName>
wsServer.on('request', async function(request) {

    const parts = request.resourceURL.pathname.split("/").filter(Boolean);

    if (parts.length !== 3 || parts[0] !== "ws") {

        return request.reject(404, "Unknown socket path");
    }

    const gameId = parts[1];
    const playerName = decodeURIComponent(parts[2]);

    // Only someone holding the seat counts as "here" and gets live updates
    let game;

    try {
        game = await Game.findById(gameId, {ownerToken: 1, "players.name": 1, "players.seatToken": 1}).lean();
    }
    catch (e) {
        game = null;
    }

    if (!game) {

        return request.reject(404, "No such game");
    }

    if (!holdsSeat(game, playerName, request.resourceURL.query.k)) {

        return request.reject(403, "Not your seat");
    }

    const connection = request.accept(null, request.origin);

    addConnection(gameId, playerName, connection);

    console.log("Added WS client for game: " + gameId + " - " + playerName);

    // Clients send "ping" as a heartbeat so they can spot a dead connection quickly
    connection.on('message', function(message) {

        if (message.type === 'utf8' && message.utf8Data === "ping") {

            connection.sendUTF("pong");
        }
    });

    connection.on('close', function() {

        removeConnection(gameId, playerName, connection);

        console.log("Removed WS client for game: " + gameId + " - " + playerName);
    });
});
