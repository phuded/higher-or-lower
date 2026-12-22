import {getGames as sGetGames, getGame as sGetGame, createGame as sCreateGame, updateGame as sUpdateGame, updateGamePlayers as sUpdateGamePlayers, deleteGame as sDeleteGame, getInvites as sGetInvites, setPaused as sSetPaused, rematch as sRematch, giveHandout as sGiveHandout} from "../services/gameService.js";
import {seatTokenFrom, ownerTokenFrom, isAdmin, isAdminPlayer} from "../services/access.js";
import {playerFrom} from "../services/session.js";

const DRINK_TYPES = ["finger", "swig", "shot", "sip"];

export async function getGame(req, res) {

    const id = req.params.id;

    if(!id){

        return new res.status(400).send({error: "Invalid parameters: no ID specified."});
    }

    return sGetGame(id, res);

};

export async function getGames(req, res) {

    return sGetGames(req, res);

};

export async function createGame(req, res) {

    let gameBody = req.body;

    if(!gameBody.name || !gameBody.owner || !gameBody.players || !gameBody.drinkType || (gameBody.playAsAnyone == null) || (gameBody.removeCards == null) || (gameBody.wholePack == null) || (gameBody.betAnyCard == null) || (gameBody.limitBetsToOne == null)){

        return res.status(400).send({error: "Invalid parameters"});
    }

    if(!Array.isArray(gameBody.players) || gameBody.players.length > 20 || !DRINK_TYPES.includes(gameBody.drinkType) || String(gameBody.name).length > 60){

        return res.status(400).send({error: "Invalid parameters"});
    }

    // You can only create a game as yourself
    if(playerFrom(req) !== String(gameBody.owner)){

        return res.status(401).send({error: "Sign in to create a game"});
    }

    // Only the fields a new game is made from
    const game = {
        name: String(gameBody.name),
        owner: String(gameBody.owner),
        players: gameBody.players.map(String),
        drinkType: gameBody.drinkType,
        playAsAnyone: gameBody.playAsAnyone,
        removeCards: gameBody.removeCards,
        wholePack: gameBody.wholePack,
        betAnyCard: gameBody.betAnyCard,
        limitBetsToOne: gameBody.limitBetsToOne,
        // Older clients don't send it: the house rule is on unless turned off
        giveDrinks: gameBody.giveDrinks == null ? true : gameBody.giveDrinks,
        // Older clients don't send it: aces stay high
        acesLow: gameBody.acesLow === true || gameBody.acesLow === "true"
    };

    return sCreateGame(game, res);

};

export async function updateGame(req, res) {

    const id = req.params.id;

    if(!id){

        return res.status(400).send({error: "Invalid parameters: no ID specified."});
    }

    let turnBody = req.body;

    if((turnBody.guess == null) || (turnBody.bet == null) || !turnBody.playerName || !turnBody.loggedInPlayerName){

        return res.status(400).send({error: "Invalid parameters"});
    }

    const bet = parseInt(turnBody.bet);

    if(!Number.isInteger(bet) || bet < 0 || bet > 4){

        return res.status(400).send({error: "Invalid bet"});
    }

    // Optional: the cards left when the player made their call, so a stale move is refused
    const expectedCardsLeft = turnBody.cardsLeft == null ? null : parseInt(turnBody.cardsLeft);

    // Optional: the card the player was looking at ("<value>-<suit>"), so a guess only ever
    // counts against the card on their screen
    const seenCard = typeof turnBody.seenCard === "string" ? turnBody.seenCard : null;

    return sUpdateGame(id, turnBody.playerName, turnBody.loggedInPlayerName, (turnBody.guess === true || turnBody.guess === "true"), bet, seatTokenFrom(req), expectedCardsLeft, res, seenCard);
};

export async function updateGamePlayers(req, res) {

    const id = req.params.id;

    if(!id){

        return res.status(400).send({error: "Invalid parameters: no ID specified."});
    }

    let turnBody = req.body;

    if(!turnBody.players && !turnBody.playersToRemove){

        return res.status(400).send({error: "Invalid parameters"});
    }

    return sUpdateGamePlayers(id, turnBody.players, turnBody.playersToRemove, seatTokenFrom(req), ownerTokenFrom(req), res, 0, playerFrom(req));
};


export async function deleteGame(req, res) {

    const id = req.params.id;

    if(!id){

        return res.status(400).send({error: "Invalid parameters: no ID specified."});
    }

    // The creator, or an admin (by admin token, or signed in as an admin player)
    const admin = isAdmin(req) || isAdminPlayer(playerFrom(req));

    return sDeleteGame(id, ownerTokenFrom(req), res, admin, playerFrom(req));
};

export async function setPaused(req, res) {

    const body = req.body || {};

    return sSetPaused(req.params.id, body.paused === "true" || body.paused === true, body.withoutMissing === "true" || body.withoutMissing === true, ownerTokenFrom(req), res, playerFrom(req));
};

export async function getInvites(req, res) {

    return sGetInvites(req.params.id, ownerTokenFrom(req), res, playerFrom(req));
};
export async function rematch(req, res) {

    const body = req.body || {};

    if(!body.player){

        return res.status(400).send();
    }

    return sRematch(req.params.id, String(body.player), playerFrom(req), seatTokenFrom(req), res);
};

export async function giveHandout(req, res) {

    const body = req.body || {};

    if(!body.from || !body.to){

        return res.status(400).send();
    }

    return sGiveHandout(req.params.id, String(body.from), String(body.to), seatTokenFrom(req), playerFrom(req), res);
};
