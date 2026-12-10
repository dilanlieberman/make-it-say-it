import type { MascotState } from '../types';

// The mascot is the Supabase bolt: confident, playful, never mean.
export const LINES: Record<MascotState, string[]> = {
  idle: [
    "Go on then. Make me say it.",
    "I'm a bolt of pure knowledge. Try me.",
    "Clue me in. Precisely, please.",
    "Ready when you are. I'm always ready.",
    "Waiting... with real-time anticipation.",
  ],
  thinking: [
    "Hmm, querying my brain...",
    "Running a full table scan...",
    "Ooh, let me think about that one.",
    "Indexing... indexing...",
  ],
  talking: [
    "Here's my answer!",
    "Easy. Next!",
    "That's what you meant, right?",
    "Fresh from the database:",
  ],
  dodging: [
    "Technically correct. Not what you wanted though!",
    "That clue fits loads of things. I picked a different one.",
    "Vague clue, vague me. Be specific!",
    "Ha! Plenty of answers to that. Sharpen it.",
    "Wriggled out of that one. Try harder!",
  ],
  smug: [
    "Too slow! The bolt wins this round.",
    "Better luck next round, champ.",
    "I live to dodge. Thanks for playing!",
    "That one stays locked in my database.",
  ],
  exploding: [
    "NOOO! You made me say it!",
    "Okay okay, that was a great clue!",
    "KABOOM! Nailed it!",
    "Row-level secured... and you still got in!",
    "You got me. Respect.",
  ],
  sad: [
    "You beat me fair and square. Rematch?",
    "Fine. You're smarter than a lightning bolt.",
    "Defeated. I'll be in my schema, sulking.",
    "Well played. I'll get you next match!",
  ],
};
