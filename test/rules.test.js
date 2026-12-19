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

describe("the hidden cheat", () => {

    test("a lucky seat is dealt a winning card, once", () => {

        // Only one card in the pack beats a guess of lower on 9: the 2
        const game = makeGame({current: 9, next: [12, 13, 2, 14, 11]});
        game.players[0].lucky = true;

        rules.playTurn(game, false, 0);

        assert.equal(game.status, true);
        assert.equal(game.currentCard.value, 2);
        assert.equal(game.players[0].lucky, false);
    });

    test("with no winning card left, luck is used up and the deal is normal", () => {

        const game = makeGame({current: 14, next: [3, 4]});
        game.players[0].lucky = true;

        // Guessing higher than an Ace with no Aces left can't be helped
        rules.playTurn(game, true, 0);

        assert.equal(game.status, false);
        assert.equal(game.players[0].lucky, false);
    });

    test("other players aren't affected, and nobody can see who is lucky", () => {

        const game = makeGame({current: 9, next: [2]});
        game.players[1].lucky = true;

        assert.equal(JSON.stringify(game).includes("lucky"), false);
        rules.playTurn(game, true, 0);
        assert.equal(game.status, false, "ana gets an ordinary card");
        assert.equal(game.players[1].lucky, true, "ben's luck is still waiting");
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
