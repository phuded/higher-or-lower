// Live game updates over WebSockets.
//
// Each game keeps every open connection per player, so a player can have the
// game open on two devices, and a reconnect never drops the newer connection
// when the old one finally closes.

const games = new Map(); // gameId -> Map(playerName -> Set(connection))

export function addConnection(gameId, playerName, connection) {

    if (!games.has(gameId)) {
        games.set(gameId, new Map());
    }

    const players = games.get(gameId);
    const wasOnline = players.has(playerName);

    if (!wasOnline) {
        players.set(playerName, new Set());
    }

    players.get(playerName).add(connection);

    // Tell the new connection who is here, and everyone else if this player just came online
    send(connection, {presence: onlinePlayers(gameId)});

    if (!wasOnline) {
        broadcastPresence(gameId);
    }
}

export function removeConnection(gameId, playerName, connection) {

    const players = games.get(gameId);
    const connections = players?.get(playerName);

    if (!connections || !connections.delete(connection)) {
        return;
    }

    if (connections.size === 0) {

        players.delete(playerName);

        if (players.size === 0) {
            games.delete(gameId);
            return;
        }

        broadcastPresence(gameId);
    }
}

// Has the game open and on screen on some device (a phone that's locked or in another
// app says "away" first, so it gets an alert instead)
export function isWatching(gameId, playerName) {

    const connections = games.get(gameId)?.get(playerName);

    return Boolean(connections) && [...connections].some((connection) => connection.readyState === 1 && connection.visible !== false);
}

export function onlinePlayers(gameId) {

    return [...(games.get(gameId)?.keys() || [])];
}

export function broadcast(gameId, payload) {

    const players = games.get(gameId);

    if (!players) {
        return;
    }

    const message = JSON.stringify(payload);

    players.forEach((connections) => {
        connections.forEach((connection) => send(connection, message));
    });
}

// The game was deleted: tell everyone, then close their connections
export function closeGame(gameId) {

    const players = games.get(gameId);

    if (!players) {
        return;
    }

    broadcast(gameId, {deleted: true});

    games.delete(gameId);

    players.forEach((connections) => {
        connections.forEach((connection) => connection.close(1000, "Game deleted"));
    });
}

function broadcastPresence(gameId) {

    broadcast(gameId, {presence: onlinePlayers(gameId)});
}

function send(connection, message) {

    if (connection.readyState !== 1) { // 1 = OPEN
        return;
    }

    try {
        connection.send(typeof message === "string" ? message : JSON.stringify(message));
    }
    catch (e) {
        console.log("WS send failed: " + e.message);
    }
}
