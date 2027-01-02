// Cat reactions: the players' cats respond to what happens at the table.
// The artwork is never redrawn; a reaction is a short movement of the face
// (see the .react-* rules in shell.css), and reduced motion turns them off.
//
//   delighted     won something
//   disappointed  had to pick up, got caught, lost
//   curious       made an ordinary move
//   shocked       someone else just made a big play
//   side-eye      a pass, or someone down to their last card
//   smug          a big play of your own
//   sleepy        it's been your turn for a long time

export const MOODS = ['delighted', 'disappointed', 'curious', 'shocked', 'side-eye', 'smug', 'sleepy'];

const BIG_KINDS = new Set(['quads', 'straightflush']);
const QUIET = new Set(['lobby', 'start', 'deal', 'roundStart', 'roundOver', 'timerChange', 'turn', 'invalid', 'drawn']);
const SLEEPY_AFTER = 30_000;

const eventKey = (e) => (e ? JSON.stringify(e) : '');
const playersOf = (v) => (v?.players?.map((p) => p.id) || v?.order || []);

/** Whose move the table is waiting for, across the games' different shapes. */
export function waitingOn(v) {
  if (!v || (v.phase && v.phase !== 'playing')) return null;
  if (typeof v.turn === 'string') return v.turn;
  if (v.turn?.pid) return v.turn.pid;
  return v.currentPlayerId || null;
}

/** Pure: the reactions for the change from `prev` to `next` (public views). */
export function reactionsFor(prev, next) {
  const e = next?.lastEvent;
  if (!prev || !e || !e.pid || eventKey(e) === eventKey(prev.lastEvent)) return [];
  if (QUIET.has(e.type)) return [];
  const pid = e.pid;
  const others = (mood) => playersOf(next).filter((x) => x !== pid).map((x) => ({ pid: x, mood }));
  switch (e.type) {
    case 'win':
      return [{ pid, mood: 'delighted' }, ...others('shocked')];
    case 'take':
    case 'putBack':
      return [{ pid, mood: 'disappointed' }];
    case 'caught':
      return [{ pid, mood: 'disappointed' }, ...(e.by ? [{ pid: e.by, mood: 'smug' }] : [])];
    case 'transfer':
      return [{ pid, mood: 'smug' }, ...(e.to ? [{ pid: e.to, mood: 'shocked' }] : [])];
    case 'kong':
    case 'claim':
      return [{ pid, mood: 'smug' }, ...others('side-eye')];
    case 'gaveUp':
      return [{ pid, mood: 'disappointed' }];
    case 'pass':
      return [{ pid, mood: 'side-eye' }];
    case 'timeout':
      return [{ pid, mood: 'sleepy' }];
    case 'draw':
      return [{ pid, mood: (e.count || e.n || 1) > 2 ? 'disappointed' : 'curious' }];
    default: {
      const big = e.scopa || e.big || BIG_KINDS.has(e.kind) || e.type === 'meow';
      if (big) return [{ pid, mood: 'smug' }, ...others('shocked')];
      if (e.left === 1) return [{ pid, mood: 'smug' }, ...others('side-eye')];
      return [{ pid, mood: 'curious' }];
    }
  }
}

/** Plays reactions on the cats inside `root`. `catOf(pid)` gives a seat's cat
 *  number; cats are unique in a room, so the number finds every picture of
 *  that player (chip, seat, matchup). Results-screen cats keep their own mood. */
export function createReactor(root, catOf) {
  let sleepyPid = null;
  let since = Date.now();
  let lastKey = '';
  let lastWaiting = null;

  const faces = (pid) => {
    const c = catOf(pid);
    return c ? root.querySelectorAll(`.cat-stack[data-face="${c}"]:not(.mood-cat)`) : [];
  };
  const play = (pid, mood) => {
    for (const el of faces(pid)) {
      for (const m of MOODS) el.classList.remove(`react-${m}`);
      void el.offsetWidth; // restart the animation
      el.classList.add(`react-${mood}`);
      if (mood !== 'sleepy') el.addEventListener('animationend', () => el.classList.remove(`react-${mood}`), { once: true });
    }
  };
  const wake = () => {
    if (!sleepyPid) return;
    for (const el of faces(sleepyPid)) el.classList.remove('react-sleepy');
    sleepyPid = null;
  };

  const tick = setInterval(() => {
    if (lastWaiting && !sleepyPid && Date.now() - since > SLEEPY_AFTER) {
      sleepyPid = lastWaiting;
      play(sleepyPid, 'sleepy');
    }
  }, 2000);

  return {
    update(prev, next) {
      const key = eventKey(next?.lastEvent);
      const waiting = waitingOn(next);
      if (key !== lastKey || waiting !== lastWaiting) {
        wake();
        since = Date.now();
        lastKey = key;
        lastWaiting = waiting;
      } else if (sleepyPid) {
        // the view re-rendered: keep the sleepy cat sleepy
        for (const el of faces(sleepyPid)) el.classList.add('react-sleepy');
      }
      for (const r of reactionsFor(prev, next)) play(r.pid, r.mood);
    },
    destroy() { clearInterval(tick); },
  };
}
