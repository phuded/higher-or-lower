// End to end: a real server, a real (local) MongoDB in its own test database, and real
// WebSockets. Checks that moves and scores reach everyone at the table, that presence
// follows people coming and going, that reconnecting works, and that seats are protected.
// Skipped when no MongoDB is running on localhost:27017.
import {test, describe, before, after} from "node:test";
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import net from "node:net";
import WebSocket from "ws";
import mongoose from "mongoose";
import https from "node:https";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {execFileSync} from "node:child_process";

const PORT = 18000 + Math.floor(Math.random() * 1000);
const BASE = `http://127.0.0.1:${PORT}`;
const DB = `higherorlower_test_${process.pid}`;

const mongoUp = await new Promise(resolve => {
    const socket = net.connect(27017, "127.0.0.1", () => { socket.end(); resolve(true); });
    socket.on("error", () => resolve(false));
});

let server;

// A throwaway certificate for a stand-in push service on this machine (push services are
// always https). Only the test server trusts it. Without openssl the alerts test is skipped.
const pushCert = (() => {
    try {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hol-push-"));
        const keyFile = path.join(dir, "key.pem");
        const certFile = path.join(dir, "cert.pem");
        execFileSync("openssl", ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes", "-days", "1", "-subj", "/CN=127.0.0.1", "-addext", "subjectAltName=IP:127.0.0.1", "-keyout", keyFile, "-out", certFile], {stdio: "ignore"});
        return {certFile, key: fs.readFileSync(keyFile), cert: fs.readFileSync(certFile)};
    }
    catch (e) {
        return null;
    }
})();

async function api(path, {method = "GET", body, headers = {}} = {}) {

    const response = await fetch(BASE + path, {
        method,
        headers: {"Content-Type": "application/x-www-form-urlencoded", ...headers},
        body: body ? new URLSearchParams(body) : undefined
    });
    const text = await response.text();
    return {status: response.status, body: text ? JSON.parse(text) : null};
}

// A socket that keeps every message so tests can wait for the one they expect
function join(gameId, player, token) {

    const socket = new WebSocket(`ws://127.0.0.1:${PORT}/ws/${gameId}/${player}${token ? `?k=${token}` : ""}`);
    socket.inbox = [];
    socket.waiters = [];
    socket.on("message", data => {
        const text = data.toString();
        const message = text === "pong" ? "pong" : JSON.parse(text);
        socket.inbox.push(message);
        socket.waiters = socket.waiters.filter(waiter => !waiter(message));
    });
    return socket;
}

function waitFor(socket, match, what) {

    const found = socket.inbox.find(match);
    if (found) return Promise.resolve(found);

    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${what}`)), 4000);
        socket.waiters.push(message => {
            if (!match(message)) return false;
            clearTimeout(timer);
            resolve(message);
            return true;
        });
    });
}

const opened = socket => new Promise((resolve, reject) => {
    socket.once("open", resolve);
    socket.once("unexpected-response", (request, response) => reject(Object.assign(new Error("refused"), {status: response.statusCode})));
    socket.once("error", reject);
});

const presence = (...names) => message => Array.isArray(message.presence) && [...message.presence].sort().join() === names.sort().join();

describe("live game", {skip: !mongoUp && "MongoDB is not running on localhost:27017"}, () => {

    let game, access, anaToken;

    test("signing in: a new name signs up, the right PIN signs in, wrong PINs lock out", async () => {

        const signIn = (name, pin) => api("/api/session", {method: "POST", body: {name, pin}});

        assert.equal((await signIn("cat", "4321")).status, 201, "new name signs up");
        const again = await signIn("cat", "4321");
        assert.equal(again.status, 200);
        assert.ok(again.body.token);
        assert.equal(again.body.player.pinHash, undefined, "PIN hash never sent");
        assert.equal((await signIn("cat", "12")).status, 400, "PIN must be 4 digits");

        for (let i = 0; i < 5; i++) {
            assert.equal((await signIn("cat", "0000")).status, 401);
        }
        assert.equal((await signIn("cat", "4321")).status, 429, "locked after 5 wrong PINs, even with the right one");
        const elsewhere = await api("/api/session", {method: "POST", body: {name: "cat", pin: "4321"}, headers: {"X-Forwarded-For": "203.0.113.9"}});
        assert.equal(elsewhere.status, 200, "someone else's wrong guesses don't lock cat out on her own phone");

        const listed = await api("/api/players");
        assert.ok(!JSON.stringify(listed.body).includes("scrypt"), "no PIN hashes in the player list");
        assert.equal((await api("/api/players", {method: "POST", body: {name: "dan"}})).status, 410, "no sign-ups without a PIN");
    });

    test("creating a game needs you signed in as its creator", async () => {

        const body = [["name", "x"], ["owner", "ana"], ["players[]", "ana"], ["drinkType", "finger"], ["playAsAnyone", "false"], ["removeCards", "true"], ["wholePack", "false"], ["betAnyCard", "true"], ["limitBetsToOne", "false"]];

        assert.equal((await api("/api/games", {method: "POST", body})).status, 401);
    });

    test("signed in as yourself, you can rejoin your seat from a new device", async () => {

        const benSignIn = await api("/api/session", {method: "POST", body: {name: "ben", pin: "5678"}});
        const stranger = await api(`/api/games/${game._id}/players`, {method: "PUT", body: {"players[]": "ben"}});
        const asBen = await api(`/api/games/${game._id}/players`, {method: "PUT", headers: {"X-Player-Token": benSignIn.body.token}, body: {"players[]": "ben"}});
        const forged = await api(`/api/games/${game._id}/players`, {method: "PUT", headers: {"X-Player-Token": benSignIn.body.token.replace(/.$/, "x")}, body: {"players[]": "ana"}});

        assert.equal(stranger.status, 401);
        assert.equal(asBen.status, 200);
        assert.equal(asBen.body.access.seats.ben, access.seats.ben, "gets his seat token back");
        assert.ok([401, 409].includes(forged.status));
    });

    before(async () => {

        server = spawn(process.execPath, ["src/server.js"], {
            env: {...process.env, PORT: String(PORT), MONGO_DB: DB, NODE_ENV: "development", ADMIN_PLAYERS: "boss", ...(pushCert ? {NODE_EXTRA_CA_CERTS: pushCert.certFile} : {})},
            stdio: ["ignore", "pipe", "pipe"]
        });

        // Wait for the server to answer
        for (let i = 0; i < 100; i++) {
            try {
                if ((await fetch(BASE + "/management/health")).ok) break;
            } catch {
                // not up yet
            }
            await new Promise(resolve => setTimeout(resolve, 100));
        }

        const anaSignUp = await api("/api/session", {method: "POST", body: {name: "ana", pin: "1234"}});
        await api("/api/session", {method: "POST", body: {name: "ben", pin: "5678"}});
        assert.equal(anaSignUp.status, 201);
        anaToken = anaSignUp.body.token;

        const created = await api("/api/games", {method: "POST", headers: {"X-Player-Token": anaToken}, body: [
            ["name", "Live test"], ["owner", "ana"], ["players[]", "ana"], ["players[]", "ben"],
            ["drinkType", "finger"], ["playAsAnyone", "false"], ["removeCards", "true"],
            ["wholePack", "false"], ["betAnyCard", "true"], ["limitBetsToOne", "false"]
        ]});

        assert.equal(created.status, 200);
        game = created.body;
        access = created.body.access;
    });

    after(async () => {

        server?.kill();
        await mongoose.connect(`mongodb://127.0.0.1:27017/${DB}`);
        await mongoose.connection.dropDatabase();
        await mongoose.disconnect();
    });

    test("a socket without the seat's token is refused", async () => {

        const intruder = join(game._id, "ben", "not-the-token");
        await assert.rejects(opened(intruder), error => error.status === 403);
    });

    test("moves and scores reach everyone, and presence follows people", async () => {

        const ana = join(game._id, "ana", access.seats.ana);
        await opened(ana);
        await waitFor(ana, presence("ana"), "ana to see herself");

        const ben = join(game._id, "ben", access.seats.ben);
        await opened(ben);
        await waitFor(ana, presence("ana", "ben"), "ana to see ben arrive");

        // ana bets 2 and plays; ben must get the new card, the count, the turn and the scores
        const move = await api(`/api/games/${game._id}`, {
            method: "PUT",
            headers: {"X-Seat-Token": access.seats.ana},
            body: {bet: "2", guess: "true", playerName: "ana", loggedInPlayerName: "ana", cardsLeft: String(game.cardsLeft)}
        });
        assert.equal(move.status, 200);

        const update = await waitFor(ben, message => message.game?.cardsLeft === game.cardsLeft - 1, "ben to get ana's move");
        const anaStats = update.game.players.find(player => player.name === "ana").stats;

        assert.equal(update.game.currentPlayerName, "ben");
        assert.deepEqual(update.game.currentCard, move.body.currentCard);
        assert.equal(anaStats.guesses.length, 1);
        assert.equal(update.game.fingersToDrink, move.body.fingersToDrink);
        assert.ok(!JSON.stringify(update).includes(access.owner), "no tokens in live updates");

        // The mover gets it too, so a second device of theirs stays in step
        await waitFor(ana, message => message.game?.cardsLeft === game.cardsLeft - 1, "ana to get her own move");

        // ben's phone drops; ana sees him go, then come back when he reconnects
        ben.terminate();
        await waitFor(ana, presence("ana"), "ana to see ben leave");

        const benAgain = join(game._id, "ben", access.seats.ben);
        await opened(benAgain);
        await waitFor(ana, message => presence("ana", "ben")(message) && ana.inbox.indexOf(message) > ana.inbox.findIndex(presence("ana")), "ana to see ben return");

        // Heartbeat
        benAgain.send("ping");
        await waitFor(benAgain, message => message === "pong", "pong");

        // ben plays from his reconnected socket; ana gets it
        const second = await api(`/api/games/${game._id}`, {
            method: "PUT",
            headers: {"X-Seat-Token": access.seats.ben},
            body: {bet: "0", guess: "false", playerName: "ben", loggedInPlayerName: "ben", cardsLeft: String(game.cardsLeft - 1)}
        });
        assert.equal(second.status, 200);
        await waitFor(ana, message => message.game?.cardsLeft === game.cardsLeft - 2 && message.game.currentPlayerName === "ana", "ana to get ben's move");

        // Pausing: only the creator; no turns while paused; everyone rejoining resumes it
        const pauseAs = (headers, body) => api(`/api/games/${game._id}/pause`, {method: "PUT", headers, body});
        const rejoin = player => api(`/api/games/${game._id}/players`, {method: "PUT", headers: {"X-Seat-Token": access.seats[player]}, body: {"players[]": player}});

        assert.equal((await pauseAs({"X-Seat-Token": access.seats.ben}, {paused: "true"})).status, 403);
        assert.equal((await pauseAs({"X-Owner-Token": access.owner}, {paused: "true"})).status, 200);
        await waitFor(benAgain, message => message.game?.paused === true, "ben to see the pause");

        const pausedMove = await api(`/api/games/${game._id}`, {
            method: "PUT",
            headers: {"X-Seat-Token": access.seats.ana},
            body: {bet: "0", guess: "true", playerName: "ana", loggedInPlayerName: "ana"}
        });
        assert.equal(pausedMove.status, 409);
        assert.equal((await pauseAs({"X-Owner-Token": access.owner}, {paused: "false"})).status, 409, "can't continue while people are missing");

        assert.equal((await rejoin("ana")).body.paused, true, "still paused with ben missing");
        assert.equal((await rejoin("ben")).body.paused, false, "everyone back: game on");

        // Continue without someone: they leave the game but keep their stats
        await pauseAs({"X-Owner-Token": access.owner}, {paused: "true"});
        await rejoin("ana");
        const without = await pauseAs({"X-Owner-Token": access.owner}, {paused: "false", withoutMissing: "true"});
        const benSeat = without.body.players.find(player => player.name === "ben");
        assert.equal(without.body.paused, false);
        assert.equal(benSeat.active, false);
        assert.equal(benSeat.stats.guesses.length, 1);
        assert.equal(without.body.currentPlayerName, "ana");

        // Deleting the game tells everyone and closes their sockets
        const closed = new Promise(resolve => ana.once("close", resolve));
        const deleted = await api(`/api/games/${game._id}`, {method: "DELETE", headers: {"X-Owner-Token": access.owner}});
        assert.equal(deleted.status, 200);
        await waitFor(ana, message => message.deleted === true, "ana to hear the game was deleted");
        await closed;

        benAgain.terminate();
    });

    test("a guess only counts against the card the player's screen shows", async () => {

        const signUp = await api("/api/session", {method: "POST", body: {name: "cara", pin: "2468"}});
        const token = signUp.body.token;
        const body = [["name", "seen"], ["owner", "cara"], ["players[]", "cara"], ["drinkType", "finger"], ["playAsAnyone", "false"], ["removeCards", "true"], ["wholePack", "false"], ["betAnyCard", "true"], ["limitBetsToOne", "false"]];
        const created = await api("/api/games", {method: "POST", headers: {"X-Player-Token": token}, body});
        assert.equal(created.status, 200);
        const game = created.body;
        const seat = game.access.seats.cara;
        const card = game.currentCard;
        const turn = seenCard => api(`/api/games/${game._id}`, {method: "PUT", headers: {"X-Seat-Token": seat}, body: {guess: "false", bet: "0", playerName: "cara", loggedInPlayerName: "cara", cardsLeft: String(game.cardsLeft), seenCard}});

        const stale = await turn(`${card.value === 14 ? 2 : 14}-${card.suit}`);
        assert.equal(stale.status, 409, "a guess against a card the server isn't showing is refused");
        assert.equal(stale.body.cardChanged, true);

        const fresh = await turn(`${card.value}-${card.suit}`);
        assert.equal(fresh.status, 200);
        assert.equal(fresh.body.cardsLeft, game.cardsLeft - 1);
    });


    test("an admin player can delete any game; others can't", async () => {

        const owner = await api("/api/session", {method: "POST", body: {name: "olga", pin: "1357"}});
        const stranger = await api("/api/session", {method: "POST", body: {name: "sam", pin: "2468"}});
        const boss = await api("/api/session", {method: "POST", body: {name: "boss", pin: "9753"}});
        assert.equal(boss.body.admin, true);
        assert.equal(stranger.body.admin, false);
        assert.deepEqual((await api("/api/session", {headers: {"X-Player-Token": boss.body.token}})).body, {name: "boss", admin: true});

        const body = [["name", "doomed"], ["owner", "olga"], ["players[]", "olga"], ["drinkType", "finger"], ["playAsAnyone", "false"], ["removeCards", "true"], ["wholePack", "false"], ["betAnyCard", "true"], ["limitBetsToOne", "false"]];
        const game = (await api("/api/games", {method: "POST", headers: {"X-Player-Token": owner.body.token}, body})).body;

        assert.equal((await api(`/api/games/${game._id}`, {method: "DELETE", headers: {"X-Player-Token": stranger.body.token}})).status, 403, "a signed-in non-admin can't");
        assert.equal((await api(`/api/games/${game._id}`, {method: "DELETE", headers: {"X-Player-Token": boss.body.token.replace(/.$/, "x")}})).status, 403, "a forged admin token can't");
        assert.equal((await api(`/api/games/${game._id}`, {method: "DELETE", headers: {"X-Player-Token": boss.body.token}})).status, 200, "the admin can");
        assert.equal((await api(`/api/games/${game._id}`)).status, 404);
    });

    test("the creator leaving hands the table on; everyone leaving keeps the game", async () => {

        const sign = async name => (await api("/api/session", {method: "POST", body: {name, pin: "1122"}})).body.token;
        const [pat, quin] = [await sign("pat"), await sign("quin")];
        const body = [["name", "handover"], ["owner", "pat"], ["players[]", "pat"], ["drinkType", "finger"], ["playAsAnyone", "false"], ["removeCards", "true"], ["wholePack", "false"], ["betAnyCard", "true"], ["limitBetsToOne", "false"]];
        const game = (await api("/api/games", {method: "POST", headers: {"X-Player-Token": pat}, body})).body;
        const oldOwnerToken = game.access.owner;
        const joined = await api(`/api/games/${game._id}/players`, {method: "PUT", headers: {"X-Player-Token": quin}, body: {"players[]": "quin"}});
        assert.equal(joined.status, 200);

        const left = await api(`/api/games/${game._id}/players`, {method: "PUT", headers: {"X-Player-Token": pat}, body: {"playersToRemove[]": "pat"}});
        assert.equal(left.body.owner, "quin", "the next player takes over");
        assert.equal((await api(`/api/games/${game._id}/pause`, {method: "PUT", headers: {"X-Owner-Token": oldOwnerToken}, body: {paused: "true"}})).status, 403, "the old owner token stops working");
        assert.equal((await api(`/api/games/${game._id}/pause`, {method: "PUT", headers: {"X-Player-Token": quin}, body: {paused: "true"}})).status, 200, "the new owner can pause");

        const gone = await api(`/api/games/${game._id}/players`, {method: "PUT", headers: {"X-Player-Token": quin}, body: {"playersToRemove[]": "quin"}});
        assert.equal(gone.status, 200);
        const kept = await api(`/api/games/${game._id}`);
        assert.equal(kept.status, 200, "an empty game is kept, scores and all");

        const back = await api(`/api/games/${game._id}/players`, {method: "PUT", headers: {"X-Player-Token": pat}, body: {"players[]": "pat"}});
        assert.equal(back.status, 200, "and anyone can come back to it");
        assert.equal(back.body.currentPlayerName, "pat");
    });

    test("bets only on 6 to 10 unless any card is allowed; no joining a finished game", async () => {

        const ria = (await api("/api/session", {method: "POST", body: {name: "ria", pin: "3344"}})).body.token;
        const tom = (await api("/api/session", {method: "POST", body: {name: "tom", pin: "3344"}})).body.token;
        const body = [["name", "bets"], ["owner", "ria"], ["players[]", "ria"], ["drinkType", "finger"], ["playAsAnyone", "false"], ["removeCards", "true"], ["wholePack", "false"], ["betAnyCard", "false"], ["limitBetsToOne", "false"]];
        const game = (await api("/api/games", {method: "POST", headers: {"X-Player-Token": ria}, body})).body;
        const seat = game.access.seats.ria;
        const turn = async bet => {
            const now = (await api(`/api/games/${game._id}`)).body;
            const response = await api(`/api/games/${game._id}`, {method: "PUT", headers: {"X-Seat-Token": seat}, body: {guess: String(now.currentCard.value < 8), bet: String(bet), playerName: "ria", loggedInPlayerName: "ria"}});
            return {now, response};
        };

        let checkedOutside = false;
        for (let i = 0; i < 12; i++) {
            const now = (await api(`/api/games/${game._id}`)).body;
            const middle = now.currentCard.value >= 6 && now.currentCard.value <= 10;
            if (!middle && !checkedOutside) {
                assert.equal((await turn(2)).response.status, 400, "no bets on cards outside 6 to 10");
                checkedOutside = true;
            }
            assert.equal((await turn(middle ? 2 : 0)).response.status, 200, middle ? "bets allowed on 6 to 10" : "no-bet turns fine");
        }
        assert.ok(checkedOutside, "saw a card outside 6 to 10");
        assert.equal((await api(`/api/games/${game._id}`)).body.cardsLeft, 0);

        const late = await api(`/api/games/${game._id}/players`, {method: "PUT", headers: {"X-Player-Token": tom}, body: {"players[]": "tom"}});
        assert.equal(late.status, 409);
        assert.equal(late.body.over, true);
    });

    test("every drink adds to the player's total; the biggest stays a record", async () => {

        const signIn = await api("/api/session", {method: "POST", body: {name: "sue", pin: "3344"}});
        assert.ok(signIn.body.token, JSON.stringify(signIn.body));
        const sue = signIn.body.token;
        const body = [["name", "totals"], ["owner", "sue"], ["players[]", "sue"], ["drinkType", "finger"], ["playAsAnyone", "false"], ["removeCards", "true"], ["wholePack", "false"], ["betAnyCard", "true"], ["limitBetsToOne", "false"]];
        const created = await api("/api/games", {method: "POST", headers: {"X-Player-Token": sue}, body});
        assert.equal(created.status, 200, JSON.stringify(created.body));
        const game = created.body;
        const seat = game.access.seats.sue;

        let total = 0;
        let biggest = 0;
        for (let i = 0; i < 12; i++) {
            const response = await api(`/api/games/${game._id}`, {method: "PUT", headers: {"X-Seat-Token": seat}, body: {guess: String(i % 2 === 0), bet: "1", playerName: "sue", loggedInPlayerName: "sue"}});
            assert.equal(response.status, 200);
            total += response.body.fingersToDrink || 0;
            biggest = Math.max(biggest, response.body.fingersToDrink || 0);
        }
        assert.ok(total > 0, "sue drank at least once in 12 guesses");

        const {players} = (await api("/api/players?order-by=totalDrinks&dir=desc")).body;
        const me = players.find(player => player.name === "sue");
        assert.equal(me.totalDrinks, total);
        assert.equal(me.maxFingers, biggest);
    });

    test("turn alerts reach a player who isn't looking, and never one who is", {skip: !pushCert && "openssl is not installed"}, async () => {

        // A stand-in push service: records who each alert was for
        const received = [];
        const pushService = https.createServer({key: pushCert.key, cert: pushCert.cert}, (request, response) => {
            request.resume();
            request.on("end", () => {
                received.push(request.url.slice(1));
                response.writeHead(201).end();
            });
        });
        await new Promise(resolve => pushService.listen(0, "127.0.0.1", resolve));
        const pushBase = `https://127.0.0.1:${pushService.address().port}`;
        const phone = name => {
            const keys = crypto.createECDH("prime256v1");
            keys.generateKeys();
            return JSON.stringify({endpoint: `${pushBase}/${name}`, keys: {p256dh: keys.getPublicKey("base64url"), auth: crypto.randomBytes(16).toString("base64url")}});
        };
        const waitForAlert = async (name, count) => {
            for (let i = 0; i < 40 && received.filter(who => who === name).length < count; i++) await new Promise(resolve => setTimeout(resolve, 50));
            return received.filter(who => who === name).length;
        };

        try {
            const token = async name => (await api("/api/session", {method: "POST", body: {name, pin: "7788"}})).body.token;
            const pia = await token("pia");
            const raj = await token("raj");

            assert.equal((await api("/api/push/key")).status, 200);
            assert.equal((await api("/api/push/subscribe", {method: "POST", body: {subscription: phone("pia")}})).status, 401, "signed in only");
            assert.equal((await api("/api/push/subscribe", {method: "POST", headers: {"X-Player-Token": pia}, body: {subscription: JSON.stringify({endpoint: "http://example.com/x", keys: {p256dh: "a", auth: "b"}})}})).status, 400, "push services only");
            assert.equal((await api("/api/push/subscribe", {method: "POST", headers: {"X-Player-Token": pia}, body: {subscription: phone("pia")}})).status, 200);
            assert.equal((await api("/api/push/subscribe", {method: "POST", headers: {"X-Player-Token": raj}, body: {subscription: phone("raj")}})).status, 200);

            const listed = (await api("/api/players?num=100")).body.players.find(player => player.name === "pia");
            assert.equal(listed.pushSubscriptions, undefined, "a phone's push address is never sent out");

            const body = [["name", "alerts"], ["owner", "pia"], ["players[]", "pia"], ["players[]", "raj"], ["drinkType", "sip"], ["playAsAnyone", "false"], ["removeCards", "true"], ["wholePack", "false"], ["betAnyCard", "true"], ["limitBetsToOne", "false"]];
            const game = (await api("/api/games", {method: "POST", headers: {"X-Player-Token": pia}, body})).body;
            const rajSeat = (await api(`/api/games/${game._id}/players`, {method: "PUT", headers: {"X-Player-Token": raj}, body: {"players[]": "raj"}})).body.access.seats.raj;
            const piaSeat = game.access.seats.pia;
            const play = async (who, seat) => {
                const now = (await api(`/api/games/${game._id}`)).body;
                return api(`/api/games/${game._id}`, {method: "PUT", headers: {"X-Seat-Token": seat}, body: {guess: String(now.currentCard.value < 8), bet: "0", playerName: who, loggedInPlayerName: who}});
            };

            // Raj has the game open and on screen: no alert
            const rajSocket = join(game._id, "raj", rajSeat);
            await opened(rajSocket);
            await waitFor(rajSocket, message => message.presence?.includes("raj"), "raj online");
            assert.equal((await play("pia", piaSeat)).status, 200);
            assert.equal(await waitForAlert("raj", 1), 0, "looking at the game: no alert");

            // Pia isn't connected at all: alerted when it's her turn
            assert.equal((await play("raj", rajSeat)).status, 200);
            assert.equal(await waitForAlert("pia", 1), 1, "game closed: alerted");

            // Raj locks his phone: the socket stays open, but he gets an alert
            rajSocket.send("away");
            await new Promise(resolve => setTimeout(resolve, 100));
            assert.equal((await play("pia", piaSeat)).status, 200);
            assert.equal(await waitForAlert("raj", 1), 1, "phone locked: alerted");

            // Back on screen: no more alerts
            rajSocket.send("here");
            await new Promise(resolve => setTimeout(resolve, 100));
            assert.equal((await play("raj", rajSeat)).status, 200);
            assert.equal((await play("pia", piaSeat)).status, 200);
            assert.equal(await waitForAlert("raj", 2), 1, "back on screen: no alert");
            rajSocket.close();
        }
        finally {
            pushService.close();
        }
    });

    test("a handout goes to the player picked, once; a finished game's rematch is shared", async () => {

        const token = async name => (await api("/api/session", {method: "POST", body: {name, pin: "5566"}})).body.token;
        const kim = await token("kim");
        const lou = await token("lou");
        const body = [["name", "handouts"], ["owner", "kim"], ["players[]", "kim"], ["players[]", "lou"], ["drinkType", "shot"], ["playAsAnyone", "false"], ["removeCards", "true"], ["wholePack", "false"], ["betAnyCard", "true"], ["limitBetsToOne", "false"]];
        const created = await api("/api/games", {method: "POST", headers: {"X-Player-Token": kim}, body});
        assert.equal(created.status, 200);
        const game = created.body;
        assert.equal(game.giveDrinks, true, "on unless turned off");
        const joined = await api(`/api/games/${game._id}/players`, {method: "PUT", headers: {"X-Player-Token": lou}, body: {"players[]": "lou"}});
        assert.equal(joined.status, 200);

        // Nothing to hand out yet
        const early = await api(`/api/games/${game._id}/handout`, {method: "PUT", headers: {"X-Player-Token": kim}, body: {from: "kim", to: "lou"}});
        assert.equal(early.status, 409);

        // Play the short pack out; kim and lou alternate, guessing whatever's likelier
        const seats = {kim: game.access.seats.kim, lou: joined.body.access.seats.lou};
        let handoutSeen = false;
        for (let i = 0; i < 13; i++) {
            const now = (await api(`/api/games/${game._id}`)).body;
            if (now.cardsLeft === 0) break;
            const who = now.currentPlayerName;
            const turn = await api(`/api/games/${game._id}`, {method: "PUT", headers: {"X-Seat-Token": seats[who]}, body: {guess: String(now.currentCard.value < 8), bet: "0", playerName: who, loggedInPlayerName: who}});
            assert.equal(turn.status, 200);
            const pending = turn.body.pendingHandouts.find(handout => handout.from === who);
            if (pending && !handoutSeen) {
                handoutSeen = true;
                const other = who === "kim" ? "lou" : "kim";
                const self = await api(`/api/games/${game._id}/handout`, {method: "PUT", headers: {"X-Seat-Token": seats[who]}, body: {from: who, to: who}});
                assert.equal(self.status, 400, "can't hand drinks to yourself");
                const stolen = await api(`/api/games/${game._id}/handout`, {method: "PUT", headers: {"X-Seat-Token": seats[other]}, body: {from: who, to: other}});
                assert.equal(stolen.status, 403, "only the winner hands out their drinks");
                const given = await api(`/api/games/${game._id}/handout`, {method: "PUT", headers: {"X-Seat-Token": seats[who]}, body: {from: who, to: other}});
                assert.equal(given.status, 200);
                assert.equal(given.body.lastHandout.to, other);
                assert.equal(given.body.pendingHandouts.length, 0);
                assert.equal(given.body.players.find(player => player.name === who).stats.drinksGiven, pending.amount);
                const again = await api(`/api/games/${game._id}/handout`, {method: "PUT", headers: {"X-Seat-Token": seats[who]}, body: {from: who, to: other}});
                assert.equal(again.status, 409, "only once");
            }
        }

        const finished = (await api(`/api/games/${game._id}`)).body;
        assert.equal(finished.cardsLeft, 0);

        const outsider = await api(`/api/games/${game._id}/rematch`, {method: "POST", headers: {"X-Player-Token": await token("max")}, body: {player: "max"}});
        assert.equal(outsider.status, 403);

        const first = await api(`/api/games/${game._id}/rematch`, {method: "POST", headers: {"X-Player-Token": lou}, body: {player: "lou"}});
        assert.equal(first.status, 200);
        assert.equal(first.body.created, true);
        assert.equal(first.body.game.owner, "lou");
        assert.deepEqual(first.body.game.players.map(player => player.name), ["lou", "kim"]);
        assert.equal(first.body.game.drinkType, "shot");

        const second = await api(`/api/games/${game._id}/rematch`, {method: "POST", headers: {"X-Player-Token": kim}, body: {player: "kim"}});
        assert.equal(second.body.rematchId, first.body.rematchId, "everyone gets the same rematch");
        const kimIn = await api(`/api/games/${second.body.rematchId}/players`, {method: "PUT", headers: {"X-Player-Token": kim}, body: {"players[]": "kim"}});
        assert.equal(kimIn.status, 200);
    });

});
