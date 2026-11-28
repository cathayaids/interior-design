// "Feel first": what the opening heard in the user's own words, and how picture votes add up to a look.
// Pure functions, so the pages only show the result.

const WORDS = /安靜|暖白|米白|白色|橡木|木頭|木質|紅色?的?單?椅子?|自然光|收納|窗邊|靠窗|簡約|霧灰|墨綠/g;
const REJECTS = /不要|不想|不喜歡|不用|避免/;
const short = text => text.length > 12 ? text.slice(0, 12) + '…' : text;
const word = match => /^紅.*椅/.test(match) ? '紅色單椅' : match;

/**
 * The tags under 「我聽到的」. Room names come first, then the words each sentence used, in the order they were said.
 * A sentence that adds nothing new (or asks to leave something out) is kept in its own words, so every sentence the
 * user says shows up as at least one tag.
 * @param {string} text everything said so far; sentences end with 。！？ or a new line
 * @param {string[]} rooms the spaces this project names
 * @returns {string[]}
 */
export function heardTags(text, rooms = []) {
  const tags = [];
  const add = tag => tag && !tags.includes(tag) && tags.push(tag);
  for (const sentence of text.split(/[。！？!?\n]+/).map(part => part.trim()).filter(Boolean)) {
    const before = tags.length;
    rooms.filter(room => sentence.includes(room)).forEach(add);
    for (const clause of sentence.split(/[，,；;、]+/).map(part => part.trim()).filter(Boolean)) {
      if (REJECTS.test(clause)) add(short(clause));
      else for (const [match] of clause.matchAll(WORDS)) add(word(match));
    }
    if (tags.length === before) add(short(sentence));
  }
  const unsaid = rooms.filter(room => room && !tags.includes(room));
  return [...unsaid, ...tags];
}

/**
 * Shares of the looks, in whole percent that add up to 100. A look with no net liking gets 0.
 * @param {number[]} scores one score per look; negative means disliked
 * @returns {number[] | null} null while nothing is liked yet
 */
export function lookShares(scores) {
  const weights = scores.map(score => Math.max(0, score));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  if (!total) return null;
  const exact = weights.map(weight => weight / total * 100);
  const shares = exact.map(Math.floor);
  const byRemainder = exact.map((value, index) => [value - shares[index], index]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let left = 100 - shares.reduce((sum, share) => sum + share, 0), at = 0; left > 0; left--, at++) shares[byRemainder[at][1]]++;
  return shares;
}

/**
 * How sure the guess for one look is: liked only, disliked only, or both.
 * @returns {'✓' | '?' | '✕' | null} null when no picture of this look was rated
 */
export function guessMark(liked, disliked) {
  if (liked && disliked) return '?';
  return liked ? '✓' : disliked ? '✕' : null;
}

/** The look in the middle of the grey-to-warm choice is the one first drawn; grey is always the fog look. */
export const GREY_LOOK = 1;

/**
 * The answers to 「更像哪一個？」 for a first picture drawn in look `base`.
 * 'grey' switches to the fog look, 'warm' keeps the look and turns the warm lights on.
 * A picture that is already the fog look has no greyer one to offer.
 * @returns {{feel:'this'|'grey'|'warm', label:string, look:number, warm:boolean}[]}
 */
export function feelChoices(base) {
  return [
    {feel:'this', label:'這個', look:base, warm:false},
    ...(base === GREY_LOOK ? [] : [{feel:'grey', label:'灰一點', look:GREY_LOOK, warm:false}]),
    {feel:'warm', label:'暖一點', look:base, warm:true},
  ];
}
