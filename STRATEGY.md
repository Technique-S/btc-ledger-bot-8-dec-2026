# Strategy: BTC Ledger — Trade 3 Assets, Keep the Most BTC

## Objective
Over a 3-day window of 15-minute candles on three assets, end with as much BTC-equivalent
(the ledger's value unit) as possible, net of fees and slippage. The score is final balance
multiplied by (1 - worst drawdown), so a smaller drawdown is worth real money even at a
slightly lower final balance.

## Why this shape
The final window is a different recording from the dev window, so nothing can be tuned to
its exact path. The strategy is therefore a robust, parameter-light trend follower with a
hard tail-risk cap, not a fitted predictor.

- **Diversified exposure.** A 33% slice of the account is allocated to each of the three
  assets (99% total). Whichever pool trends up is captured; no single pool has to win.
- **Entry only after an up candle.** A slice is bought only when the candle just closed
  above its open. This keeps cash out of a drifting-down pool at the start of a window and
  avoids buying every first down candle. It is a mild momentum filter, not a timing bet.
- **12% trailing stop per pool.** Each held slice remembers the highest close it has seen.
  When the close falls 12% below that peak, the whole slice is sold. This caps one pool's
  collapse instead of riding it to the end of the window, which is what the drawdown term
  punishes most. Because it is trailing, a pool that rallies and then gives back 12% is
  exited and does not bleed further.
- **Fill at the next open.** Orders are submitted on the current line and fill at the next
  candle's open, matching the harness. One decision per input line, answered before the
  next line is read, so the two graded executions are byte-identical.

## Risk and costs
- Three independent pools with a per-pool stop diversify single-pool blowups while keeping
  upside from any one of them.
- The 12% stop never fires on the smooth dev window (worst drawdown 2.46%), so it costs
  nothing in calm conditions and only acts in a real correction.
- Slippage and fees are modeled by the harness; the bot does not trade more than needed
  (one entry per pool on the way up, one exit per pool on the stop), keeping fees low.
- No clock, environment, randomness or network: the decision is a pure function of the
  candle line, so it is reproducible.

## Parameters
- `SLICE = 33` percent of holdings per pool (three pools, ~99% invested).
- `STOP_BPS = 1200` (12%) trailing stop from the pool's peak close.
- Entry filter: buy only when close > open.

## Honest expectation
On the dev window this scores 1,059,672,580,660 pBTC (about the 87th percentile) with 3
trades and a 2.46% worst drawdown. The trailing stop is insurance for a final window that
could be a correction; it is deliberately not optimized to a particular path.