import crypto from "crypto";
import mongoose from "mongoose";
import Player from "../models/player.js";
import {isAdminPlayer, tokensMatch} from "./access.js";

// Sign in with a name and a 4-digit PIN. One step for everyone:
// - a new name signs you up with that PIN,
// - an existing name needs its PIN,
// - an existing player from before PINs sets theirs the first time.
// You get back a player token that proves who you are on this device.

export const NAME_PATTERN = /^[^\s/?#%\\]{1,8}$/;
const PIN_PATTERN = /^\d{4}$/;
const TOKEN_DAYS = 365;
const MAX_FAILS = 5;
const LOCK_MS = 15 * 60 * 1000;

// Wrong PINs are counted per name *and* network address: someone guessing at your name
// locks out their own phone, not you on yours
const fails = new Map();   // "name|ip" -> {count, until}

let secret = null;

// The key that signs player tokens lives in the database, so restarts and redeploys keep everyone signed in
export async function loadSessionSecret() {

    const settings = mongoose.connection.db.collection("settings");
    const found = await settings.findOne({_id: "session"});

    if (found) {
        secret = found.secret;
        return;
    }

    const fresh = crypto.randomBytes(32).toString("base64url");
    await settings.updateOne({_id: "session"}, {$setOnInsert: {secret: fresh}}, {upsert: true});
    secret = (await settings.findOne({_id: "session"})).secret;
}

function sign(payload) {

    return crypto.createHmac("sha256", secret).update(payload).digest("base64url");
}

export function playerToken(name) {

    const payload = `${Buffer.from(name).toString("base64url")}.${Date.now() + TOKEN_DAYS * 86400000}`;
    return `${payload}.${sign(payload)}`;
}

// The player a request's X-Player-Token proves, or null
export function playerFrom(req) {

    const token = req.get("X-Player-Token") || "";
    const [name64, expires, signature] = token.split(".");

    if (!secret || !name64 || !expires || !signature) {
        return null;
    }

    if (!tokensMatch(sign(`${name64}.${expires}`), signature) || Number(expires) < Date.now()) {
        return null;
    }

    return Buffer.from(name64, "base64url").toString();
}

function hashPin(pin) {

    const salt = crypto.randomBytes(16).toString("base64url");
    const hash = crypto.scryptSync(pin, salt, 32).toString("base64url");
    return `scrypt$${salt}$${hash}`;
}

function pinMatches(pin, stored) {

    const [, salt, hash] = String(stored).split("$");

    if (!salt || !hash) {
        return false;
    }

    return tokensMatch(crypto.scryptSync(pin, salt, 32).toString("base64url"), hash);
}

export async function signIn(req, res) {

    const name = String(req.body?.name || "").trim().toLowerCase();
    const pin = String(req.body?.pin || "");

    if (!NAME_PATTERN.test(name) || name.startsWith("player")) {

        return res.status(400).send({error: "Names are up to 8 characters, with no spaces."});
    }

    if (!PIN_PATTERN.test(pin)) {

        return res.status(400).send({error: "Your PIN is 4 digits."});
    }

    const failKey = `${name}|${req.ip}`;
    const lock = fails.get(failKey);

    if (lock && lock.count >= MAX_FAILS && lock.until > Date.now()) {

        return res.status(429).send({error: "Too many wrong PINs. Try again in 15 minutes."});
    }

    let player = await Player.findOne({name}).select("+pinHash");

    if (!player) {

        try {
            player = await Player.create({name, pinHash: hashPin(pin)});
        }
        catch (e) {

            // Someone took the name a moment ago
            return res.status(409).send({error: "That name was just taken. Try signing in again."});
        }

        return res.status(201).send({player, token: playerToken(name), created: true, admin: isAdminPlayer(name)});
    }

    if (!player.pinHash) {

        player.pinHash = hashPin(pin);
        await player.save();

        return res.send({player, token: playerToken(name), pinSet: true, admin: isAdminPlayer(name)});
    }

    if (!pinMatches(pin, player.pinHash)) {

        const entry = lock && lock.until > Date.now() ? lock : {count: 0, until: 0};
        entry.count += 1;
        entry.until = Date.now() + LOCK_MS;
        fails.set(failKey, entry);

        return res.status(401).send({error: "Wrong PIN for that name.", triesLeft: Math.max(0, MAX_FAILS - entry.count)});
    }

    fails.delete(failKey);

    return res.send({player, token: playerToken(name), admin: isAdminPlayer(name)});
}

// Who this device is signed in as, and whether they're an admin
export function whoAmI(req, res) {

    const name = playerFrom(req);

    if (!name) {
        return res.status(401).send({error: "Not signed in"});
    }

    return res.send({name, admin: isAdminPlayer(name)});
}
