import {isAdmin} from "./access.js";
import Player from "../models/player.js";

export async function getPlayers(req, res) {

    const sortable = ["name", "maxFingers", "totalDrinks", "maxCorrect", "maxIncorrect", "lastPlayed"];
    const orderBy = sortable.includes(req.query["order-by"]) ? req.query["order-by"] : "name";

    var dir = req.query.dir ? req.query.dir : "asc";
    (dir == "asc")? dir = 1 : dir = -1;

    // Ties in alphabetical order
    const sort = orderBy === "name" ? {name: dir} : {[orderBy]: dir, name: 1};

    const start = Math.max(0, parseInt(req.query.start) || 0);
    const num = Math.min(1000, Math.max(1, parseInt(req.query.num) || 1000));

    const countPromise = Player.countDocuments({});

    const playersPromise = Player.find({}).sort(sort).collation({ locale: "en" }).skip(start).limit(num);

    const data = await Promise.all([playersPromise, countPromise]);

    return res.send({players: data[0], total: data[1]});
}

export async function getPlayer(name, res) {

    let player;

    try {
        player = await Player.findOne({name: name});
    }
    catch (e) {

        return res.status(500).send({error: e.message});
    }

    if(!player){

        return res.status(404).send();

    }

    return res.send(player);

};


export async function createPlayer(req, res) {

    // Only these fields: scores are earned in games, not posted
    const newPlayer = {
        name: req.body.name,
        firstName: req.body.firstName || undefined,
        surname: req.body.surname || undefined
    };

    let result;

    try {
        result = await Player.create(newPlayer);
    }
    catch (e) {

        const status = e.code === 11000 ? 409 : 400;
        return res.status(status).send({error: status === 409 ? "Username taken" : "Invalid player"});
    }

    return res.send(result);
};

// Raises a player's all-time records and adds this drink to their total, in one atomic
// update ($max only ever raises a value, $inc only adds), so two games finishing at once
// can't overwrite each other
export async function updatePlayer(playerName, maxCorrect, maxIncorrect, fingers) {

    try {

        return await Player.findOneAndUpdate(
            {name: playerName},
            {$max: {maxCorrect: maxCorrect || 0, maxIncorrect: maxIncorrect || 0, maxFingers: fingers || 0}, $inc: {totalDrinks: Math.max(0, fingers || 0)}, $set: {lastPlayed: new Date()}},
            {new: true}
        );
    }
    catch (e) {

        console.error("Could not update player records for " + playerName, e);
    }
};


// A drink handed out by another player: it counts towards the total, and can be a new
// biggest drink
export async function addHandoutDrink(playerName, amount) {

    try {

        return await Player.findOneAndUpdate(
            {name: playerName},
            {$max: {maxFingers: amount}, $inc: {totalDrinks: amount}},
            {new: true}
        );
    }
    catch (e) {

        console.error("Could not add a handed-out drink for " + playerName, e);
    }
}

export async function deletePlayer(req, res) {

    if(!isAdmin(req)){

        return res.status(403).send({error: "Admin only"});
    }

    const name = req.params.name;

    const result = await Player.deleteOne({name: name});

    if(result.deletedCount == 0){

        return res.status(404).send();
    }

    return res.send();
};
