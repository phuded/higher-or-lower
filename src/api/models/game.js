import mongoose from "mongoose";

let gamePlayerStatsSchema = new mongoose.Schema({
    guesses: [Boolean],
    numCorrectGuesses: {type: Number, default: 0},
    numIncorrectGuesses: {type: Number, default: 0},
    percentageCorrect: {type: String, default: "0.0"},
    correctGuessStreak: {type: Number, default: 0},
    incorrectGuessStreak: {type: Number, default: 0},
    // Biggest single drink in this game
    fingersDrank: {type: Number, default: 0},
    // Everything this player drank in this game, handed-out drinks included
    totalDrank: {type: Number, default: 0},
    // Drinks this player handed out to others
    drinksGiven: {type: Number, default: 0}
});

// Drinks waiting to be handed out by a player who got enough right in a row
let handoutSchema = new mongoose.Schema({
    from: String,
    amount: Number
}, {_id: false});

let lastHandoutSchema = new mongoose.Schema({
    from: String,
    to: String,
    amount: Number,
    at: Date
}, {_id: false});

let gamePlayerSchema = new mongoose.Schema({
    name: String,
    rank: Number,
    active: {type: Boolean, default: true},
    // Secret for this seat; stripped from every response except to its holder/owner
    seatToken: String,
    // True once someone has taken this seat on a device
    claimed: {type: Boolean, default: false},
    // While the game is paused: has this player come back to the table yet?
    back: {type: Boolean, default: true},
    stats: {type: gamePlayerStatsSchema, default: () => ({})}
});

let cardSchema = new mongoose.Schema({
    suit: String,
    value: Number
});

let gameSchema = new mongoose.Schema({
    name: {type: String, required: true, maxlength: 60},
    // Secret for the game's creator (delete game, invite links); never sent to others
    ownerToken: String,
    owner: String,
    players: [gamePlayerSchema],
    currentPlayerName: String,
    status: {type: Boolean, default: null},
    // Who made the guess that status describes
    lastPlayerName: String,
    cards: [cardSchema],
    playAsAnyone: Boolean,
    removeCards: Boolean,
    wholePack: Boolean,
    betAnyCard: Boolean,
    limitBetsToOne: Boolean,
    // House rule: every 3 right in a row lets you hand out drinks
    giveDrinks: {type: Boolean, default: true},
    // House rule: an ace counts as 1, below a 2 (off: aces are high, above a king)
    acesLow: {type: Boolean, default: false},
    pendingHandouts: {type: [handoutSchema], default: []},
    lastHandout: lastHandoutSchema,
    // Set once someone starts a rematch of this (finished) game
    rematchId: String,
    rematchBy: String,
    currentCard: cardSchema,
    bet: {type: Number, default: 0},
    fingersToDrink: {type: Number, default: 0},
    drinkType: String,
    cardsLeft: Number,
    // Paused by the creator: no turns until everyone is back (or the creator continues without them)
    paused: {type: Boolean, default: false},
    pausedAt: Date
// optimisticConcurrency: every save checks the version it loaded, so two simultaneous
// moves can't both be applied to the same card (the second one fails and is retried or refused)
}, {timestamps: true, optimisticConcurrency: true});

gameSchema.methods.toJSON = function() {
    const obj = this.toObject();
    delete obj.cards;
    // Tells clients whether seats are protected (games made before tokens are not)
    obj.secured = Boolean(obj.ownerToken);
    delete obj.ownerToken;
    // "lucky" is left over from the old hidden cheat on some saved games: never send it
    (obj.players || []).forEach(player => { delete player.seatToken; delete player.lucky; });
    return obj;
};

export const GamePlayerStats = mongoose.model("GamePlayerStats", gamePlayerStatsSchema);

export const GamePlayer = mongoose.model("GamePlayer", gamePlayerSchema);

export const Card = mongoose.model("Card", cardSchema);

export default mongoose.model("Game", gameSchema);
