import crypto from "crypto";

// Who may do what in a game.
//
// Every seat (player in a game) has a secret seat token, and the game's creator
// has an owner token. Tokens are handed out once (on create/join, or to the owner
// for invite links) and never appear in game data sent to other players.
//
// Games created before tokens existed have no owner token: they keep working
// with no checks, as they always did.

export function newToken() {

    return crypto.randomBytes(24).toString("base64url");
}

export function tokensMatch(expected, given) {

    if (!expected || !given) {
        return false;
    }

    const a = Buffer.from(String(expected));
    const b = Buffer.from(String(given));

    return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function isLegacyGame(game) {

    return !game.ownerToken;
}

export function findSeat(game, playerName) {

    return game.players.find(player => player.name === playerName);
}

export function holdsSeat(game, playerName, seatToken) {

    if (isLegacyGame(game)) {
        return true;
    }

    const seat = findSeat(game, playerName);

    return Boolean(seat) && tokensMatch(seat.seatToken, seatToken);
}

export function isOwner(game, ownerToken) {

    return isLegacyGame(game) || tokensMatch(game.ownerToken, ownerToken);
}

export function seatTokenFrom(req) {

    return req.get("X-Seat-Token") || "";
}

export function ownerTokenFrom(req) {

    return req.get("X-Owner-Token") || "";
}

// Admin-only actions (deleting players) need ADMIN_TOKEN; with none set they are off.
export function isAdmin(req) {

    return tokensMatch(process.env.ADMIN_TOKEN, req.get("X-Admin-Token"));
}

// Players who run the place (ADMIN_PLAYERS, comma-separated names): signed in with their own
// name and PIN, they can delete any game. Names are matched exactly.
export function isAdminPlayer(name) {

    if (!name) {
        return false;
    }

    return (process.env.ADMIN_PLAYERS || "").split(",").map(admin => admin.trim()).filter(Boolean).includes(name);
}

// Games from before seat tokens let anyone play as anyone. Give them tokens like new games:
// each player then gets their seat back by signing in with their name and PIN, and the
// creator gets the creator controls back the same way.
export async function upgradeOldGames(Game) {

    const old = await Game.find({$or: [{ownerToken: {$exists: false}}, {ownerToken: null}, {ownerToken: ""}]});

    for (const game of old) {

        game.ownerToken = newToken();
        game.players.forEach(player => {
            player.seatToken = newToken();
            player.claimed = false;
        });
        // Not a move in the game: leave "last played" alone
        await game.save({timestamps: false});
    }

    if (old.length) {
        console.log(`Gave seat tokens to ${old.length} game(s) from before sign-in`);
    }
}
