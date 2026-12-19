import {Check, X} from "lucide-react";
import {cn} from "../lib/utils";
import {rankName} from "../lib/game";

export function ResultBadge({status}) {
  if (status !== true && status !== false) return null;
  return (
    <div key={String(status)} className={cn("result-badge", status ? "is-win" : "is-lose")}>
      {status ? <><Check size={16} strokeWidth={3} /> Correct!</> : <><X size={16} strokeWidth={3} /> Wrong. Drink!</>}
    </div>
  );
}

export function DeckStack({count}) {
  if (!count) return null;
  return (
    <div className="deck-stack" aria-label={`${count} cards in the deck`}>
      <div className="card-back" />
      <div className="card-back" />
      <div className="card-back" />
    </div>
  );
}

export function CardLane({game, cardLane, cardAnimation}) {
  if (cardAnimation) {
    const hasLeftCard = Boolean(cardAnimation.left);
    return (
      <div className={cn("card-window", hasLeftCard ? "card-window-pair" : "card-window-first")}>
        <div className={cn("card-track", hasLeftCard ? "card-track-slide" : "card-track-first")}>
          {hasLeftCard && <CardFace card={cardAnimation.left} previous />}
          {cardAnimation.from && <CardFace card={cardAnimation.from} />}
          {cardAnimation.to && <CardFace card={cardAnimation.to} entering revealAfterSlide={hasLeftCard} />}
        </div>
      </div>
    );
  }

  const current = cardLane.current || game.currentCard;
  const cards = cardLane.left ? [cardLane.left, current] : [current].filter(Boolean);

  return (
    <div className={cn("card-window", cards.length > 1 ? "card-window-pair" : "card-window-single")}>
      <div className="card-track">
        {cards.map((card, index) => (
          <CardFace key={`${card.suit}-${card.value}-${index}`} card={card} previous={cards.length > 1 && index === 0} />
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Scores                                                              */
/* ------------------------------------------------------------------ */

export const suitSymbols = {hearts: "♥", diamonds: "♦", clubs: "♣", spades: "♠"};

export const rankLabels = {11: "J", 12: "Q", 13: "K", 14: "A"};

export function PlayingCard({card, className}) {
  const value = Number(card.value);
  const rank = rankLabels[value] || String(value);
  const symbol = suitSymbols[card.suit] || "♠";
  const red = card.suit === "hearts" || card.suit === "diamonds";
  const isFace = value >= 11 && value <= 13;
  return (
    <div className={cn("playing-card", red ? "is-red" : "is-black", className)} role="img" aria-label={`${rankName(value)} of ${card.suit}`}>
      <span className="pc-corner pc-corner-top"><span>{rank}</span><span>{symbol}</span></span>
      <span className={cn("pc-center", isFace && "is-face")}>
        {isFace ? <><span className="pc-face-rank">{rank}</span><span className="pc-face-suit">{symbol}</span></> : symbol}
      </span>
      <span className="pc-corner pc-corner-bottom"><span>{rank}</span><span>{symbol}</span></span>
    </div>
  );
}

export function CardFace({card, entering, revealAfterSlide, previous}) {
  return (
    <PlayingCard
      card={card}
      className={cn("card-face", previous && "is-previous", entering && "card-face-entering", revealAfterSlide && "card-face-entering-delayed")}
    />
  );
}
