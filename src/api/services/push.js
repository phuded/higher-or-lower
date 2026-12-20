import mongoose from "mongoose";
import webpush from "web-push";
import Player from "../models/player.js";
import {isWatching} from "./realtime.js";
import {playerFrom} from "./session.js";

// "Your turn" alerts for phones with the game closed (Web Push).
//
// The keys that sign alerts live in the database, like the sign-in key, so a redeploy
// keeps every phone's alerts working. Each player keeps a few subscriptions (one per
// phone or browser). An alert is only sent to someone who isn't looking at the game.

const MAX_PER_PLAYER = 5;
let publicKey = null;

export async function loadPushKeys() {

    const settings = mongoose.connection.db.collection("settings");
    let found = await settings.findOne({_id: "push"});

    if (!found) {
        const fresh = webpush.generateVAPIDKeys();
        await settings.updateOne({_id: "push"}, {$setOnInsert: fresh}, {upsert: true});
        found = await settings.findOne({_id: "push"});
    }

    // The contact push services can reach about this sender: the project's page
    webpush.setVapidDetails("https://github.com/phuded/higher-or-lower", found.publicKey, found.privateKey);
    publicKey = found.publicKey;
}

export function getPushKey(req, res) {

    return publicKey ? res.send({publicKey}) : res.status(503).send({error: "Alerts aren't ready"});
}

function subscriptionFrom(body) {

    let value = body?.subscription;

    try {
        value = typeof value === "string" ? JSON.parse(value) : value;
    }
    catch (e) {
        return null;
    }

    const endpoint = String(value?.endpoint || "");
    const p256dh = String(value?.keys?.p256dh || "");
    const auth = String(value?.keys?.auth || "");

    // Push services only: a phone hands us an https address at its own push service
    if (!/^https:\/\//.test(endpoint) || endpoint.length > 1000 || !p256dh || !auth || p256dh.length > 200 || auth.length > 100) {
        return null;
    }

    return {endpoint, keys: {p256dh, auth}};
}

export async function subscribe(req, res) {

    const name = playerFrom(req);

    if (!name) {
        return res.status(401).send({error: "Sign in to get alerts"});
    }

    const subscription = subscriptionFrom(req.body);

    if (!subscription) {
        return res.status(400).send({error: "Invalid subscription"});
    }

    // A phone alerts whoever turned alerts on last (a shared phone changes hands)
    await Player.updateMany({name: {$ne: name}}, {$pull: {pushSubscriptions: {endpoint: subscription.endpoint}}});
    await Player.updateOne({name}, {$pull: {pushSubscriptions: {endpoint: subscription.endpoint}}});
    await Player.updateOne({name}, {$push: {pushSubscriptions: {$each: [{...subscription, createdAt: new Date()}], $slice: -MAX_PER_PLAYER}}});

    return res.send({ok: true});
}

export async function unsubscribe(req, res) {

    const name = playerFrom(req);
    const endpoint = String(req.body?.endpoint || "");

    if (!name) {
        return res.status(401).send();
    }

    await Player.updateOne({name}, {$pull: {pushSubscriptions: {endpoint}}});

    return res.send({ok: true});
}

// Send an alert to a player's phones, unless they're looking at this game right now
export async function alertPlayer(gameId, playerName, message) {

    if (!publicKey || !playerName || isWatching(gameId, playerName)) {
        return 0;
    }

    let player;

    try {
        player = await Player.findOne({name: playerName}).select("+pushSubscriptions").lean();
    }
    catch (e) {
        return 0;
    }

    const subscriptions = player?.pushSubscriptions || [];
    const payload = JSON.stringify({url: `/${gameId}/`, tag: `game-${gameId}`, ...message});
    let sent = 0;

    await Promise.all(subscriptions.map(async (subscription) => {

        try {
            await webpush.sendNotification({endpoint: subscription.endpoint, keys: subscription.keys}, payload, {TTL: 3600, urgency: "high"});
            sent++;
        }
        catch (e) {
            // Gone for good (alerts turned off, app removed): forget it
            if (e.statusCode === 404 || e.statusCode === 410) {
                await Player.updateOne({name: playerName}, {$pull: {pushSubscriptions: {endpoint: subscription.endpoint}}}).catch(() => {});
            }
            else {
                console.log("Push to " + playerName + " failed: " + (e.statusCode || e.message));
            }
        }
    }));

    return sent;
}
