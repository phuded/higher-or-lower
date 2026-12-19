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

const app = express();
const port = process.env.PORT || 8080;

app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));

app.use(express.static(path.join(__dirname, '../public')))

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
wsServer.on('request', function(request) {

    const parts = request.resourceURL.pathname.split("/").filter(Boolean);

    if (parts.length !== 3 || parts[0] !== "ws") {

        return request.reject(404, "Unknown socket path");
    }

    const gameId = parts[1];
    const playerName = decodeURIComponent(parts[2]);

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
