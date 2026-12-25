// The announcer's lines, and the tally behind the end-of-match award.
import { TEAMS, teamOf } from '../config.js';

const LINES = {
  clothesline: ['Clotheslined!', 'Hung out to dry!', 'Mind the line!', 'Pegged!'],
  slam: ['Sock it to them!', 'Special delivery!', 'Slingshot!', 'Direct hit!'],
  bonk: ['Own sock!', 'Wrong one!', 'That was your partner!'],
  dangle: ['Hanging by a thread!', 'Over the side!', 'Hold on!'],
  rescue: ['Saved!', 'Back from the brink!', 'Hauled in!'],
  shrink: ['There goes the edge!', 'Smaller load!'],
};
const JOKES = {
  clothesline: ['Exactly what a washing line is for.', 'They never saw it coming. It was a rope.', 'Now they are hung out to dry.', 'Legs: optional.'],
  slam: ['Delivered at the speed of laundry.', 'A sock to the jaw, in the literal sense.', 'That one left a lint mark.', 'Physics would like a word.'],
  friendly: ['With partners like that, who needs enemies?', 'They will not be folded together again.', 'An awkward ride home in the basket.'],
  dragged: ['Together through thick and thin, and off the edge.', 'The line held. The feet did not.', 'Letting go was never an option.'],
  floor: ['The machine shook them off.', 'They ran out of floor.', 'Mind the gap. It was all gap.'],
  self: ['Nobody touched them. We checked.', 'A bold direction to run in.', 'They just wanted a paddle.', 'Lost in the wash, as is tradition.'],
  draw: ['Four socks in, no socks out.', 'The washing machine wins this one.'],
};

export function createBanter() {
  let last = {};
  const pick = (list, key) => {
    let i = Math.floor(Math.random() * list.length);
    if (i === last[key]) i = (i + 1) % list.length;
    last[key] = i;
    return list[i];
  };

  let quietUntil = 0;
  let floorFell = -9; // when the edge last dropped
  let ownHit = [-9, -9]; // when each pair last floored one of its own
  let how = null;
  let stats;
  const resetMatch = () => {
    stats = [0, 1, 2, 3].map(() => ({ clotheslines: 0, slams: 0, bonks: 0, dangles: 0, rescues: 0, floored: 0 }));
  };
  resetMatch();

  return {
    resetMatch,
    resetRound() {
      quietUntil = 0;
      floorFell = -9;
      ownHit = [-9, -9];
      how = null;
    },
    /** Returns a caption for the biggest thing that just happened, or null. */
    hear(events) {
      let best = null;
      const offer = (rank, text, tone, big = false) => {
        if (!best || rank > best.rank) best = { rank, text, tone, big };
      };
      for (const e of events) {
        if (e.type === 'shrink') floorFell = e.time;
        if (e.type === 'out' && !how) {
          how = e.how;
          // The sim only blames the other pair, so look for a kinder reason than carelessness.
          if (how === 'self' && e.time - ownHit[e.team] < 3) how = 'friendly';
          else if (how === 'self' && e.time - floorFell < 1.1) how = 'floor'; // the last tile takes a second to go
        }
        const by = e.by != null ? stats[e.by] : null;
        if (e.type === 'clothesline') {
          by.clotheslines++;
          stats[e.seat].floored++;
          if (e.power > 8) offer(2, 'clothesline', teamOf(e.by));
        } else if (e.type === 'slam') {
          by.slams++;
          stats[e.seat].floored++;
          if (e.power > 8.5) offer(3, 'slam', teamOf(e.by));
        } else if (e.type === 'bonk') {
          by.bonks++;
          ownHit[teamOf(e.seat)] = e.time;
          offer(4, 'bonk', 'info');
        } else if (e.type === 'dangle') {
          stats[e.seat].dangles++;
          offer(3, 'dangle', teamOf(e.seat));
        } else if (e.type === 'rescue') {
          if (by) by.rescues++; // nobody to thank if it climbed back alone
          offer(4, 'rescue', teamOf(e.seat));
        } else if (e.type === 'shrinkWarn' && e.time < 31) offer(6, 'spin', 'warn', true);
        else if (e.type === 'shrink' && e.time < 61) offer(1, 'shrink', 'warn');
      }
      if (!best) return null;
      const now = events[0].time;
      // Leave gaps, or a busy round is just text.
      if (now < quietUntil && best.rank < 6) return null;
      quietUntil = now + 2.6;
      return { text: best.text === 'spin' ? 'Spin cycle!' : pick(LINES[best.text], best.text), tone: best.tone, big: best.big };
    },
    /** How the round was lost: `how` from the sim's `out` event, or 'floor' if the edge fell away underneath. */
    how: () => how ?? 'self',
    joke: (kind) => pick(JOKES[kind] || JOKES.self, `joke-${kind}`),
    /** One line about the most remarkable sock of the match. `you` is the seat of a lone player, whose tag never shows a name. */
    award(you = null) {
      const name = (seat) => TEAMS[teamOf(seat)].socks[seat % 2] + (seat === you ? ' (you)' : '');
      const top = (key) => {
        const n = Math.max(...stats.map((s) => s[key]));
        return { n, who: name(stats.findIndex((s) => s[key] === n)) };
      };
      const times = (n) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
      const options = [];
      const add = (key, min, line) => {
        const { n, who } = top(key);
        if (n >= min) options.push(line(who, n));
      };
      add('bonks', 2, (w, n) => `${w} flattened their own partner ${times(n)}.`);
      add('dangles', 4, (w, n) => `${w} dangled off the edge ${times(n)}, and calls it a hobby.`);
      add('slams', 4, (w, n) => `${w} landed ${n} flying hits.`);
      add('clotheslines', 8, (w, n) => `${w} took somebody’s legs away ${times(n)}.`);
      add('rescues', 4, (w, n) => `${w} hauled their partner back ${times(n)}. Buy them a drink.`);
      add('floored', 8, (w, n) => `${w} was knocked flat ${times(n)}, and calls it resting.`);
      return options.length ? options[Math.floor(Math.random() * options.length)] : 'A clean fight, apart from the socks.';
    },
  };
}
