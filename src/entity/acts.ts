/**
 * Everything people can be seen doing besides walking, talking, sitting and sleeping. The server only says which of these it is; what it looks and
 * sounds like is up to whoever draws them, see bodies/clips. What travels is the place in this list.
 */
export const ACTS = [
  'none',
  // wood, and whatever grows around the village
  'chop', // swings an axe at a tree
  'split', // splits a log on a block
  'saw', // saws one on a trestle
  'tote', // walks with a log on the shoulder
  'stoop', // bends down to pick something up or to put it down, once
  'stack', // puts one log after the other on a pile
  'forage', // crouches and picks berries, herbs or mushrooms into a basket
  'pick', // reaches up for something that hangs there
  'basket', // walks with a basket on the arm
  'smell', // bends over a flower
  // water
  'cast', // throws the line out, once
  'fish', // waits for a bite
  'reel', // there is one
  'boast', // holds up what was on the hook
  'mend', // mends a net
  'draw', // draws water from a well
  'pail', // walks with a full pail
  'yoke', // walks with two of them on a yoke
  'pour', // waters something
  'rinse', // washes something at the edge of the water
  'skim', // lets a flat stone skip over the water
  // fields and animals
  'hoe',
  'sow', // scatters seeds
  'weed', // on the knees between the rows
  'dig', // turns the soil over with a spade
  'reap', // cuts wheat with a sickle
  'mow', // tall grass with a scythe
  'haul', // walks with a sack or a sheaf over the shoulder
  'barrow', // pushes a wheelbarrow
  'feed', // throws grain to the hens, or hay to whoever likes that
  'pet', // crouches down to an animal and strokes it
  'groom', // brushes one that is as tall as they are
  'milk', // on a low stool
  'shoo', // drives somebody out of the crops, with both arms
  // what they do for a living under a roof
  'forge', // hammer in one hand, glowing iron in the other
  'grind', // holds a blade to the wheel
  'stoke', // pokes the fire
  'carve', // hammer and chisel
  'lay', // spreads mortar with a trowel
  'weave',
  'spin', // with a spindle that turns in the air
  'write',
  'read',
  'stir', // in a pot
  'pound', // with a pestle
  'swirl', // holds a flask against the light
  'cleave', // cuts meat on a block
  'knead', // dough
  'whittle', // a stick or an arrow
  'aim', // draws a bow without letting anything go
  // around the house, and when there is nothing to do
  'sweep',
  'nail', // mends a fence or a wall with a hammer
  'hang', // hangs up what was washed
  'paint', // a picture, on an easel
  'game', // two of them sit at a table with a board between them
  'warm', // the hands over a fire
  'eat',
  'drink',
  'wave',
  'clap',
  'dance',
  'lute',
  'flute',
  'drum',
  'juggle',
  'hawk', // holds up what there is to buy and calls out to whoever comes by
  'stretch', // and yawns
  'think',
  'point',
  'laugh',
  'listen', // to whoever talks
  'bow',
  'pray',
  'light', // reaches up to a lamp
  'crate', // carries something heavy in both arms
  'lounge', // leans back on both hands, legs stretched out
  'doze', // nods off in the sun
  'knit',
  'shelter', // a hand over the head in the rain
  'peer', // into the distance, with a hand above the eyes
  // children
  'throw',
  'catch',
  'hop', // from square to square, on one leg and on two
  'skip', // with a rope
  'cheer',
  'count', // with the face in both hands, while the others hide
  'whirl', // round and round with the arms out
  'dibble', // pokes about in the earth with a stick
  'hoop', // runs beside a hoop
  'spar', // with wooden swords
  'kite',
  // has had enough for now and lies low
  'swoon',
] as const;
export type Act = (typeof ACTS)[number];
const NUMBER = new Map<string, number>(ACTS.map((a, i) => [a, i]));
export const actNo = (a: Act): number => NUMBER.get(a) ?? 0;
export const actOf = (n: number): Act => ACTS[n] ?? 'none';

/**
 * How high above their feet somebody sits, in metres; they travel as hundredths. 0 is on the ground. The two largest stand for something else: on an
 * edge with nothing underneath the feet, and on the back of an animal.
 */
export const EDGE = 2.54, ASTRIDE = 2.55;
/** As many metres as something can be away that belongs to what somebody does, like the float on the water. It travels as a share of that, in `swell`. */
export const FAR = 8;
/** A seat under a roof or in the open, rather than the floor, an edge or a back. */
export const chair = (seat: number | undefined): seat is number => seat !== undefined && seat > 0 && seat < EDGE;
