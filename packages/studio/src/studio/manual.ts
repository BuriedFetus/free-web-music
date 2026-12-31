// The manual (the Library panel): for each instrument a few pages, each with numbered spots on the real
// panel. A spot's `at` finds what it points at inside the instrument:
//   'k:Cutoff'          the first knob / slider named Cutoff ('k:Pitch#2' = the second one)
//   'h:Filter'          the section title that reads Filter
//   any CSS selector    e.g. '.fwm-preset', '[data-id="temp"]'
//   …@x,y               a point inside what was found (0..1 across, 0..1 down), e.g. a place in Geode's room

export interface Spot {
  at: string;
  title: string;
  text: string;
}
export interface Page {
  title: string;
  body: string[];
  spots: Spot[];
}
export interface Chapter {
  device: string;
  pages: Page[];
}

const SOUNDS: Spot = { at: '.fwm-presetbtn', title: 'Sounds', text: 'Click the preset icon, then step through ready-made sounds with ‹ and ›. Change anything you like: your changes are kept in the song, for everyone. "edited" shows when you moved something.' };
const SENDS: Spot = { at: '.fwm-sends', title: 'Send to Reverb and Delay', text: 'How much Reverb and Delay this instrument gets: the song\'s shared ones, or its own when they are in its Effects. The same knobs as in the Mixer, and Mix in Effects: turn one and the others move too.' };
const KEYS: Spot = { at: '.fwm-perf', title: 'Keys', text: 'Click to play, or use your computer keyboard (A S D F … play notes, Z / X change the octave). With a Key set for the song, notes outside it are dimmed and play the nearest right note.' };
const PEOPLE: Spot = { at: '.fwm-who', title: 'Who is here', text: 'Everyone looking at this instrument. When someone turns a knob, you see their colour on it.' };
const MODROW: Spot = { at: '.fwm-opal__mod', title: 'Modulation', text: 'Press Assign, then click any knob: the LFO (or an envelope) now moves that knob by itself. The arc on the knob shows where it is right now. Add as many as you like; × removes one.' };

export const MANUAL: Chapter[] = [
  {
    device: 'basalt',
    pages: [
      {
        title: 'Meet Basalt',
        body: ['Basalt is a bass synth: it plays one note at a time, so bass lines glide and stay tight.', 'Start with a sound you like, play a few notes, then turn one knob at a time and listen.'],
        spots: [SOUNDS, { at: '.fwm-keys', title: 'Keys', text: 'Click or use the computer keyboard. Hold one key and press another: Basalt slides between them (see Glide).' }, PEOPLE],
      },
      {
        title: 'Where the sound comes from',
        body: ['The sound starts at the oscillator (a buzz), then goes through the filter (which makes it darker or brighter), then the amp (which shapes how loud it is over time).'],
        spots: [
          { at: 'k:Shape', title: 'Shape', text: 'Changes the buzz itself: from round to hollow and nasal.' },
          { at: 'k:Sub', title: 'Sub', text: 'Adds a second, lower oscillator one octave down: more weight under the note.' },
          { at: 'k:Cutoff', title: 'Cutoff', text: 'The most important knob. Down = darker and softer, up = brighter.' },
          { at: 'k:Reso', title: 'Reso', text: 'Makes the filter sing at the cutoff: a squelchy, acid sound when it is high.' },
          { at: 'k:Env amt', title: 'Env amt', text: 'How much the filter opens at the start of each note: the "bwow" of a bass.' },
          { at: 'k:Drive', title: 'Drive', text: 'Warm distortion. A little makes the bass stand out on small speakers.' },
        ],
      },
      {
        title: 'Shape over time, and movement',
        body: ['Envelopes say what happens while a note plays: how fast it starts (A), falls (D), where it stays while held (S), and how long it lasts after you let go (R).'],
        spots: [
          { at: '.fwm-env', title: 'Envelope', text: 'A short A and R make a tight, plucky bass; long ones make it swell and fade.' },
          { at: 'k:Glide', title: 'Glide', text: 'How long the pitch takes to slide from one note to the next.' },
          { at: 'k:Rate', title: 'LFO', text: 'A slow movement: Rate is its speed, Amount how far it moves.' },
          { at: '.fwm-btn--assign', title: 'Assign', text: 'Press Assign, then click a knob: the LFO moves it by itself. Try Cutoff for a wobble.' },
        ],
      },
    ],
  },
  {
    device: 'garnet',
    pages: [
      {
        title: 'Meet Garnet',
        body: ['Garnet is a string instrument: pick notes on the neck or strum chords, like a guitar.', 'The neck shows single notes; the chord buttons strum whole chords that fit the song\'s Key.'],
        spots: [
          { at: '[aria-label^="Guitar neck"]', title: 'The neck', text: 'Click a string to pick a note, or drag across the strings to strum. Notes you play light up where they are on the neck.' },
          { at: '[aria-label^="Chords of the key"]', title: 'Chord buttons', text: 'The chords of the song\'s Key: click one to strum it, or press keys 1–7 (with Shift: strum up).' },
          SOUNDS,
        ],
      },
      {
        title: 'Playing',
        body: ['A few things make it feel like a real instrument.'],
        spots: [
          { at: '[aria-label="Only scale notes"]', title: 'Only scale notes', text: 'The neck only offers notes that fit the song\'s Key, so nothing sounds wrong.' },
          { at: '[aria-label="Chord guide"]', title: 'Chord guide', text: 'Shows the chord your note belongs to on the neck: root light blue, 2nd light red, 3rd light green, the next chord in purple, with Roman numerals. A chord button guides like pressing its root.' },
          { at: '[aria-label="Whammy"]', title: 'Whammy ribbon', text: 'Click and drag to bend the pitch, like a whammy bar. Let go and it springs back.' },
          { at: '[aria-label="Palm mute"]', title: 'Palm mute', text: 'Damps the strings: short, chunky notes.' },
        ],
      },
      {
        title: 'Tone',
        body: ['From a clean acoustic to a loud amp.'],
        spots: [
          { at: 'k:Sustain', title: 'Sustain', text: 'How long a string rings. Held notes ring as long as you hold them.' },
          { at: 'k:Body', title: 'Body', text: 'The wooden body around the strings: more = rounder and fuller.' },
          { at: 'k:Distortion', title: 'Distortion', text: 'From warm fuzz to metal.' },
          SENDS,
        ],
      },
    ],
  },
  {
    device: 'quartz',
    pages: [
      {
        title: 'Meet Quartz',
        body: ['Quartz makes keys and bells: electric pianos, glassy bells, organs.', 'It works by letting one wave shake another (FM): small changes make big differences, so turn slowly.'],
        spots: [SOUNDS, KEYS, SENDS],
      },
      {
        title: 'The two rows',
        body: ['Each row is a pair of waves: one you hear, and one that shakes it.'],
        spots: [
          { at: 'h:Operators', title: 'Rows', text: 'Two rows, mixed together: for example a tine on top of a body.' },
          { at: 'k:Harmonics', title: 'Harmonics', text: 'How fast the shaking wave goes compared with the note: whole numbers sound musical, others sound like bells.' },
          { at: 'k:Depth', title: 'Depth', text: 'How hard it shakes: more = brighter and more metallic.' },
          { at: 'k:Env', title: 'Env', text: 'How much brighter the start of each note is: the "tine" of an electric piano.' },
        ],
      },
      {
        title: 'Touch and movement',
        body: ['Make it respond to how you play, and move by itself.'],
        spots: [
          { at: 'k:Touch', title: 'Touch', text: 'Harder playing opens the filter: soft notes are darker.' },
          { at: 'k:Tremolo', title: 'Tremolo', text: 'The volume wobbles, like a classic electric piano. Speed sets how fast.' },
          { at: 'k:Drive', title: 'Drive', text: 'Pushes it into a warm amp.' },
          MODROW,
        ],
      },
    ],
  },
  {
    device: 'opal',
    pages: [
      {
        title: 'Meet Opal',
        body: ['Opal makes pads: soft, wide sounds that hold chords and fill the room. It plays up to eight notes at once.', 'Hold a chord and turn the knobs slowly.'],
        spots: [SOUNDS, KEYS, SENDS],
      },
      {
        title: 'Oscillators',
        body: ['Opal stacks several copies of the same wave, slightly out of tune with each other: that is what makes it wide.'],
        spots: [
          { at: 'h:Oscillators', title: 'Osc 1 and Osc 2', text: 'Osc 1 is the main wave, stacked 1 to 7 times. Osc 2 adds another wave an interval above or below.' },
          { at: 'k:Detune', title: 'Detune', text: 'How far apart the stacked copies are: more = wider and richer.' },
          { at: 'k:Air', title: 'Air', text: 'A little noise, like breath.' },
        ],
      },
      {
        title: 'Filter, amp and motion',
        body: ['Pads come alive when they move slowly.'],
        spots: [
          { at: 'k:Cutoff', title: 'Cutoff', text: 'Darker or brighter.' },
          { at: 'k:Swell', title: 'Swell', text: 'How slowly the filter opens after you press a key: the pad blooms.' },
          { at: 'k:Attack', title: 'Attack and Release', text: 'Long attack = the pad fades in; long release = it lingers after you let go.' },
          { at: 'k:Movement', title: 'Movement', text: 'A slow LFO on the filter and the wave: the pad breathes.' },
          { at: '[aria-label="Chorus"]', title: 'Chorus', text: 'The classic shimmer of old pad synths. I is gentle, II deeper, I+II fast.' },
          MODROW,
        ],
      },
    ],
  },
  {
    device: 'geode',
    pages: [
      {
        title: 'Meet Geode and Mica',
        body: [
          'Geode is a sampler with a little room in it. Mica, the crystal inside, sings whatever you record into her memory.',
          'Everything in the room is a control. You never need a knob: use the big icons at the bottom.',
        ],
        spots: [
          { at: '.fwm-geode__screen@0.5,0.62', title: 'Mica', text: 'She makes the sound. Hold her and she sings; drag her around the room to move the sound left, right, near or far. The computer keyboard and the Piano roll play her too.' },
          { at: '.fwm-geode__dock', title: 'The dock', text: 'Every control is one of these icons. Click one to open it, click again (or press Escape) to close it.' },
          { at: '[data-id="temp"]', title: 'Temperature', text: 'How warm the room is, from freezing to hot: the thermometer shows it. It changes the whole sound.' },
          SOUNDS,
        ],
      },
      {
        title: 'Recording into her memory',
        body: ['Geode starts empty. Record any other instrument in the song (up to 30 s), drop an audio file on the room, or try the demo tape.'],
        spots: [
          { at: '[data-id="mica"]', title: 'Her face', text: 'The first icon opens her memory: REC, TRIM, REMOVE, PLAY, FILE. REC waits for the first sound. While it waits, your keys play the instrument you record, so just play.' },
          { at: '.fwm-geode__screen@0.92,0.35', title: 'The film strip', text: 'The tape hangs on the right wall. Drag along it to play the tape with your hand. Little lights show which part is playing.' },
          { at: '.fwm-geode__screen@0.5,0.45', title: 'Shared, not uploaded', text: 'The tape stays in your browser and goes straight to the people in the session. It is never sent to a server.' },
        ],
      },
      {
        title: 'Temperature and air',
        body: ['The thermometer is the big one: one slider changes many things at once, slowly, like a real room warming up.'],
        spots: [
          { at: '[data-id="temp"]', title: 'Thermometer', text: 'FREEZING: high, glassy, still, wide. HOT: low, heavy, saturated. Mica dresses for it: winter suit, sweater, tank top, sweat.' },
          { at: '[data-id="fan"]', title: 'Air (the window)', text: 'Opens the window: the sound gets brighter, whistles a little, and sways with the blinds.' },
          { at: '.fwm-geode__screen@0.16,0.4', title: 'The window', text: 'Watch the blinds: their sway is what you hear.' },
        ],
      },
      {
        title: 'Room, echo, light',
        body: ['Space around the sound.'],
        spots: [
          { at: '[data-id="room"]', title: 'Room', text: 'Size makes the room longer (and the reverb longer); Wet is how much of it you hear.' },
          { at: '[data-id="echo"]', title: 'Echo', text: 'Mica\'s voice bounces off the back wall, once per echo, in time with the song.' },
          { at: '[data-id="lamp"]', title: 'Light', text: 'Dim the lamp to calm the whole sound down (darker and softer).' },
          { at: '.fwm-geode__screen@0.5,0.25', title: 'The lamp', text: 'It dims with the Light control.' },
        ],
      },
      {
        title: 'Rug, door, mirror',
        body: ['Three things in the room you can grab.'],
        spots: [
          { at: '.fwm-geode__screen@0.6,0.8', title: 'The rug', text: 'Drag its corner across the floor. A bigger rug soaks up the room: the reverb tail gets darker and shorter, the slap-backs softer, and every echo a little duller.' },
          { at: '.fwm-geode__screen@0.57,0.5', title: 'The door', text: 'Pull it left to open it into the room: Geode goes out to the rest of the song (its Reverb and Delay sends, the same as in the Mixer). Push it back to close it.' },
          { at: '.fwm-geode__screen@0.86,0.6', title: 'The mirror', text: 'Drag it right to turn it toward the room: a wider stereo sound; left: narrower. Click it to play the tape backwards: Mica\'s reflection turns her back.' },
        ],
      },
      {
        title: 'Clock and plant',
        body: ['How fast the tape runs, how much it wobbles, and how many grains there are.'],
        spots: [
          { at: '.fwm-geode__screen@0.33,0.38', title: 'The clock', text: 'Turn its long hand to change the tape\'s speed and pitch. One hour is one semitone and a full turn is an octave, so it stays in tune (hold Shift for no steps). Click it for half speed, click again to go back.' },
          { at: '.fwm-geode__screen@0.33,0.6', title: 'The pendulum', text: 'Pull it sideways: the tape wobbles like a worn cassette.' },
          { at: '.fwm-geode__screen@0.21,0.75', title: 'The plant', text: 'Drag up to grow it: more grains every second. Drag sideways and it sprawls: the grains spread wider over the tape and the room.' },
        ],
      },
      {
        title: 'Breath, grains, crunch, motion',
        body: ['How each note is shaped, and what moves by itself.'],
        spots: [
          { at: '[data-id="breath"]', title: 'Breath', text: 'Pluck (short notes) to Swell (slow, long notes). Mica\'s mouth follows it.' },
          { at: '[data-id="grains"]', title: 'Grains', text: 'Plays tiny slices of the tape instead of the tape itself: from plain to a cloud. Click it for the rest: Size, Shimmer (grains an octave up) and Freeze (they stand still and hold the sound).' },
          { at: '[data-id="crunch"]', title: 'Crunch', text: 'Fewer bits, lower rate: a crunchy, toy-like sound.' },
          { at: '[data-id="motion"]', title: 'Motion', text: 'One movement in time with the song on the things you pick (window, pitch, pan…), and Mica can walk around the room. Drag the icon down to 0 and everything stands still, her walk too.' },
        ],
      },
    ],
  },
  {
    device: 'vabeer',
    pages: [
      {
        title: 'Meet the two drinkers',
        body: [
          'VA_BEER is a synth in a bar. The two drinkers are its two sounds: whatever they drink, wear or do changes how it sounds.',
          'Everything in the bar is a control. Hover anything to see what it does, drag it to change it, click it for choices.',
        ],
        spots: [
          { at: '.fwm-vabeer__bar@0.27,0.56', title: 'A drinker', text: 'The left one is one sound, the right one the other. Drag one along the bar to move them apart or together.' },
          { at: '.fwm-vabeer__bar@0.35,0.64', title: 'Their glass', text: 'Click it for another drink (the kind of sound) or another glass (higher or lower). Drag it sideways for more fizz.' },
          { at: '.fwm-vabeer__dock', title: 'The dock', text: 'Sounds (the preset icon), Who drinks (one note or many, or the whole bar on one note) and Slide (how far a note slides to the next).' },
          SOUNDS,
        ],
      },
      {
        title: 'Apart or together',
        body: ['Apart, you hear them side by side: one left, one right. Close together, their two sounds merge into one.'],
        spots: [
          { at: '.fwm-vabeer__bar@0.5,0.81', title: 'How they merge', text: 'Click it to choose: Share (each tastes the other\'s drink), Cheers (clinking: a metal ring), Arm in arm (one leans on the other: bell-like), Same round (the left one starts every round: a sweeping, biting sound).' },
          { at: '.fwm-vabeer__bar@0.46,0.81', title: 'The level meters', text: 'One per drinker. The lights show what each one plays; drag its bar down to turn that drinker down.' },
        ],
      },
      {
        title: 'Drinks, foam and fizz',
        body: ['Seven drinks, from a plain buzzy Lager to a bubbly Seltzer. The foam and the bubbles change each drink in its own way.'],
        spots: [
          { at: '.fwm-vabeer__bar@0.35,0.53', title: 'The foam', text: 'Drag it up or down: more or less of what makes this drink special (its shape, its bite, its bell).' },
          { at: '.fwm-vabeer__bar@0.73,0.64', title: 'The other glass', text: 'Each drinker has their own drink and glass. Give them different ones for a richer sound.' },
        ],
      },
      {
        title: 'Sunglasses and what is inside',
        body: ['You see inside the drinkers. Their sunglasses darken or brighten their sound; their stomach, heart and brain hold three effects, in that order.'],
        spots: [
          { at: '.fwm-vabeer__bar@0.27,0.34', title: 'Sunglasses', text: 'Slide them down over the eyes for more effect, up the forehead for none; sideways for duller or brighter. Click them for other lenses and more glint.' },
          { at: '.fwm-vabeer__bar@0.25,0.5', title: 'The heart', text: 'Each organ holds one effect: click it to choose (Reverb, Delay, Drift, Chorus, Lo-fi, Rowdy), drag it up or down for more or less.' },
        ],
      },
      {
        title: 'The head, the lamp and the board',
        body: ['Things that move by themselves while you play.'],
        spots: [
          { at: '.fwm-vabeer__bar@0.24,0.31', title: 'Their head', text: 'Drag it sideways: how tipsy they are. They sway, and so does their sound. Click it for their habit (sway, nod, tap, hiccups).' },
          { at: '.fwm-vabeer__bar@0.5,0.17', title: 'The lamp', text: 'Push it: how far it swings. It sweeps both drinkers, in time with the song. Click it for how fast.' },
          { at: '.fwm-vabeer__bar@0.14,0.15', title: 'The board', text: 'How each note pours: the beers (each drinker\'s loudness over a note), the foam and the buzz. Drag the dots.' },
        ],
      },
      {
        title: 'The boxes on the counter',
        body: ['Three envelopes on the left, three wobbles (LFOs) on the right. They move other things for you.'],
        spots: [
          { at: '.fwm-vabeer__bar@0.72,0.78', title: 'A box', text: 'Hold it and drop it on anything you drag in the bar: that thing now moves with the box. A small icon in the box\'s colour appears next to it.' },
          { at: '.fwm-vabeer__bar@0.28,0.78', title: 'Its settings', text: 'Click a box: its shape on the board, with Trigger (each note starts it again, or it runs free) and Tempo (its own speed, or Sync with the song).' },
          { at: '.fwm-vabeer__bar@0.17,0.62', title: 'A link\'s icon', text: 'Drag it up or down: how much. Double-click it to remove the link.' },
        ],
      },
    ],
  },
  {
    device: 'snap',
    pages: [
      {
        title: 'Meet the greenhouse',
        body: ['SNAP plays chords, keys and plucks from a greenhouse at midnight. The twelve plants on the shelf are the twelve notes.', 'Everything is a control. Hover anything to see what it does, drag it to change it. If it shows ⋯, click it for more.'],
        spots: [
          { at: '.fwm-snap__scene@0.500,0.578', title: 'The plants', text: 'Hold one to play it: higher up on the plant is a harder snap, Shift is an accent. They snap for every note you hear.' },
          { at: '.fwm-snap__scene@0.694,0.167', title: 'The moon', text: 'The tone: a thin crescent is hollow, a full moon is rich.' },
          { at: '.fwm-snap__scene@0.810,0.656', title: 'What grows here', text: 'Click ⋯: Flytrap (warm and analog) or Pitcher (glassy and digital, with eight waves), and the layers of the sound.' },
          { at: '.fwm-snap__dock', title: 'The dock', text: 'Sounds (the preset icon), which plant grows on the shelf, and Hold for the firefly.' },
          SOUNDS,
        ],
      },
      {
        title: 'Shape each note',
        body: ['Four things decide how a note starts, opens and ends.'],
        spots: [
          { at: '.fwm-snap__scene@0.553,0.444', title: 'The vines', text: 'Drag them: cut back for short plucks, grown for keys, overgrown for pads that swell in.' },
          { at: '.fwm-snap__scene@0.150,0.798', title: 'The mushrooms', text: 'The filter. Drag up for brighter, sideways to make it sing. Click them for the envelope and a slow breath.' },
          { at: '.fwm-snap__scene@0.812,0.367', title: 'The heat lamp', text: 'Drive: the hotter, the warmer and dirtier.' },
          { at: '.fwm-snap__scene@0.500,0.809', title: 'The beer saucer', text: 'Drift: pour more and every note goes a little its own way.' },
        ],
      },
      {
        title: 'Chords and the firefly',
        body: ['One finger can play a whole chord, and the firefly can play a chord for you, one note at a time.'],
        spots: [
          { at: '.fwm-snap__scene@0.166,0.440', title: 'The seed jars', text: 'Click a jar: one key plays that chord. Under them: how far it is spread, and Smooth, which moves to the nearest shape as hands on a keyboard would.' },
          { at: '.fwm-snap__scene@0.375,0.358', title: 'The firefly', text: 'Click its lantern to let it out: it plays the notes you hold one by one, in time. Drag the lantern for faster or slower, click a sign for its path, the dots for octaves.' },
          { at: '.fwm-snap__scene@0.812,0.478', title: 'The moth', text: 'Drag it sideways: the notes of a chord snap one after another, like a strum.' },
        ],
      },
      {
        title: 'The air around it',
        body: ['These work on everything you play.'],
        spots: [
          { at: '.fwm-snap__scene@0.675,0.811', title: 'The puffball', text: 'Chorus: a cloud of spores, lush and moving. Sideways: how wide.' },
          { at: '.fwm-snap__scene@0.325,0.767', title: 'The sundew', text: 'Bloom: hidden strings that ring along after your notes, tuned to your chord.' },
          { at: '.fwm-snap__scene@0.882,0.800', title: 'The bucket', text: 'Echo: the rain drips in time with the song. Up for more echo, sideways for more repeats, click for its time.' },
          { at: '.fwm-snap__scene@0.401,0.794', title: 'The well', text: 'Reverb: your notes fall in and come back. Sideways: how big it is.' },
          { at: '.fwm-snap__scene@0.188,0.939', title: 'The fog', text: 'Tape age: a worn tape that wavers, dulls and crackles under your notes.' },
        ],
      },
      {
        title: 'Snails and crickets',
        body: ['These four make things move by themselves. Pick one up and drop it on anything you can drag.'],
        spots: [
          { at: '.fwm-snap__scene@0.300,0.933', title: 'The snails', text: 'Two envelopes: they push a thing up and let it back along their curve, on each note, or free running, over and over. Click one for its curve, its trigger and its tempo.' },
          { at: '.fwm-snap__scene@0.700,0.933', title: 'The crickets', text: 'Two LFOs: they swing a thing up and down, at their own speed or in time with the song. Click one for its wave and speed.' },
          { at: '.fwm-snap__scene@0.756,0.131', title: 'A link', text: 'A small round mark appears next to what moves. Drag it for how much (below zero turns it around), double-click it to remove it.' },
        ],
      },
    ],
  },
  {
    device: 'vitriol',
    pages: [
      {
        title: 'Meet the laboratory',
        body: ['Vitriol plays acid lines: one voice, a filter that squeals, and a toad that sings it.', 'The sixteen test tubes are the notes of the open pattern, the same ones the Piano roll shows. Press Play and write in them.'],
        spots: [
          { at: '.fwm-vitriol__scene@0.338,0.211', title: 'The tubes', text: 'Click an empty tube to pour a note in, drag it up or down to change the note, click it again to empty it.' },
          { at: '.fwm-vitriol__scene@0.427,0.368', title: 'The flames', text: 'Accents: a note that bites. A few in a row climb higher and higher.' },
          { at: '.fwm-vitriol__scene@0.630,0.418', title: 'The pipes', text: 'Slides: the note glides into the next tube. Into an empty tube, it is held.' },
          { at: '.fwm-vitriol__scene@0.133,0.778', title: 'The flask', text: 'Shake it: a new line in the song’s key. Undo brings the old one back.' },
        ],
      },
      {
        title: 'The toad and its voice',
        body: ['Drag things to change the sound. If something shows ⋯, click it for more.'],
        spots: [
          { at: '.fwm-vitriol__scene@0.500,0.622', title: 'The toad', text: 'The filter. Up opens its mouth, sideways makes it squeal.' },
          { at: '.fwm-vitriol__scene@0.500,0.803', title: 'Its throat', text: 'How far each note pushes the filter open, and sideways, for how long.' },
          { at: '.fwm-vitriol__scene@0.706,0.711', title: 'The spark coil', text: 'How hard the accents bite.' },
          { at: '.fwm-vitriol__scene@0.121,0.562', title: 'The scope', text: 'Sideways: from a buzzing saw to a hollow square.' },
          { at: '.fwm-vitriol__scene@0.263,0.711', title: 'The burner', text: 'Dirt: from clean to on fire. Click it for three kinds, and the level.' },
        ],
      },
      {
        title: 'Slides, echo and flies',
        body: ['Two flies move things by themselves: pick one up and drop it on anything you can drag.'],
        spots: [
          { at: '.fwm-vitriol__scene@0.794,0.742', title: 'The glass coil', text: 'How long a slide takes.' },
          { at: '.fwm-vitriol__scene@0.125,0.322', title: 'The pendulum', text: 'Echo, in time with the song. Sideways: more repeats.' },
          { at: '.fwm-vitriol__scene@0.906,0.711', title: 'The drain', text: 'Reverb. Sideways: how big it is down there.' },
          { at: '.fwm-vitriol__scene@0.738,0.929', title: 'The flies', text: 'Two LFOs. Click one for its shape and speed. A small round mark shows what it moves: drag it for how much, double-click to remove it.' },
          { at: '.fwm-vitriol__dock', title: 'The dock', text: 'The sounds.' },
        ],
      },
    ],
  },
  {
    device: 'agate',
    pages: [
      {
        title: 'Two wavetables',
        body: ['Agate plays waves you draw. A is the green side, B the orange one, and each has up to eight layers: the sound glides from one to the next.'],
        spots: [
          { at: '.fwm-agate__scene@0.242,0.185', title: 'The landscape', text: 'All the layers, far to near. Drag up or down to travel through them: the white line is what you hear.' },
          { at: '.fwm-agate__scene@0.033,0.185', title: 'The layers', text: 'Click one to draw on it, drag it to another place, + for one more.' },
          { at: '.fwm-agate__scene@0.250,0.393', title: 'Your wave', text: 'Draw it. Play a note at the same time and hear it change.' },
          { at: '.fwm-agate__scene@0.038,0.393', title: 'The tools', text: 'Pen, straight line, harmonics as bars, ready shapes, smooth, duplicate, remove.' },
        ],
      },
      {
        title: 'Shape it, mix it',
        body: ['Every picture is a control: drag it. If it shows ⋯, click it for other kinds.'],
        spots: [
          { at: '.fwm-agate__scene@0.218,0.533', title: 'Five pictures', text: 'Pitch, Warp (bends, folds, syncs or crushes the wave), Voices, Detune, and Drift: slow wandering, like old tape.' },
          { at: '.fwm-agate__scene@0.077,0.674', title: 'The filter', text: 'Sideways for the cutoff, up for resonance. The small icon changes its kind.' },
          { at: '.fwm-agate__scene@0.231,0.674', title: 'The ADSR', text: 'Drag the points: from a click to two minutes.' },
          { at: '.fwm-agate__scene@0.500,0.296', title: 'The mixer', text: 'A fader and a pan for each side. A and B above it switch them on and off.' },
          { at: '.fwm-agate__scene@0.500,0.674', title: 'C', text: 'A and B together: the wave you hear.' },
        ],
      },
      {
        title: 'Make it move',
        body: ['Three LFOs and a MOD ENV. Drag a coloured name onto anything: the landscape, a picture, a filter, the mixer. The names ADSR A and ADSR B can be dragged too.'],
        spots: [
          { at: '.fwm-agate__scene@0.036,0.794', title: 'A name to drag', text: 'Drop it on a thing and that thing moves. A small coloured bar shows how far: drag the bar, double-click it to remove it.' },
          { at: '.fwm-agate__scene@0.129,0.881', title: 'The LFO', text: 'Sideways: from one wave in three minutes to twenty a second. Under it: with each note or on its own, in Hz or in time with the song.' },
          { at: '.fwm-agate__scene@0.871,0.881', title: 'The MOD ENV', text: 'One long movement: drag its points.' },
          { at: '.fwm-agate__dock', title: 'Sounds and keys', text: 'The sounds, and keys to play when you want them.' },
        ],
      },
    ],
  },
  {
    device: 'flint',
    pages: [
      {
        title: 'Meet Flint',
        body: ['Flint is a drum machine with eight pads. Each pad is its own drum.', 'Pick a kit, then make each drum yours.'],
        spots: [
          { at: '[aria-label^="Pads"]', title: 'Pads', text: 'Click a pad (or keys A S D F G H J K) to hear it and to pick it for editing.' },
          { at: '.fwm-presetbtn', title: 'Kits', text: 'Ready-made sets of eight drums: click the preset icon, then ‹ and ›.' },
          PEOPLE,
        ],
      },
      {
        title: 'Shape a drum',
        body: ['These knobs change the pad you picked.'],
        spots: [
          { at: '[aria-label$="character"]', title: 'Character', text: 'Which flavour of this drum: from vintage machine to modern.' },
          { at: 'k:Tune', title: 'Tune', text: 'Higher or lower.' },
          { at: 'k:Decay', title: 'Decay', text: 'Short and tight, or long and ringing.' },
          { at: 'k:Tone', title: 'Tone', text: 'Darker or brighter.' },
        ],
      },
    ],
  },
];

/** Find what a spot points at inside `root`; returns its centre (or the given point) relative to `origin`. */
export function locate(root: HTMLElement, origin: HTMLElement, at: string): { x: number; y: number } | null {
  const [sel, pt] = at.split('@');
  let el: Element | null | undefined = null;
  if (sel.startsWith('k:')) {
    const [name, nth] = sel.slice(2).split('#');
    el = [...root.querySelectorAll('[role="slider"]')].filter((e) => e.getAttribute('aria-label') === name)[(Number(nth) || 1) - 1];
  } else if (sel.startsWith('h:')) {
    el = [...root.querySelectorAll('.fwm-brk')].find((e) => e.textContent?.trim() === sel.slice(2));
  } else {
    try {
      el = root.querySelector(sel);
    } catch {
      el = null;
    }
  }
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (!r.width && !r.height) return null;
  const o = origin.getBoundingClientRect();
  const [fx, fy] = pt ? pt.split(',').map(Number) : [0.5, 0.5];
  return { x: r.left - o.left + r.width * fx, y: r.top - o.top + r.height * fy };
}
