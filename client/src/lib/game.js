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
  wholePack: false
};

// How long a wrong card stays in view, after it has landed, before the drink pop-up
export const WRONG_CARD_PAUSE_MS = 1500;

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
