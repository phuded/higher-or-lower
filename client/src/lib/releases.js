// What's new: release notes, newest first. The version comes from package.json ("3.4.0"
// shows as "3.4"): bump it there and add a release here with the same number, and everyone
// sees a "New" dot until they've read it.

/* global __APP_VERSION__ */
export const APP_VERSION = __APP_VERSION__.split(".").slice(0, 2).join(".");

export const releases = [
  {
    version: "3.4",
    date: "22 December 2026",
    title: "Sign in up top, aces your way",
    sections: [
      {
        items: [
          "Sign in, change player or sign out from the button at the top right",
          "House rule: play aces high (above a king) or low (below a 2)",
          "This What's new page, with a dot when there's something new",
          "The home-screen app is called Higher or Lower",
          "Pause is just its icon on phones, so the result shows the player's full name"
        ]
      }
    ]
  },
  {
    version: "3.3",
    date: "20 December 2026",
    title: "Smoother and nicer to hear",
    sections: [
      {
        items: [
          "New sounds: card swishes, bells, wood notes and clinking glasses instead of beeps",
          "Sound comes back after the app has been in the background",
          "Turns are smooth: the cards keep their size and slide instead of jumping",
          "The result badge names who guessed: \"annika got it wrong!\"",
          "PIN dots that show properly on iPhone",
          "A wrong guess with nothing bet is still a drink",
          "A smaller banner, with drinks in the picture",
          "The bottom bar no longer covers the last buttons"
        ]
      }
    ]
  },
  {
    version: "3.2",
    date: "20 December 2026",
    title: "Party tricks",
    sections: [
      {
        items: [
          "Game sounds, with a mute button in the top bar",
          "Hand out drinks after 3 right in a row",
          "End-of-game awards and a one-tap rematch",
          "Turn alerts: a buzz when it's your turn, even with the game closed",
          "The drink pop-up shows sooner and fits the closed iPhone Duo"
        ]
      }
    ]
  },
  {
    version: "3.1",
    date: "20 December 2026",
    title: "Settling in",
    sections: [
      {
        items: [
          "Add the game to your home screen, with a new icon",
          "Switch player by tapping your name",
          "Top drinkers: biggest drink, total drinks, and best and worst runs",
          "Keep a finished game, or hand the table over to someone else",
          "A quicker card flip, and the result sits above the heading",
          "Notifications drop in at the top, clear of Higher and Lower"
        ]
      }
    ]
  },
  {
    version: "3.0",
    date: "19 December 2026",
    title: "The big redesign",
    sections: [
      {
        items: [
          "A new card-table look that fits phones, the iPhone Duo (open or closed), iPads and laptops",
          "Online: moves show up on everyone's phone straight away, and you can see who's at the table",
          "Sign in on any phone with your name and a 4-digit PIN",
          "See your games on the start screen and rejoin with one tap",
          "Pause a game and carry on later, with or without anyone who's missing",
          "Your seat is yours: nobody can play your turns from a game link"
        ]
      }
    ]
  },
  {
    version: "2.0",
    date: "April 2026",
    title: "A fresh coat of paint",
    sections: [
      {
        items: [
          "Rebuilt with a modern look, replacing the old jQuery Mobile screens"
        ]
      }
    ]
  },
  {
    version: "1.1",
    date: "March 2019",
    title: "A new menu",
    sections: [
      {
        items: [
          "A new start menu",
          "Highlighted buttons and lots of styling tweaks"
        ]
      }
    ]
  },
  {
    version: "1.0",
    date: "December 2018",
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
