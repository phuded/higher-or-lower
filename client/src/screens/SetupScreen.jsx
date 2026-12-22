import {useEffect, useRef, useState} from "react";
import {ArrowLeft, Beer, Check, ChevronRight, GlassWater, Loader2, LogIn, Martini, Pause, Play, Plus, RotateCcw, Spade, Trash2, Users, Wine} from "lucide-react";
import {ownerToken} from "../access";
import {Button} from "../components/button";
import {cn} from "../lib/utils";
import {drinkOptions, activePlayers, tableName} from "../lib/game";
import {SetupCard, SummaryRow, Sheet, Empty, Field, PlayerName, Avatar} from "../components/ui";
import {PlayingCard} from "../components/cards";
import {InstallCard} from "../components/install";
import {AlertsCard} from "../components/alerts";
import {APP_VERSION, releases, hasUnseenRelease, markReleaseSeen} from "../lib/releases";

export const drinkIcons = {
  drink_beer_draught: Beer,
  drink_beer_bottle: Beer,
  drink_spirit_mixed: Martini,
  drink_spirit_pure: GlassWater,
  drink_wine: Wine
};

export const gameOptions = [
  ["playAsAnyone", "Play as anyone", "Anyone can take any turn"],
  ["betAnyCard", "Bet on any card", "Not just the risky 6 to 10"],
  ["removeCards", "Remove played cards", "No repeats until the deck ends"],
  ["limitBetsToOne", "Limit bets to 1", "Keep it civilised"],
  ["giveDrinks", "Hand out drinks", "3 right in a row: pick who drinks"],
  ["wholePack", "Use the whole pack", "52 cards, a long night"]
];

export function SetupScreen(props) {
  const {
    view,
    setup,
    hasActiveGame,
    players,
    games,
    loading,
    onView,
    onOpenSignIn,
    onOpenGameList,
    onOpenGamePlayerList,
    onChooseNewGame,
    onChooseExistingGame,
    onPlayGame,
    currentGameId,
    onDeleteGame,
    isAdmin,
    onSetupChange,
    onStart,
    onCancelMenu
  } = props;

  if (view === "games") {
    return (
      <Sheet title="All games" subtitle={isAdmin ? "Admin: you can delete any table." : "Tap a table to join it, or to get back in."} onBack={() => onView("form")} loading={loading.games}>
        <div className="grid gap-2">
          {games.map((game) => {
            const noCards = game.cardsLeft === 0;
            const canDelete = isAdmin || noCards || !game.secured || Boolean(ownerToken(game._id));
            const active = activePlayers(game);
            return (
              <div key={game._id} className={cn("list-row", noCards && "opacity-50")}>
                <button className="flex min-w-0 flex-1 items-center gap-3 text-left" disabled={noCards || loading.game} onClick={() => onPlayGame(game)}>
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-gold/15 text-gold"><Spade size={18} /></span>
                  <span className="min-w-0">
                    <span className={cn("block truncate font-semibold text-white", noCards && "line-through")}>{tableName(game)}</span>
                    <span className="block truncate text-sm text-emerald-100/60">
                      {game.owner} · {noCards ? "finished" : `${game.paused ? "paused · " : ""}${game.cardsLeft} cards left`}{active.length ? ` · ${active.join(", ")}` : ""}
                    </span>
                  </span>
                </button>
                {canDelete && (
                  <Button size="icon" variant="ghost" onClick={() => onDeleteGame(game._id)} aria-label={`Delete ${tableName(game)}`}>
                    <Trash2 size={16} />
                  </Button>
                )}
              </div>
            );
          })}
        </div>
        {!loading.games && games.length === 0 && <Empty>No games yet. Start a new one.</Empty>}
      </Sheet>
    );
  }

  if (view === "releases") {
    return (
      <Sheet title="What's new" subtitle={`You're on version ${APP_VERSION}`} onBack={() => onView("form")}>
        <div className="grid gap-6 p-2">
          {releases.map((release) => (
            <article key={release.version} className="grid gap-3">
              <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className={cn("release-tag", release.version === APP_VERSION && "is-current")}>v{release.version}</span>
                <h2 className="font-display text-lg font-bold text-white">{release.title}</h2>
                <span className="text-xs text-emerald-100/50">{release.date}</span>
              </header>
              {release.sections.map((section, index) => (
                <div key={section.heading || index} className="grid gap-1.5">
                  {section.heading && <h3 className="eyebrow">{section.heading}</h3>}
                  <ul className="release-list">
                    {section.items.map((item) => <li key={item}>{item}</li>)}
                  </ul>
                </div>
              ))}
            </article>
          ))}
        </div>
      </Sheet>
    );
  }

  if (view === "gamePlayers") {
    const others = players.filter((player) => player.name !== setup.playerName);
    return (
      <Sheet title="Invite players" subtitle={`${setup.extraPlayers.length} selected`} onBack={() => onView("form")} backLabel="Done" loading={loading.players}>
        <div className="grid gap-2 sm:grid-cols-2">
          {others.map((player) => {
            const checked = setup.extraPlayers.includes(player.name);
            return (
              <label key={player._id} className={cn("list-row cursor-pointer", checked && "is-selected")}>
                <input
                  className="sr-only"
                  type="checkbox"
                  checked={checked}
                  onChange={(event) => onSetupChange((state) => ({
                    ...state,
                    extraPlayers: event.target.checked
                      ? [...state.extraPlayers, player.name]
                      : state.extraPlayers.filter((name) => name !== player.name)
                  }))}
                />
                <Avatar name={player.name} />
                <PlayerName player={player} />
                <span className={cn("check-dot ml-auto", checked && "is-checked")}>{checked && <Check size={14} strokeWidth={3} />}</span>
              </label>
            );
          })}
        </div>
        {!loading.players && others.length === 0 && <Empty>No one else to invite yet.</Empty>}
      </Sheet>
    );
  }

  const isNew = setup.mode !== "existing";

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
      <section className="grid gap-4">
        <Hero />

        <InstallCard />
        <AlertsCard me={setup.playerName} compact />

        <ActiveGames
          games={games}
          me={setup.playerName}
          currentGameId={currentGameId}
          joiningId={loading.joining}
          busy={loading.game}
          onPlay={onPlayGame}
          onSeeAll={onOpenGameList}
        />

        <SetupCard step={1} title="Game" done={isNew || Boolean(setup.selectedGameName)}>
          <div className="segmented">
            <button className={cn(isNew && "is-active")} onClick={onChooseNewGame}><Plus size={16} /> New game</button>
            <button className={cn(!isNew && "is-active")} onClick={onOpenGameList}><LogIn size={16} /> Join game</button>
          </div>
          {isNew ? (
            <Field label="Table name">
              <input
                className="input"
                placeholder="Optional, e.g. Friday night"
                autoComplete="off"
                value={setup.gameName}
                onChange={(event) => onSetupChange((state) => ({...state, gameName: event.target.value}))}
              />
            </Field>
          ) : (
            <button className="list-row is-selected" onClick={onOpenGameList}>
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-gold/15 text-gold"><Spade size={18} /></span>
              <span className="min-w-0 text-left">
                <span className="block text-sm text-emerald-100/60">Joining</span>
                <span className="block truncate font-semibold text-white">{setup.selectedGameName || "Choose a game"}</span>
              </span>
              <ChevronRight className="ml-auto text-emerald-100/50" size={18} />
            </button>
          )}
        </SetupCard>

        {isNew && (
          <>
            <SetupCard step={2} title="Invite players" optional>
              <button className="list-row" onClick={onOpenGamePlayerList}>
                <div className="flex -space-x-2">
                  {setup.extraPlayers.length === 0 && <span className="grid size-9 place-items-center rounded-full border border-dashed border-white/30 text-emerald-100/60"><Plus size={16} /></span>}
                  {setup.extraPlayers.slice(0, 5).map((name) => <Avatar key={name} name={name} ring />)}
                </div>
                <span className="min-w-0 truncate text-left text-sm text-emerald-50">
                  {setup.extraPlayers.length ? setup.extraPlayers.join(", ") : "Choose who's joining you"}
                </span>
                <ChevronRight className="ml-auto shrink-0 text-emerald-100/50" size={18} />
              </button>
            </SetupCard>

            <SetupCard step={3} title="What are you drinking?">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
                {drinkOptions.map((option) => {
                  const Icon = drinkIcons[option.id] || Beer;
                  const selected = setup.drinkChoice === option.id;
                  return (
                    <label key={option.id} className={cn("drink-tile", selected && "is-selected")}>
                      <input
                        className="sr-only"
                        type="radio"
                        name="drink"
                        checked={selected}
                        onChange={() => onSetupChange((state) => ({...state, drinkChoice: option.id, drinkType: option.value}))}
                      />
                      <Icon size={26} strokeWidth={1.75} />
                      <span className="font-semibold">{option.label}</span>
                      <span className="text-xs opacity-70">by the {option.value}</span>
                    </label>
                  );
                })}
              </div>
            </SetupCard>

            <SetupCard step={4} title="House rules">
              <div className="grid gap-2 sm:grid-cols-2">
                {/* A card like the switches below, across the full width: a two-way choice, not on/off */}
                <div className="toggle-row sm:col-span-2">
                  <span className="min-w-0">
                    <span className="block font-semibold text-white">Aces</span>
                    <span className="block text-xs text-emerald-100/60">{setup.options.acesLow ? "Low: below a 2" : "High: above a king"}</span>
                  </span>
                  <div className="ace-choice" role="radiogroup" aria-label="Aces">
                    {[[false, "High"], [true, "Low"]].map(([low, label]) => (
                      <button
                        key={label}
                        type="button"
                        role="radio"
                        aria-checked={Boolean(setup.options.acesLow) === low}
                        aria-label={`Aces ${label.toLowerCase()}`}
                        className={cn(Boolean(setup.options.acesLow) === low && "is-active")}
                        onClick={() => onSetupChange((state) => ({...state, options: {...state.options, acesLow: low}}))}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                {gameOptions.map(([key, label, hint]) => (
                  <label key={key} className="toggle-row">
                    <span className="min-w-0">
                      <span className="block font-semibold text-white">{label}</span>
                      <span className="block text-xs text-emerald-100/60">{hint}</span>
                    </span>
                    <input
                      className="switch"
                      type="checkbox"
                      role="switch"
                      checked={setup.options[key]}
                      onChange={(event) => onSetupChange((state) => ({
                        ...state,
                        options: {...state.options, [key]: event.target.checked}
                      }))}
                    />
                  </label>
                ))}
              </div>
            </SetupCard>
          </>
        )}
      </section>

      <aside className="glass z-10 grid gap-4 p-5 lg:sticky lg:top-24">
        <div className="hidden lg:block">
          <p className="eyebrow">Ready?</p>
          <h2 className="font-display text-2xl font-bold text-white">{isNew ? "Deal a new table" : "Take a seat"}</h2>
        </div>
        <dl className="hidden gap-2 text-sm lg:grid">
          <SummaryRow label="Player" value={setup.playerName || "Not signed in"} muted={!setup.playerName} />
          <SummaryRow label="Game" value={isNew ? (setup.gameName || "New game") : (setup.selectedGameName || "Not chosen")} muted={!isNew && !setup.selectedGameName} />
          {isNew && <SummaryRow label="Players" value={`${setup.extraPlayers.length + (setup.playerName ? 1 : 0)}`} />}
          {isNew && <SummaryRow label="Drinking" value={drinkOptions.find((option) => option.id === setup.drinkChoice)?.label} />}
        </dl>
        <Button size="lg" className="w-full" disabled={loading.game} onClick={onStart}>
          {loading.game ? <Loader2 className="animate-spin" size={18} /> : <Play size={18} />}
          {!setup.playerName ? "Sign in to play" : isNew ? "Start game" : "Join game"}
        </Button>
        {hasActiveGame && (
          <Button className="w-full" variant="secondary" onClick={onCancelMenu}>
            <ArrowLeft size={16} /> Back to current game
          </Button>
        )}
      </aside>

      <WhatsNewLink onOpen={() => onView("releases")} />
    </div>
  );
}

// Bottom of the menu: the version, and a gold dot until you've read what's new in it
function WhatsNewLink({onOpen}) {
  const [unseen] = useState(hasUnseenRelease);
  return (
    <button
      type="button"
      className="whats-new-link lg:col-span-2"
      onClick={() => {
        markReleaseSeen();
        onOpen();
        // The link is at the bottom of the menu: start the notes at the top
        window.scrollTo({top: 0});
      }}
    >
      Version {APP_VERSION} · What's new
      {unseen && <span className="whats-new-dot" aria-label="New" />}
    </button>
  );
}

const DAY = 24 * 60 * 60 * 1000;

// Your tables first (Rejoin), then other tables played in the last day (Join). Older
// tables you're not in stay out of the way under "All games".
function ActiveGames({games, me, currentGameId, joiningId, busy, onPlay, onSeeAll}) {
  const live = games.filter((game) => game.cardsLeft > 0);
  const isMine = (game) => me && (game.players || []).some((player) => player.name === me);
  const myTurn = (game) => me && game.currentPlayerName === me && !game.paused;
  const mine = live.filter((game) => isMine(game) || game._id === currentGameId)
    .sort((a, b) => Number(myTurn(b)) - Number(myTurn(a)))
    .slice(0, 5);
  const recent = live
    .filter((game) => !mine.includes(game) && Date.now() - new Date(game.updatedAt || 0).getTime() < DAY)
    .slice(0, 5);
  if (!mine.length && !recent.length) return null;

  const row = (game, kind) => {
    const current = game._id === currentGameId;
    const label = current ? "Back" : kind === "mine" ? "Rejoin" : "Join";
    const Icon = current ? ArrowLeft : kind === "mine" ? RotateCcw : LogIn;
    const seated = activePlayers(game);
    return (
      <div key={game._id} className={cn("list-row", kind === "mine" && "is-selected")}>
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-gold/15 text-gold"><Spade size={18} /></span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="truncate font-semibold text-white">{tableName(game)}</span>
            {kind === "mine" && myTurn(game) && !current && <span className="shrink-0 rounded-full bg-gold px-2 py-0.5 text-xs font-bold text-felt-950">Your turn</span>}
          </span>
          <span className="flex items-center gap-1.5 truncate text-sm text-emerald-100/60">
            {game.paused && <><Pause size={12} className="shrink-0 text-gold" /> paused ·</>}
            <Users size={12} className="shrink-0" /> <span className="truncate">{seated.length ? seated.join(", ") : game.owner}</span>
            <span className="shrink-0">· {game.cardsLeft} left</span>
          </span>
        </span>
        <Button size="sm" variant={kind === "mine" ? "default" : "secondary"} disabled={busy} onClick={() => onPlay(game)} aria-label={`${label} ${tableName(game)}`}>
          {joiningId === game._id ? <Loader2 className="animate-spin" size={14} /> : <Icon size={14} />} {label}
        </Button>
      </div>
    );
  };

  return (
    <section className="glass grid gap-4 p-4 sm:p-5">
      {mine.length > 0 && (
        <div className="grid gap-2">
          <p className="eyebrow">Your games</p>
          {mine.map((game) => row(game, "mine"))}
        </div>
      )}
      {recent.length > 0 && (
        <div className="grid gap-2">
          <p className="eyebrow">Tables on now</p>
          {recent.map((game) => row(game, "other"))}
        </div>
      )}
      <button className="justify-self-start text-sm font-semibold text-gold" onClick={onSeeAll}>All games</button>
    </section>
  );
}

export function Hero() {
  return (
    <div className="hero">
      <div className="relative z-10 max-w-md sm:w-[calc(100%-14rem)]">
        <p className="eyebrow">The Ultimate Drinking Game</p>
        <h1 className="font-display text-2xl leading-[1.05] font-extrabold text-white sm:text-3xl">
          Guess correctly or you must <span className="text-gold">Drink!</span>
        </h1>
        <p className="mt-2 text-sm text-emerald-100/70">Guess if the next card is higher or lower. Get it wrong and you drink for every card on the table.</p>
      </div>
      <div className="hero-cards" aria-hidden="true">
        <PlayingCard card={{value: 14, suit: "spades"}} className="hero-card hero-card-1" />
        <PlayingCard card={{value: 12, suit: "hearts"}} className="hero-card hero-card-2" />
        <PlayingCard card={{value: 7, suit: "diamonds"}} className="hero-card hero-card-3" />
        <HeroPint />
        <HeroShot />
      </div>
    </div>
  );
}

function HeroPint() {
  return (
    <svg className="hero-pint" viewBox="0 0 64 96">
      <defs>
        <linearGradient id="hero-beer" x1="0" x2="1">
          <stop offset="0" stopColor="#f5a623" />
          <stop offset="0.55" stopColor="#ffc94d" />
          <stop offset="1" stopColor="#e08e0b" />
        </linearGradient>
      </defs>
      <path d="M8 20 L56 20 L50 92 L14 92 Z" fill="url(#hero-beer)" />
      <path d="M8 20 L56 20 L50 92 L14 92 Z" fill="none" stroke="rgb(255 255 255 / 0.55)" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M17 30 L20 84" stroke="rgb(255 255 255 / 0.45)" strokeWidth="3" strokeLinecap="round" />
      <circle cx="34" cy="60" r="2" fill="rgb(255 255 255 / 0.6)" />
      <circle cx="41" cy="44" r="1.6" fill="rgb(255 255 255 / 0.6)" />
      <circle cx="29" cy="76" r="1.4" fill="rgb(255 255 255 / 0.6)" />
      <path d="M5 22 C3 10 14 6 20 10 C23 2 36 2 39 9 C45 4 58 8 57 18 C61 20 60 27 55 27 L9 27 C3 27 2 23 5 22 Z" fill="#fff8e7" />
    </svg>
  );
}

function HeroShot() {
  return (
    <svg className="hero-shot" viewBox="0 0 48 56">
      <path d="M6 6 L42 6 L37 52 L11 52 Z" fill="rgb(255 255 255 / 0.12)" stroke="rgb(255 255 255 / 0.6)" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M9.5 22 L38.5 22 L37 44 L11 44 Z" fill="#d9822b" />
      <path d="M11 44 L37 44 L37 52 L11 52 Z" fill="rgb(255 255 255 / 0.35)" />
    </svg>
  );
}

// Name + 4-digit PIN. New names sign up; existing names need their PIN. Players who've
// played before are listed: tap your name, then enter your PIN.
const PICK_COUNT = 12;

export function SignInForm({initialName, players, current, onSignIn, onCancel, onSignOut}) {
  const knownNames = players.map((player) => player.name);
  const recent = [...players]
    .filter((player) => player.name)
    .sort((a, b) => new Date(b.lastPlayed || 0) - new Date(a.lastPlayed || 0));
  const [showAll, setShowAll] = useState(false);
  const picks = showAll ? recent : recent.slice(0, PICK_COUNT);
  const [name, setName] = useState(initialName);
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const nameRef = useRef(null);
  const pinRef = useRef(null);
  const cleanName = name.trim().toLowerCase();
  const known = knownNames.includes(cleanName);

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    const problem = await onSignIn(cleanName, pin);
    setBusy(false);
    if (problem) {
      setError(problem);
      setPin("");
      pinRef.current?.focus({preventScroll: true});
    }
  }

  // Start typing straight away on a computer. Not on a phone: focusing there scrolls the
  // page down to the box and pops up the keyboard before you've chosen to sign in.
  useEffect(() => {
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    (initialName ? pinRef : nameRef).current?.focus({preventScroll: true});
  }, [initialName]);

  function pick(chosen) {
    // Picking yourself while switching: nothing to change, go back
    if (current && chosen === current) {
      onCancel?.();
      return;
    }
    setName(chosen);
    setPin("");
    setError("");
    pinRef.current?.focus({preventScroll: true});
  }

  return (
    <form className="grid gap-3" onSubmit={submit}>
      {current && <p className="min-w-0 truncate text-sm text-emerald-100/70">Signed in as <b className="text-white">{current}</b></p>}
      {picks.length > 0 && (
        <div className="grid gap-2">
          <p className="text-sm text-emerald-100/70">Tap your name</p>
          <div className="flex flex-wrap gap-2">
            {picks.map((player) => (
              <button
                key={player.name}
                type="button"
                className={cn("player-pick", cleanName === player.name && "is-picked")}
                onClick={() => pick(player.name)}
                aria-pressed={cleanName === player.name}
              >
                <Avatar name={player.name} size="sm" />
                <span className="truncate">{player.name}{player.name === current ? " (you)" : ""}</span>
              </button>
            ))}
            {!showAll && recent.length > PICK_COUNT && (
              <button type="button" className="player-pick is-more" onClick={() => setShowAll(true)}>
                +{recent.length - PICK_COUNT} more
              </button>
            )}
          </div>
          <p className="text-xs text-emerald-100/50">New here? Type a name below.</p>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_9rem]">
        <Field label="Your name">
          <input
            className="input lowercase"
            value={name}
            onChange={(event) => setName(event.target.value.replace(/\s/g, ""))}
            maxLength="8"
            required
            ref={nameRef}
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="username"
            list="known-players"
            placeholder="e.g. matt"
          />
          <datalist id="known-players">
            {knownNames.map((known) => <option key={known} value={known} />)}
          </datalist>
        </Field>
        <Field label={known ? "Your PIN" : cleanName ? "Pick a 4-digit PIN" : "4-digit PIN"}>
          <div className="pin-box">
          <input
            ref={pinRef}
            className="input pin-input"
            // A masked text box, not type="password": iOS otherwise offers a "strong password"
            // and asks to save it, which is all wrong for a 4-digit game PIN
            type="text"
            inputMode="numeric"
            pattern="[0-9]{4}"
            maxLength="4"
            required
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            value={pin}
            onChange={(event) => setPin(event.target.value.replace(/\D/g, "").slice(0, 4))}
            aria-label="PIN"
          />
          {/* Our own dots: iPhones drew the browser's masked digits as striped blocks */}
          <span className="pin-dots" aria-hidden="true">
            {[0, 1, 2, 3].map((slot) => <span key={slot} className={cn("pin-dot", slot < pin.length && "is-filled")} />)}
          </span>
          </div>
        </Field>
      </div>
      {error && <p className="text-sm font-semibold text-red-300" role="alert">{error}</p>}
      <Button type="submit" size="lg" disabled={busy || !cleanName || pin.length !== 4}>
        {busy ? <Loader2 size={18} className="animate-spin" /> : <LogIn size={18} />}
        {known ? `Sign in as ${cleanName}` : cleanName ? `Join as ${cleanName}` : "Let's play"}
      </Button>
      <p className="text-xs text-emerald-100/60">
        {known
          ? "Welcome back. Enter the PIN you picked when you joined."
          : "New here? Pick a name and any 4 digits; you'll use them to sign in on any phone."}
      </p>
      {onSignOut && (
        <button type="button" className="justify-self-start text-sm font-semibold text-emerald-100/60 hover:text-white" onClick={onSignOut}>
          Sign out of this phone
        </button>
      )}
    </form>
  );
}
