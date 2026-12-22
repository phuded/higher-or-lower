// Game rules and access checks. No database needed: games are built in memory.
import {test, describe, before} from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import Game, {Card, GamePlayer} from "../src/api/models/game.js";
import {rules} from "../src/api/services/gameService.js";
import {holdsSeat, isOwner, newToken, tokensMatch} from "../src/api/services/access.js";

before(() => {
    // Saving all-time records needs a database; fail fast instead of waiting for one
    mongoose.set("bufferCommands", false);

    // ...and keep its expected "not connected" messages out of the test output
    const error = console.error;
    console.error = (message, ...rest) => {
        if (!String(message).startsWith("Could not update player records")) error(message, ...rest);
    };
});

function makeGame({current = 7, next = [9], players = ["ana", "ben", "cat"], bet = 0, ...options} = {}) {

    const game = new Game({
        name: "test",
        owner: players[0],
        drinkType: "finger",
        playAsAnyone: false,
        removeCards: true,
        wholePack: false,
        betAnyCard: true,
        limitBetsToOne: false,
        ...options
    });

    game.players = players.map(name => new GamePlayer({name, active: true}));
    game.currentPlayerName = players[0];
    game.cards = next.map(value => new Card({suit: "hearts", value}));
    game.currentCard = new Card({suit: "spades", value: current});
    game.cardsLeft = game.cards.length;
    game.bet = bet;

    return game;
}

const stats = (game, name) => game.players.find(player => player.name === name).stats;

describe("the pack", () => {

    test("a short pack is one suit, 2 to Ace", () => {

        const values = rules.newPack(false).map(card => card.value);

        assert.deepEqual(values, [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
    });

    test("a whole pack is 52 different cards", () => {

        const pack = rules.newPack(true);

        assert.equal(pack.length, 52);
        assert.equal(new Set(pack.map(card => `${card.suit}-${card.value}`)).size, 52);
    });

    test("with 'remove cards' on, a drawn card leaves the pack", () => {

        const game = makeGame({next: [3, 4, 5]});
        const drawn = rules.setCard(game);

        assert.equal(game.cards.length, 2);
        assert.ok(!game.cards.some(card => card.value === drawn.value));
    });

    test("with 'remove cards' off, the pack stays the same size", () => {

        const game = makeGame({next: [3, 4, 5], removeCards: false});
        rules.setCard(game);

        assert.equal(game.cards.length, 3);
    });
});

describe("a turn", () => {

    test("guessing higher on a higher card is right, and the bet goes in the pot", () => {

        const game = makeGame({current: 5, next: [9], bet: 2});

        assert.equal(rules.playTurn(game, true, 1), true);
        assert.equal(game.status, true);
        assert.equal(game.bet, 3);
        assert.equal(game.fingersToDrink, 0);
        assert.equal(stats(game, "ana").numCorrectGuesses, 1);
    });

    test("guessing wrong means drinking the pot plus your bet, and the pot empties", () => {

        const game = makeGame({current: 5, next: [9], bet: 2});

        rules.playTurn(game, false, 1);

        assert.equal(game.status, false);
        assert.equal(game.fingersToDrink, 3);
        assert.equal(game.bet, 0);
        assert.equal(stats(game, "ana").numIncorrectGuesses, 1);
        assert.equal(stats(game, "ana").fingersDrank, 3);
    });

    test("a card of the same value counts as right for either guess", () => {

        const higher = makeGame({current: 8, next: [8]});
        const lower = makeGame({current: 8, next: [8]});

        rules.playTurn(higher, true, 0);
        rules.playTurn(lower, false, 0);

        assert.equal(higher.status, true);
        assert.equal(lower.status, true);
    });

    test("aces are high unless the table plays them low", () => {

        // Ace (14) after a king: higher when aces are high, lower when they're low
        const high = makeGame({current: 13, next: [14]});
        const low = makeGame({current: 13, next: [14], acesLow: true});

        rules.playTurn(high, true, 0);
        rules.playTurn(low, true, 0);

        assert.equal(high.status, true);
        assert.equal(low.status, false);

        // A 2 after an ace: lower when aces are high, higher when they're low
        const fromHigh = makeGame({current: 14, next: [2]});
        const fromLow = makeGame({current: 14, next: [2], acesLow: true});

        rules.playTurn(fromHigh, true, 0);
        rules.playTurn(fromLow, true, 0);

        assert.equal(fromHigh.status, false);
        assert.equal(fromLow.status, true);
    });

    test("the new card becomes the current card and the count drops", () => {

        const game = makeGame({current: 5, next: [9, 2]});

        rules.playTurn(game, true, 0);

        assert.equal(game.cardsLeft, 1);
        assert.ok([9, 2].includes(game.currentCard.value));
    });

    test("no turn can be played once the cards run out", () => {

        const game = makeGame({next: []});

        assert.equal(rules.playTurn(game, true, 0), false);
    });

    test("streaks track the best run of right and wrong guesses", () => {

        const game = makeGame({players: ["ana"], current: 2, next: [3, 4, 5, 6, 7]});
        game.removeCards = true;

        // Each next card is higher: right, right, wrong, wrong, wrong
        [[true, 3], [true, 4], [false, 5], [false, 6], [false, 7]].forEach(([guess, value]) => {
            game.currentCard = new Card({suit: "spades", value: value - 1});
            game.cards = [new Card({suit: "hearts", value})];
            game.cardsLeft = 1;
            rules.playTurn(game, guess, 0);
        });

        assert.equal(stats(game, "ana").correctGuessStreak, 2);
        assert.equal(stats(game, "ana").incorrectGuessStreak, 3);
        assert.equal(Number(stats(game, "ana").percentageCorrect), 40);
    });
});

describe("handing out drinks", () => {

    test("three right in a row earns three drinks to hand out", () => {

        const game = makeGame({current: 2, next: [10], players: ["ana", "ben"]});
        stats(game, "ana").guesses = [true, true];

        rules.playTurn(game, true, 0);

        assert.deepEqual(game.pendingHandouts.map(handout => ({from: handout.from, amount: handout.amount})), [{from: "ana", amount: 3}]);
    });

    test("not on a run of two, and not when the rule is off", () => {

        const two = makeGame({current: 2, next: [10], players: ["ana", "ben"]});
        stats(two, "ana").guesses = [false, true];
        rules.playTurn(two, true, 0);
        assert.equal(two.pendingHandouts.length, 0);

        const off = makeGame({current: 2, next: [10], players: ["ana", "ben"], giveDrinks: false});
        stats(off, "ana").guesses = [true, true];
        rules.playTurn(off, true, 0);
        assert.equal(off.pendingHandouts.length, 0);
    });

    test("nobody to hand out to when playing alone", () => {

        const game = makeGame({current: 2, next: [10], players: ["ana"]});
        stats(game, "ana").guesses = [true, true];
        rules.playTurn(game, true, 0);
        assert.equal(game.pendingHandouts.length, 0);
    });

    test("drinks not yet handed out add up, and go when the player leaves", () => {

        const game = makeGame({players: ["ana", "ben"]});
        rules.awardHandout(game, "ana", 3);
        rules.awardHandout(game, "ana", 3);
        assert.equal(game.pendingHandouts[0].amount, 6);

        rules.removePlayerFromGame(game, "ana");
        assert.equal(game.pendingHandouts.length, 0);
    });

    test("a wrong guess with nothing bet still counts as one drink", () => {

        const game = makeGame({current: 5, next: [9]});
        rules.playTurn(game, false, 0);
        assert.equal(game.fingersToDrink, 1);
        assert.equal(stats(game, "ana").totalDrank, 1);
        assert.equal(stats(game, "ana").fingersDrank, 1);
    });

    test("a wrong guess adds the drink to the player's total for the game", () => {

        const game = makeGame({current: 9, next: [12], players: ["ana", "ben"], bet: 2});
        rules.playTurn(game, false, 1);
        assert.equal(stats(game, "ana").totalDrank, 3);
    });
});

describe("taking turns", () => {

    test("play passes to the next player and wraps round", () => {

        const game = makeGame({next: [9, 10, 11]});

        rules.playTurn(game, true, 0);
        assert.equal(game.currentPlayerName, "ben");
        rules.playTurn(game, true, 0);
        assert.equal(game.currentPlayerName, "cat");
        rules.playTurn(game, true, 0);
        assert.equal(game.currentPlayerName, "ana");
    });

    test("players who left are skipped", () => {

        const game = makeGame({next: [9]});
        rules.removePlayerFromGame(game, "ben");

        rules.playTurn(game, true, 0);

        assert.equal(game.currentPlayerName, "cat");
    });

    test("a player who left can rejoin their old seat with their stats", () => {

        const game = makeGame({next: [9]});
        rules.playTurn(game, true, 0);
        rules.removePlayerFromGame(game, "ana");

        assert.equal(rules.addPlayerToGame(game, "ana"), true);
        assert.equal(game.players.filter(player => player.name === "ana").length, 1);
        assert.equal(stats(game, "ana").numCorrectGuesses, 1);
    });

    test("ranking puts the best guesser first", () => {

        const game = makeGame({players: ["ana", "ben"], current: 2, next: [3]});
        rules.playTurn(game, false, 0);  // ana wrong
        game.cards = [new Card({suit: "hearts", value: 14})];
        rules.playTurn(game, true, 0);   // ben right
        rules.rankPlayers(game.players);

        assert.equal(game.players.find(player => player.rank === 1).name, "ben");
    });
});

describe("seats and owners", () => {

    test("a seat token only opens its own seat", () => {

        const game = makeGame();
        game.ownerToken = newToken();
        game.players[0].seatToken = newToken();
        game.players[1].seatToken = newToken();

        assert.equal(holdsSeat(game, "ana", game.players[0].seatToken), true);
        assert.equal(holdsSeat(game, "ana", game.players[1].seatToken), false);
        assert.equal(holdsSeat(game, "ana", ""), false);
        assert.equal(holdsSeat(game, "zed", game.players[0].seatToken), false);
    });

    test("only the owner token is the owner", () => {

        const game = makeGame();
        game.ownerToken = newToken();

        assert.equal(isOwner(game, game.ownerToken), true);
        assert.equal(isOwner(game, newToken()), false);
        assert.equal(isOwner(game, undefined), false);
    });

    test("games from before tokens stay open to everyone", () => {

        const game = makeGame();

        assert.equal(holdsSeat(game, "ana", ""), true);
        assert.equal(isOwner(game, ""), true);
    });

    test("token comparison rejects near misses and empties", () => {

        assert.equal(tokensMatch("abc", "abc"), true);
        assert.equal(tokensMatch("abc", "abd"), false);
        assert.equal(tokensMatch("abc", "ab"), false);
        assert.equal(tokensMatch("", ""), false);
    });

    test("game data sent to players never includes tokens or the pack", () => {

        const game = makeGame();
        game.ownerToken = newToken();
        game.players.forEach(player => { player.seatToken = newToken(); });

        const sent = JSON.stringify(game);

        assert.ok(!sent.includes(game.ownerToken));
        game.players.forEach(player => assert.ok(!sent.includes(player.seatToken)));
        assert.equal(JSON.parse(sent).cards, undefined);
        assert.equal(JSON.parse(sent).secured, true);
    });
});
