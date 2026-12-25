// The announcer's lines, and the tally behind the end-of-match award.
import { TEAMS, teamOf } from '../config.js';

const LINES = {
  clothesline: ['Clotheslined!', 'Hung out to dry!', 'Mind the line!', 'Pegged!'],
  slam: ['Sock it to them!', 'Special delivery!', 'Slingshot!', 'Direct hit!'],
  bonk: ['Own sock!', 'Wrong one!', 'That was your partner!'],
  dangle: ['Hanging by a thread!', 'Pull them up!', 'Hold on!'],
  rescue: ['Saved!', 'Back from the brink!', 'Hauled in!'],
  shrink: ['There goes the edge!', 'Smaller load!'],
};
const JOKES = {
  clothesline: ['Exactly what a washing line is for.', 'They never saw it coming. It was a rope.', 'Now they are hung out to dry.', 'Legs: optional.'],
  slam: ['Delivered at the speed of laundry.', 'A sock to the jaw, in the literal sense.', 'That one left a lint mark.', 'Physics would like a word.'],
  friendly: ['With partners like that, who needs enemies?', 'They will not be folded together again.', 'An awkward ride home in the basket.'],
  dragged: ['Together through thick and thin, and off the edge.', 'The line held. The feet did not.', 'Letting go was never an option.'],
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
  let stats;
  const resetMatch = () => {
    stats = [0, 1, 2, 3].map(() => ({ clotheslines: 0, slams: 0, bonks: 0, dangles: 0, rescues: 0, floored: 0 }));
  };
  resetMatch();

  return {
    resetMatch,
    resetRound() {
      quietUntil = 0;
    },
    /** Returns a caption for the biggest thing that just happened, or null. */
    hear(events) {
      let best = null;
      const offer = (rank, text, tone, big = false) => {
        if (!best || rank > best.rank) best = { rank, text, tone, big };
      };
      for (const e of events) {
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
          offer(4, 'bonk', 'info');
        } else if (e.type === 'dangle') {
          stats[e.seat].dangles++;
          offer(3, 'dangle', teamOf(e.seat));
        } else if (e.type === 'rescue') {
          by.rescues++;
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
    joke: (how) => pick(JOKES[how] || JOKES.self, `joke-${how}`),
    /** One line about the most remarkable sock of the match. */
    award() {
      const name = (seat) => TEAMS[teamOf(seat)].socks[seat % 2];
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
      add('clotheslines', 8, (w, n) => `${w} took the legs out from under ${n} socks.`);
      add('rescues', 4, (w, n) => `${w} hauled their partner back ${times(n)}. Buy them a drink.`);
      add('floored', 8, (w, n) => `${w} was knocked flat ${times(n)}, and got up every time but the last.`);
      return options.length ? options[Math.floor(Math.random() * options.length)] : 'A clean fight, apart from the socks.';
    },
  };
}
