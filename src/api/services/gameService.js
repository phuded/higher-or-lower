import Game, {Card, GamePlayer} from "../models/game.js";
import {updatePlayer, addHandoutDrink} from "./playerService.js";
import {broadcast, closeGame} from "./realtime.js";
import {alertPlayer} from "./push.js";
import {newToken, holdsSeat, isOwner as holdsOwnerToken, isLegacyGame, findSeat} from "./access.js";

// The game's creator controls it (pause, carry on, remove players, delete, invite links): by the
// owner token on the device that made it, or signed in as the owner (who changes if they leave)
function isOwner(game, ownerToken, signedInAs = null){

    return holdsOwnerToken(game, ownerToken) || Boolean(signedInAs && signedInAs === game.owner);
}


// What to call a table in an alert (tables named by their start time go by their creator)
function tableName(game){

    return !game.name || /^\d{1,4}[/.-]/.test(game.name) ? `${game.owner}'s table` : game.name;
}

// Alert whoever's turn it is now, if it just became theirs and they aren't looking
function alertTurn(game, previousPlayerName){

    if(game.cardsLeft > 0 && !game.paused && game.currentPlayerName && game.currentPlayerName !== previousPlayerName){

        void alertPlayer(game._id.toString(), game.currentPlayerName, {title: "Your turn", body: `${tableName(game)}: higher or lower?`});
    }
}

// Push the new game state to everyone connected to it, including the player who
// made the change (their other devices need it; their current screen ignores it).
function notifyClients(gameId, game, playerUpdates){

    broadcast(gameId, {game: game, playerUpdates: playerUpdates || undefined});
}

export async function getGames(req, res) {

    const orderBy = req.query["order-by"] ? req.query["order-by"] : "name";

    let dir = req.query.dir ? req.query.dir : "asc";
    (dir == "asc")? dir = 1 : dir = -1;

    const sort = {[orderBy]: dir};

    const start = req.query.start ? parseInt(req.query.start) : 0;
    const num = req.query.num ? parseInt(req.query.num) : 1000;

    const countPromise = Game.countDocuments({});

    const gamesPromise = Game.find({}).sort(sort).skip(start).limit(num);

    const data = await Promise.all([gamesPromise, countPromise]);

    return res.send({games: data[0], total: data[1]});
};

export async function getGame(id, res) {

    let game;

    try {
        game = await Game.findById(id);
    }
    catch (e) {

        return res.status(500).send({error: e.message});
    }

    if(!game){

        return res.status(404).send();

    }

    return res.send(game);

};

export async function createGame(gameBody, res) {

    let result;

    try {
        result = await buildGame(gameBody);
    }
    catch (e) {

        return res.status(500).send({error: e.errmsg || e.message});
    }

    // Only the creator gets the tokens: their own seat, the owner token, and every seat for invite links
    return res.send({...result.toJSON(), access: {owner: result.ownerToken, seats: seatTokens(result.players)}});

};

// Makes and saves a new game: a fresh pack, the first card dealt, the creator's seat claimed
async function buildGame(gameBody) {

    let newGame = new Game(gameBody);

    const players = [];

    // The creator's seat is theirs; invited players' seats wait for their invite link
    gameBody.players.forEach(function (playerName) {

        players.push(new GamePlayer({name: playerName, seatToken: newToken(), claimed: playerName === gameBody.owner}));
    });

    newGame.players = players;

    newGame.ownerToken = newToken();

    newGame.currentPlayerName = newGame.players[0].name;

    newGame.cards = newPack(newGame.wholePack);

    setCard(newGame);

    newGame.cardsLeft = newGame.cards.length;

    return newGame.save();
}

// A finished game's players start again with the same house rules. The first to ask creates
// it (and runs it); everyone after gets the same new game to join.
export async function rematch(id, playerName, signedInAs, seatToken, res, attempt = 0) {

    let game;

    try {
        game = await Game.findById(id);
    }
    catch (e) {

        return res.status(404).send();
    }

    if(!game){

        return res.status(404).send();
    }

    const seat = findSeat(game, playerName);

    if(!seat || !(signedInAs === playerName || holdsSeat(game, playerName, seatToken))){

        return res.status(403).send({error: "Only players in this game can start a rematch"});
    }

    if(game.cardsLeft > 0){

        return res.status(409).send({error: "The game isn't over yet"});
    }

    if(game.rematchId){

        const existing = await Game.findById(game.rematchId).catch(() => null);

        if(existing){

            return res.send({rematchId: existing._id.toString(), created: false});
        }
    }

    // Everyone still at the table, the player who asked first
    const players = [playerName, ...game.players.filter(player => player.active && player.name !== playerName).map(player => player.name)];

    const next = await buildGame({
        name: game.name,
        owner: playerName,
        players,
        drinkType: game.drinkType,
        playAsAnyone: game.playAsAnyone,
        removeCards: game.removeCards,
        wholePack: game.wholePack,
        betAnyCard: game.betAnyCard,
        limitBetsToOne: game.limitBetsToOne,
        giveDrinks: game.giveDrinks !== false,
        acesLow: game.acesLow === true
    });

    game.rematchId = next._id.toString();
    game.rematchBy = playerName;

    try {

        await game.save();
    }
    catch (e) {

        // Someone else started one at the same moment: use theirs
        await Game.deleteOne({_id: next._id});

        if(e.name === "VersionError" && attempt < 3){

            return rematch(id, playerName, signedInAs, seatToken, res, attempt + 1);
        }

        throw e;
    }

    notifyClients(id, game, null);

    players.filter(name => name !== playerName).forEach(name => {

        void alertPlayer(id, name, {title: "Rematch!", body: `${playerName} started a rematch of ${tableName(game)}`, url: `/${next._id}/`});
    });

    return res.send({rematchId: next._id.toString(), created: true, game: {...next.toJSON(), access: {owner: next.ownerToken, seats: seatTokens(next.players)}}});
}

// A player with drinks to hand out picks who drinks them
export async function giveHandout(id, from, to, seatToken, signedInAs, res, attempt = 0) {

    let game;

    try {
        game = await Game.findById(id);
    }
    catch (e) {

        return res.status(404).send();
    }

    if(!game){

        return res.status(404).send();
    }

    if(!(holdsSeat(game, from, seatToken) || signedInAs === from) || !findSeat(game, from)?.active){

        return res.status(403).send({error: "Not your seat"});
    }

    const pending = (game.pendingHandouts || []).find(handout => handout.from === from);

    if(!pending){

        return res.status(409).send({error: "No drinks to hand out"});
    }

    const recipient = findSeat(game, to);

    if(!recipient || !recipient.active || to === from){

        return res.status(400).send({error: "Pick someone else at the table"});
    }

    const amount = pending.amount;
    const giver = findSeat(game, from);

    game.pendingHandouts = game.pendingHandouts.filter(handout => handout.from !== from);
    recipient.stats.totalDrank = (recipient.stats.totalDrank || 0) + amount;
    recipient.stats.fingersDrank = Math.max(recipient.stats.fingersDrank || 0, amount);
    giver.stats.drinksGiven = (giver.stats.drinksGiven || 0) + amount;
    game.lastHandout = {from, to, amount, at: new Date()};

    try {

        await game.save();
    }
    catch (e) {

        if(e.name === "VersionError" && attempt < 3){

            return giveHandout(id, from, to, seatToken, signedInAs, res, attempt + 1);
        }

        throw e;
    }

    await addHandoutDrink(to, amount);

    notifyClients(id, game, null);

    void alertPlayer(id, to, {title: `${from} says drink!`, body: `${amount} ${game.drinkType}${amount === 1 ? "" : "s"} at ${tableName(game)}`, tag: `drink-${id}`});

    return res.send(game);
}

export async function updateGame(id, playerName, loggedInPlayerName, guess, bet, seatToken, expectedCardsLeft, res, seenCard = null) {

    let game;

    try {

        game = await Game.findById(id);
    }
    catch (e) {

        return res.status(404).send({error: "Cannot update game: " + id + ": Not found"});
    }

    if(!game){

        return res.status(404).send({error: "Cannot update game: " + id + ": Not found"});
    }

    // Only someone holding a seat in this game may play, and (unless "play as anyone") only their own turn
    if(!holdsSeat(game, loggedInPlayerName, seatToken) || !findSeat(game, loggedInPlayerName)?.active){

        return res.status(403).send({error: "Not your seat"});
    }

    if(!game.playAsAnyone && playerName !== loggedInPlayerName){

        return res.status(403).send({error: "Not your turn"});
    }

    const currentPlayerName = game.currentPlayerName;

    if(!game.playAsAnyone && (currentPlayerName != playerName)){

        return res.status(400).send({error: "Cannot update game: " + id + ": Invalid current player: " + playerName});
    }

    if(game.paused){

        return res.status(409).send({error: "The game is paused"});
    }

    // The move was made against a card that has since changed (someone else played first)
    if(Number.isInteger(expectedCardsLeft) && expectedCardsLeft !== game.cardsLeft){

        return res.status(409).send({error: "Someone else played first"});
    }

    // The player's screen showed a different card: don't score a guess they didn't make
    if(seenCard && game.currentCard && seenCard !== `${game.currentCard.value}-${game.currentCard.suit}`){

        return res.status(409).send({error: "The card on your screen was out of date", cardChanged: true});
    }

    // "Bet on any card" off: bets only on the risky middle cards, 6 to 10
    if(bet > 0 && !game.betAnyCard && (game.currentCard.value < 6 || game.currentCard.value > 10)){

        return res.status(400).send({error: "Bets are only open on 6 to 10"});
    }

    if(game.limitBetsToOne && bet > 1){

        return res.status(400).send({error: "Cannot update game: " + id + ": Invalid bet: " + bet});
    }

    const previousPlayerName = game.currentPlayerName;

    // Make changes
    const gameUpdated = playTurn(game, guess, bet);
    if(gameUpdated){
        game.lastPlayerName = previousPlayerName;
    }

    if(!gameUpdated){

        return res.status(400).send({error: "Cannot update game: " + id + ": Game has finished."});

    }

    // Rank Players
    rankPlayers(game.players);

    try {

        await game.save();
    }
    catch (e) {

        if(e.name === "VersionError"){

            return res.status(409).send({error: "Someone else played first"});
        }

        throw e;
    }

    // Notify via WS
    notifyClients(id, game, null);

    alertTurn(game, previousPlayerName);

    return res.send(game);
};

function rankPlayers(players){

    const sorted = [...players].sort(function(p1, p2){

        const percentageDiff = (p2.stats.numCorrectGuesses * parseFloat(p2.stats.percentageCorrect)) - (p1.stats.numCorrectGuesses * parseFloat(p1.stats.percentageCorrect));
        
        if(percentageDiff !== 0){

            return percentageDiff;
        }

        const correctSteakDiff = p2.stats.correctGuessStreak - p1.stats.correctGuessStreak;

        if(correctSteakDiff !== 0){

            return correctSteakDiff;
        }

        const incorrectSteakDiff = p1.stats.incorrectGuessStreak - p2.stats.incorrectGuessStreak;

        if(incorrectSteakDiff !== 0){

            return incorrectSteakDiff;
        }

        const guessesDiff = p2.stats.guesses.length - p1.stats.guesses.length;

        return guessesDiff;
    });

    for(let i = 0; i < sorted.length; i++){

        const playerName = sorted[i].name;

        players.find(player => (player.name == playerName)).rank = i + 1;
    };
};

export async function updateGamePlayers(id, newPlayers, playersToRemove, seatToken, ownerToken, res, attempt = 0, signedInAs = null) {

    try {

        return await applyPlayerChanges(id, newPlayers, playersToRemove, seatToken, ownerToken, res, signedInAs);
    }
    catch (e) {

        // Someone else changed the game while we were: start again from the latest copy
        if(e.name === "VersionError" && attempt < 3){

            return updateGamePlayers(id, newPlayers, playersToRemove, seatToken, ownerToken, res, attempt + 1, signedInAs);
        }

        throw e;
    }
}

async function applyPlayerChanges(id, newPlayers, playersToRemove, seatToken, ownerToken, res, signedInAs) {

    let game;

    try {

        game = await Game.findById(id);
    }
    catch (e) {

        return res.status(404).send({error: "Cannot update game: " + id + ": Not found"});
    }

    if(!game){

        return res.status(404).send({error: "Cannot update game: " + id + ": Not found"});
    }

    let gameUpdated = false;
    let seatsClaimed = false;

    const playerUpdates = {added: [], removed: []};

    // Seat tokens handed back to whoever made this request
    const grantedSeats = {};

    if(newPlayers){

        for(const newPlayer of newPlayers){

            const seat = findSeat(game, newPlayer);

            // A finished game takes no new players (anyone already in it can still open it)
            if(game.cardsLeft === 0 && !seat){

                return res.status(409).send({error: "That game has finished", over: true});
            }

            // Joining as someone needs proof it's you: signed in as them (name + PIN), their
            // invite link (seat token), or being the game's creator. Old games stay open.
            const provesIdentity = signedInAs === newPlayer || holdsSeat(game, newPlayer, seatToken) || isOwner(game, ownerToken, signedInAs);

            if(!isLegacyGame(game) && !provesIdentity){

                return res.status(seat && seat.claimed ? 409 : 401).send({error: seat && seat.claimed ? "Seat taken" : "Sign in to join", seat: newPlayer});
            }

            const updated = addPlayerToGame(game, newPlayer);

            if(updated){

                gameUpdated = true;

                playerUpdates.added.push(newPlayer);
            }

            const joinedSeat = findSeat(game, newPlayer);

            if(!isLegacyGame(game)){

                if(!joinedSeat.seatToken){

                    joinedSeat.seatToken = newToken();
                }

                if(!joinedSeat.claimed){

                    joinedSeat.claimed = true;
                    seatsClaimed = true;
                }

                grantedSeats[newPlayer] = joinedSeat.seatToken;
            }

            // Coming back to a paused game: you're back at the table
            if(game.paused && !joinedSeat.back){

                joinedSeat.back = true;
                gameUpdated = true;
            }
        }

        // Everyone still in the game is back: carry on automatically
        if(game.paused && getAllActivePlayers(game.players).every(player => player.back)){

            game.paused = false;
            gameUpdated = true;
        }
    }

    if(playersToRemove){

        for(const playerToRemove of playersToRemove){

            if(signedInAs !== playerToRemove && !holdsSeat(game, playerToRemove, seatToken) && !isOwner(game, ownerToken, signedInAs)){

                return res.status(403).send({error: "Not your seat"});
            }
        }

        playersToRemove.forEach(function (playerToRemove) {

            const updated = removePlayerFromGame(game, playerToRemove);

            if(updated){

                gameUpdated = true;

                playerUpdates.removed.push(playerToRemove);
            }

        });
    }

    if(!gameUpdated){

        if(seatsClaimed){

            await game.save();
        }

        return res.status(200).send({...game.toJSON(), access: accessFor(game, grantedSeats, signedInAs)});
    }

    // Everyone has left: keep the game and its scores, so anyone can come back and carry on
    if(getAllActivePlayers(game.players).length > 0){

        passTurnIfAway(game);

        handOverIfOwnerLeft(game);
    }

    // Someone left a paused game: if everyone who's left is back, carry on
    if(game.paused && getAllActivePlayers(game.players).every(player => player.back)){

        game.paused = false;
    }

    await game.save();

    // Notify via WS
    notifyClients(id, game, playerUpdates);

    return res.send({...game.toJSON(), access: accessFor(game, grantedSeats, signedInAs)});
};

export async function deleteGame(id, ownerToken, res, admin = false, signedInAs = null) {

    let game;

    try {
        game = await Game.findById(id);
    }
    catch (e) {

        return res.status(404).send();
    }

    if(!game){

        return res.status(404).send();
    }

    // Finished games can be cleared by anyone; games in progress only by their creator or an admin
    if(game.cardsLeft !== 0 && !admin && !isOwner(game, ownerToken, signedInAs)){

        return res.status(403).send({error: "Only the game's creator can delete it"});
    }

    return removeGame(id, res);
}

async function removeGame(id, res) {

    let result;

    try {
        result = await Game.findByIdAndDelete(id);
    }
    catch (e) {

        return res.status(404).send({error: "Cannot delete game: " + id});
    }

    if(!result){

        return res.status(404).send();
    }

    // Tell anyone still connected, then close their sockets
    closeGame(id);

    return res.send();
 };


// What a join hands back: the seats just taken, and the creator controls if the
// creator is signed in (so they keep them on a new phone)
function accessFor(game, grantedSeats, signedInAs){

    const access = {seats: grantedSeats};

    if(signedInAs && signedInAs === game.owner && game.ownerToken){

        access.owner = game.ownerToken;
    }

    return access;
}

// The creator has left: the next player still at the table takes over the controls. A new
// owner token means the old one stops working; the new owner signs in to get it.
function handOverIfOwnerLeft(game){

    if(isLegacyGame(game)){

        return;
    }

    const owner = findSeat(game, game.owner);

    if(owner && owner.active){

        return;
    }

    const next = getNextPlayer(game.owner, getAllActivePlayers(game.players, owner ? game.owner : null));

    if(!next || next.name === game.owner){

        return;
    }

    game.owner = next.name;
    game.ownerToken = newToken();
}

// If the current player has left, the turn passes to the next player still in the game
function passTurnIfAway(game){

    const currentPlayer = game.players.find(player => (player.name == game.currentPlayerName));

    if(!currentPlayer || !currentPlayer.active) {

        const allActivePlayersIncCurrent = getAllActivePlayers(game.players, game.currentPlayerName);

        const nextPlayer = getNextPlayer(game.currentPlayerName, allActivePlayersIncCurrent);

        game.currentPlayerName = nextPlayer.name;
    }
}

// Pause a game, or carry on. Only the creator can do either.
// Pausing sends everyone away: each player is "back" once they open the game again.
// Carrying on needs everyone back, unless withoutMissing is set: then whoever isn't
// back leaves the game (their stats stay on the scoreboard).
export async function setPaused(id, paused, withoutMissing, ownerToken, res, signedInAs = null) {

    let game;

    try {
        game = await Game.findById(id);
    }
    catch (e) {

        return res.status(404).send();
    }

    if(!game){

        return res.status(404).send();
    }

    if(!isOwner(game, ownerToken, signedInAs)){

        return res.status(403).send({error: "Only the game's creator can pause or continue it"});
    }

    if(game.cardsLeft === 0){

        return res.status(400).send({error: "The game is over"});
    }

    const playerUpdates = {added: [], removed: []};

    if(paused){

        game.paused = true;
        game.pausedAt = new Date();
        game.players.forEach(player => { player.back = false; });
    }
    else if(game.paused){

        const missing = getAllActivePlayers(game.players).filter(player => !player.back);

        if(missing.length && !withoutMissing){

            return res.status(409).send({error: "Still waiting for players", waiting: missing.map(player => player.name)});
        }

        missing.forEach(player => {

            player.active = false;
            playerUpdates.removed.push(player.name);
        });

        if(getAllActivePlayers(game.players).length === 0){

            return res.status(400).send({error: "Nobody is back yet"});
        }

        passTurnIfAway(game);

        handOverIfOwnerLeft(game);

        game.paused = false;
    }

    try {

        await game.save();
    }
    catch (e) {

        if(e.name === "VersionError"){

            return res.status(409).send({error: "The game just changed, try again"});
        }

        throw e;
    }

    notifyClients(id, game, playerUpdates.removed.length ? playerUpdates : null);

    // Back from a pause: tell whoever's turn it is
    if(!paused){

        alertTurn(game, null);
    }

    return res.send(game);
}

// Invite links for every seat: only the game's creator may see these
export async function getInvites(id, ownerToken, res, signedInAs = null) {

    let game;

    try {
        game = await Game.findById(id);
    }
    catch (e) {

        return res.status(404).send();
    }

    if(!game){

        return res.status(404).send();
    }

    if(isLegacyGame(game) || !isOwner(game, ownerToken, signedInAs)){

        return res.status(403).send({error: "Only the game's creator can see invite links"});
    }

    return res.send({seats: seatTokens(game.players)});
}

function seatTokens(players){

    const seats = {};

    players.forEach(player => {

        if(player.seatToken){

            seats[player.name] = player.seatToken;
        }
    });

    return seats;
}

function newPack(wholePack){

    let cards = [];

    for(let i = 2; i < 15; i++){

        cards.push(new Card({suit: "hearts", value: i}));

        if(wholePack) {
            cards.push(new Card({suit: "diamonds", value: i}));
            cards.push(new Card({suit: "clubs", value: i}));
            cards.push(new Card({suit: "spades", value: i}));
        }
    }

    return cards;
}

const HANDOUT_RUN = 3;

function awardHandout(game, playerName, amount){

    const pending = [...(game.pendingHandouts || [])].map(handout => ({from: handout.from, amount: handout.amount}));
    const mine = pending.find(handout => handout.from === playerName);

    if(mine){
        mine.amount += amount;
    }
    else{
        pending.push({from: playerName, amount});
    }

    game.pendingHandouts = pending;
}

function playTurn(game, guess, bet){

    // Game is finished
    if(game.cardsLeft == 0){

        return false
    }

    const currentCardValue = game.currentCard.value;

    const nextCard = setCard(game);

    // Aces are 14 in the pack: high unless the table plays them low, as 1
    const rank = value => (game.acesLow && value === 14) ? 1 : value;
    const guessedHigher = guess && (rank(nextCard.value) >= rank(currentCardValue));
    const guessedLower = !guess && (rank(currentCardValue) >= rank(nextCard.value));

    let status = false;

    // Reset fingers to drink
    let fingersToDrink = 0;

    if(guessedHigher || guessedLower){

        status = true;

        game.bet += bet;
    }
    else{

        // Set fingers to drink as current bet plus latest bet; with nothing bet it's still a drink
        fingersToDrink = Math.max(1, game.bet + bet);

        // Reset bet
        game.bet = 0

    }

    game.fingersToDrink = fingersToDrink;

    game.status = status;

    // Set cards left over
    game.cardsLeft = game.cards.length;

    // Update player's stats
    setPlayerStats(game.currentPlayerName, game.players, status, fingersToDrink);

    // House rule: every HANDOUT_RUN right in a row, hand out that many drinks
    if(status && game.giveDrinks !== false && getAllActivePlayers(game.players).length > 1){

        const guesses = game.players.find(player => player.name === game.currentPlayerName).stats.guesses;
        let run = 0;

        for(let i = guesses.length - 1; i >= 0 && guesses[i]; i--){
            run++;
        }

        if(run > 0 && run % HANDOUT_RUN === 0){

            awardHandout(game, game.currentPlayerName, HANDOUT_RUN);
        }
    }

    // Set next player
    const allActivePlayers = getAllActivePlayers(game.players);

    const nextPlayer = getNextPlayer(game.currentPlayerName, allActivePlayers);

    game.currentPlayerName = nextPlayer.name;

    return true
};

async function setPlayerStats(currentPlayerName, players, status, fingersToDrink){

    const gamePlayerStats = players.find(player => (player.name == currentPlayerName)).stats;

    const guesses = gamePlayerStats.guesses;

    guesses.push(status);

    const numGuesses = guesses.length;

    let correct = 0;
    let correctStreak = 0;
    let bestCorrectStreak = 0;

    let incorrectStreak = 0;
    let bestIncorrectStreak = 0;

    guesses.forEach(function(correctGuess) {

        if(correctGuess){

            //Increase number which are correct
            correct++;

            //Increase correct streak
            correctStreak++;

            //If current correct streak is better than any previous best - store
            if(correctStreak > bestCorrectStreak){
                bestCorrectStreak = correctStreak;
            }

            //Terminate any incorrect streaks
            incorrectStreak = 0;
        }
        else{
            //Increase incorrect streak
            incorrectStreak++;

            //If current incorrect streak is better than any previous best - store
            if(incorrectStreak > bestIncorrectStreak){
                bestIncorrectStreak = incorrectStreak;
            }

            //Terminate any correct streaks
            correctStreak = 0;
        }
    });

    const percentage = numGuesses > 0 ? (correct * 100/numGuesses).toFixed(1) : 0.0;

    gamePlayerStats.numCorrectGuesses = correct;
    gamePlayerStats.numIncorrectGuesses = numGuesses - correct;
    gamePlayerStats.percentageCorrect = percentage;
    gamePlayerStats.correctGuessStreak = bestCorrectStreak;
    gamePlayerStats.incorrectGuessStreak = bestIncorrectStreak;

    if(fingersToDrink > gamePlayerStats.fingersDrank) {
        gamePlayerStats.fingersDrank = fingersToDrink;
    }

    gamePlayerStats.totalDrank = (gamePlayerStats.totalDrank || 0) + fingersToDrink;

    // Update player stats - await?
    await updatePlayer(currentPlayerName, bestCorrectStreak, bestIncorrectStreak, fingersToDrink);
}


function getAllActivePlayers(players, currentPlayerName){

    return players.filter(player => (player.active || (currentPlayerName && player.name == currentPlayerName)));
}

function getNextPlayer(currentPlayerName, allActivePlayers){

    const currentPlayerIndex = allActivePlayers.findIndex(player => (player.name === currentPlayerName));

    let nextPlayerIndex = 0;

    if(currentPlayerIndex >= 0 && currentPlayerIndex < allActivePlayers.length - 1){

        nextPlayerIndex = currentPlayerIndex + 1;
    }

    return allActivePlayers[nextPlayerIndex];
}


function addPlayerToGame(game, playerName){

    let playerInGame = false;

    let updated = false;

    if(!game){

        return updated;
    }

    game.players.forEach(function (player) {

        if(player.name == playerName) {

            // Already in game
            playerInGame = true;

            if (!player.active){

                updated = true;

                player.active = true;
            }
        }
    });

    if(!playerInGame){

        updated = true;

        // Add
        game.players.push(new GamePlayer({name: playerName, active: true}))
    }

    return updated;
}


function removePlayerFromGame(game, playerName){

    let updated = false;

    if(!game){

        return updated;
    }

    game.players.forEach(function (player) {

        if((player.name === playerName) && player.active){

            updated = true;

            player.active = false;
        }
    });

    // Drinks they hadn't handed out yet go with them
    if(updated && (game.pendingHandouts || []).some(handout => handout.from === playerName)){

        game.pendingHandouts = game.pendingHandouts.filter(handout => handout.from !== playerName);
    }

    return updated;
}

function setCard(game){

    const card = game.cards[Math.floor(Math.random() * game.cards.length)];

    if(game.removeCards){

        game.cards.pull(card);

    }

    game.currentCard = card;

    return card;
};
// The game rules, exported for the tests
export const rules = {newPack, setCard, playTurn, awardHandout, rankPlayers, getAllActivePlayers, getNextPlayer, addPlayerToGame, removePlayerFromGame};
