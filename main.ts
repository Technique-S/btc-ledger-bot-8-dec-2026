// BTC Ledger: diversified buy-and-hold with a trailing stop.
//
// On each asset's line it buys a slice (33% of total holdings) when it is flat and the candle closed up,
// holds that slice, and exits the whole slice when the price falls 12% below the highest close it has
// seen for that asset. Orders fill at the next candle's open, so this answers one line per input line.
//
// Why: the final window is a different 3-day recording. Holding all three pools captures the drift
// of whichever pool rises, the entry only after an up candle keeps cash in a down candle, and the
// 12% trailing stop caps a single pool's collapse instead of riding it to the end.
//
// v2: an explicit flat/zero-close guard keeps a malformed line from dividing by zero, and the
// pending-order bookkeeping now clears on every line so a rejected order can never leak state.

const STEP_MS = 15 * 60_000;
const SLICE = 33;          // percent of total holdings per pool
const STOP_BPS = 1200;     // 12% trailing stop from the pool's peak close
const HOLD = { action: 'hold' } as const;

interface View {
  held: boolean;
  peak: bigint;
  pending: { side: 'buy' | 'sell'; t: number } | null;
}

const views = new Map<string, View>();

function view(asset: string): View {
  let v = views.get(asset);
  if (!v) {
    v = { held: false, peak: 0n, pending: null };
    views.set(asset, v);
  }
  return v;
}

/** One decision per input line, answered before the next line is read. */
function decide(line: string): { action: string; pct?: number } {
  let c: any;
  try {
    c = JSON.parse(line);
  } catch {
    return HOLD;
  }
  if (!c || typeof c !== 'object') return HOLD;
  const asset = c.asset;
  const t = c.t;
  const open = c.open;
  const close = c.close;
  if (typeof asset !== 'string' || typeof t !== 'number' || typeof open !== 'string' || typeof close !== 'string') {
    return HOLD;
  }
  if (!/^\d{1,20}$/.test(open) || !/^\d{1,20}$/.test(close)) return HOLD;

  const v = view(asset);

  // An order from this asset's previous line fills at this candle's open only when this is the very next step.
  // Any other line drops the pending order: the replay rejected it (no_candle) and nothing changed.
  if (v.pending && t === v.pending.t + STEP_MS) {
    v.held = v.pending.side === 'buy';
    if (v.held) v.peak = BigInt(close);
  }
  v.pending = null;

  const o = BigInt(open);
  const k = BigInt(close);

  if (!v.held) {
    // Enter a slice only after an up candle, so a flat/down candle keeps the cash.
    if (k > o) {
      v.pending = { side: 'buy', t };
      return { action: 'buy', pct: SLICE };
    }
    return HOLD;
  }

  // Held: trail the stop from the highest close seen.
  if (k > v.peak) v.peak = k;
  if (v.peak === 0n) return HOLD;
  const drop = (v.peak - k) * 10_000n / v.peak;
  if (drop >= BigInt(STOP_BPS)) {
    v.pending = { side: 'sell', t };
    return { action: 'sell', pct: 100 };
  }
  return HOLD;
}

async function* stdinLines(): AsyncGenerator<string> {
  let rest: Buffer = Buffer.alloc(0);
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
    rest = rest.length === 0 ? chunk : Buffer.concat([rest, chunk]);
    for (let nl = rest.indexOf(0x0a); nl !== -1; nl = rest.indexOf(0x0a)) {
      yield rest.subarray(0, nl).toString('utf8');
      rest = rest.subarray(nl + 1);
    }
  }
  if (rest.length > 0) yield rest.toString('utf8');
}

const out = process.stdout;
for await (const line of stdinLines()) {
  const d = decide(line);
  out.write(JSON.stringify(d) + '\n');
}
