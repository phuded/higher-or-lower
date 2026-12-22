// What's new: release notes, newest first. The version comes from package.json ("3.4.0"
// shows as "3.4"): bump it there and add a release here with the same number, and everyone
// sees a "New" dot until they've read it.

/* global __APP_VERSION__ */
export const APP_VERSION = __APP_VERSION__.split(".").slice(0, 2).join(".");

export const releases = [
  {
    version: "3.4",
    date: "22 December 2026",
    title: "The big redesign",
    sections: [
      {
        heading: "Latest changes",
        items: [
          "Sign in, change player or sign out from the button at the top right",
          "House rule: play aces high (above a king) or low (below a 2)",
          "New sounds: card swishes, bells, wood notes and clinking glasses instead of beeps",
          "Sound comes back after the app has been in the background",
          "Turns are smooth: the cards keep their size and slide instead of jumping",
          "The result badge names who guessed: \"annika got it wrong!\"",
          "The home-screen app is called Higher or Lower"
        ]
      },
      {
        heading: "Playing",
        items: [
          "A new card-table look that fits phones, the iPhone Duo (open or closed), iPads and laptops",
          "Sign in on any phone with your name and a 4-digit PIN",
          "See your games on the start screen and rejoin with one tap",
          "Pause a game and carry on later, with or without anyone who's missing",
          "Hand out drinks after 3 right in a row",
          "End-of-game awards and a one-tap rematch",
          "A wrong guess with nothing bet is still a drink"
        ]
      },
      {
        heading: "At the table",
        items: [
          "Moves show up on everyone's phone straight away",
          "Turn alerts: a buzz when it's your turn, even with the game closed",
          "Add the game to your home screen to use it like an app",
          "Top drinkers: biggest drink, total drinks, and best and worst runs"
        ]
      }
    ]
  },
  {
    version: "1.0",
    date: "2019",
    title: "The original",
    sections: [
      {
        items: [
          "Higher or lower with bets, a pot that grows and drinks for a wrong guess",
          "Scores for every game and a Top Drinkers board"
        ]
      }
    ]
  }
];

const seenKey = "hol:seen-version";

export function hasUnseenRelease() {
  try {
    return localStorage.getItem(seenKey) !== APP_VERSION;
  } catch {
    return false;
  }
}

export function markReleaseSeen() {
  try {
    localStorage.setItem(seenKey, APP_VERSION);
  } catch {
    // Private mode: the dot shows again next visit
  }
}
