import {Beer, Wine} from "lucide-react";

export const drinkOptions = [
  {id: "drink_beer_draught", label: "Draft Beer", value: "finger"},
  {id: "drink_beer_bottle", label: "Bottled Beer", value: "swig"},
  {id: "drink_spirit_mixed", label: "Mixed Spirit", value: "finger"},
  {id: "drink_spirit_pure", label: "Pure Spirit", value: "shot"},
  {id: "drink_wine", label: "Wine", value: "sip"}
];

export const defaultOptions = {
  playAsAnyone: false,
  betAnyCard: false,
  removeCards: true,
  limitBetsToOne: false,
  wholePack: false,
  giveDrinks: true,
  acesLow: false
};

// How long a wrong card stays in view, after it has landed, before the drink pop-up
// How long a turn's card slide and flip takes (matches the card animations in styles.css)
export const CARD_FLIP_MS = 1400;
export const WRONG_CARD_PAUSE_MS = 700;

export const initialSetup = {
  playerName: "",
  selectedGameId: "",
  selectedGameName: "",
  mode: "idle",
  gameName: "",
  extraPlayers: [],
  drinkChoice: "drink_beer_draught",
  drinkType: "finger",
  options: defaultOptions
};

export function rankName(value) {
  return {11: "Jack", 12: "Queen", 13: "King", 14: "Ace"}[value] || String(value);
}

export function capitalise(text = "") {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// What to call a table. Tables named only by their start time (the old default) go by
// their creator instead, so two tables started the same minute can't be mixed up.
export function tableName(game) {
  if (!game) return "";
  return !game.name || /^\d{1,4}[/.-]/.test(game.name) ? `${game.owner}'s table` : game.name;
}

// Another table where it's this player's turn right now
export function yourTurnElsewhere(games, me, currentGameId) {
  if (!me) return null;
  return games.find((other) => other._id !== currentGameId && other.cardsLeft > 0 && !other.paused
    && other.currentPlayerName === me
    && (other.players || []).some((player) => player.name === me && player.active)) || null;
}

export function gameLabel(game) {
  return `${game.name} [${game.owner}]`;
}

export function activePlayers(game) {
  return (game.players || []).filter((player) => player.active).map((player) => player.name);
}

// True when game a is a newer state than the timestamp "since" (or we can't tell)
export function guessCount(game) {
  return (game?.players || []).reduce((total, player) => total + (player.stats?.guesses?.length || 0), 0);
}

export function isNewerGame(a, since) {
  if (!a?.updatedAt || !since) return true;
  return new Date(a.updatedAt).getTime() > new Date(since).getTime();
}

export function sameCard(a, b) {
  return a?.suit === b?.suit && Number(a?.value) === Number(b?.value);
}

export function drinkText(amount, type) {
  return `${amount} ${type}${amount === 1 ? "" : "s"}`;
}

export function preload(images) {
  images.forEach((src) => {
    const image = new Image();
    image.src = src;
  });
}

export function setCookie(playerName) {
  const expires = new Date(Date.now() + 86400000).toUTCString();
  document.cookie = `user=${playerName};expires=${expires};path=/`;
}

export function getCookie(name) {
  return document.cookie.split("; ").find((part) => part.startsWith(`${name}=`))?.split("=")[1];
}
