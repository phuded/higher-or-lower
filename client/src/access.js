// Seat and owner tokens, kept on this device. A seat token proves "I am this player in
// this game"; the owner token proves "I created this game". The server never shows
// them to anyone else, so they live in localStorage and travel in invite links (?k=).

const seatKey = (gameId, player) => `hol:seat:${gameId}:${player}`;
const ownerKey = (gameId) => `hol:owner:${gameId}`;

function read(key) {
  try {
    return localStorage.getItem(key) || "";
  } catch {
    return "";
  }
}

function write(key, value) {
  try {
    if (value) localStorage.setItem(key, value);
  } catch {
    // Private mode or storage full: the game still works, this device just can't remember the seat
  }
}

export function seatToken(gameId, player) {
  return read(seatKey(gameId, player));
}

export function ownerToken(gameId) {
  return read(ownerKey(gameId));
}

export function saveAccess(gameId, access) {
  if (!gameId || !access) return;
  write(ownerKey(gameId), access.owner);
  Object.entries(access.seats || {}).forEach(([player, token]) => write(seatKey(gameId, player), token));
}

// Who is signed in on this device (name + PIN gave us a player token)
const meKey = "hol:me";

export function signedInPlayer() {
  try {
    const me = JSON.parse(localStorage.getItem(meKey) || "null");
    return me?.name && me?.token ? me : null;
  } catch {
    return null;
  }
}

export function saveSignIn(name, token) {
  try {
    localStorage.setItem(meKey, JSON.stringify({name, token}));
  } catch {
    // Private mode: signed in for this visit only
  }
}

export function signOut() {
  try {
    localStorage.removeItem(meKey);
  } catch {
    // nothing to remove
  }
}

export function playerToken(name) {
  const me = signedInPlayer();
  return me && me.name === name ? me.token : "";
}

export function accessHeaders(gameId, player) {
  const headers = {};
  const signedIn = player ? playerToken(player) : "";
  if (signedIn) headers["X-Player-Token"] = signedIn;
  const seat = player ? seatToken(gameId, player) : "";
  const owner = ownerToken(gameId);
  if (seat) headers["X-Seat-Token"] = seat;
  if (owner) headers["X-Owner-Token"] = owner;
  return headers;
}

// Which seat this device last sat in for a game, so a reload of /<game>/ finds it again
// (someone who joined from an invite link without signing in)
export function rememberSeat(gameId, player) {
  write(`hol:sat:${gameId}`, player);
}

export function rememberedSeat(gameId) {
  const player = read(`hol:sat:${gameId}`);
  return player && seatToken(gameId, player) ? player : "";
}

// Reads ?k= from an invite link, saves it for that seat and removes it from the address bar
export function takeInviteToken(gameId, player) {
  const url = new URL(window.location.href);
  const token = url.searchParams.get("k");
  if (!token) return false;
  write(seatKey(gameId, player), token);
  url.searchParams.delete("k");
  history.replaceState({}, "", url.pathname + url.search);
  return true;
}

// The link to send friends: each opens it and plays as whoever they sign in as
export function gameLink(origin, gameId) {
  return `${origin}/${gameId}/`;
}

export function inviteLink(base, gameId, player) {
  const token = seatToken(gameId, player);
  return `${base}/${player}${token ? `/?k=${encodeURIComponent(token)}` : ""}`;
}
