// Reads a review file that came back from the owner: typed on a phone, pasted, or saved from Word. An answer that may get lost is an error.
import { answerKey, type Answers, type Conversion } from './convert';

/** The chapter with the questions, and the one after it. */
export const QUESTIONS = 'Questions for you';
export const NEXT_CHAPTER = 'What changes per day';

export const codeIn = (markdown: string): string | null => markdown.match(/check\s+code\W+([0-9a-f]{4}-[0-9a-f]{4})\b/i)?.[1].toLowerCase() ?? null;

/** How files start that hold more than text: Word (new, old and RTF), PDF, a web page. */
const NOT_TEXT = /^(?:PK\x03\x04|\{\\rtf|\xd0\xcf\x11\xe0|%PDF|\s*<(?:!doctype|html))/i;

/** The text of a review file that came back, in whichever encoding it was saved. */
export function textOf(file: Buffer): string {
  if (NOT_TEXT.test(file.subarray(0, 100).toString('latin1'))) {
    throw new Error("This file isn't plain text: it looks like a Word file, a PDF or a web page. In Word, choose File, Save As, “Plain Text (.txt)”, or copy all of its text into the review file. Then run this again.");
  }
  if (file[0] === 0xff && file[1] === 0xfe) return file.toString('utf16le');
  try { return new TextDecoder('utf-8', { fatal: true }).decode(file); } catch { return new TextDecoder('windows-1252').decode(file); }   // Word's own “plain text”
}

const bare = (s: string) => s.replace(/^[\s*_“”"'`]+|[\s*_“”"'`]+$/g, '');
/** A line without its markdown: "**Your answer:** `Tea 150 ml`" is "Your answer: Tea 150 ml". */
const plain = (line: string) => line.replace(/[\u00a0\ufeff]/g, ' ').replace(/\\([^\w\s])/g, '$1').replace(/[*`]/g, '').replace(/^[\s>]+|\s+$/g, '');

/** "### 1. “Vegetables”", or without the marks: then the quotes tell it from any other numbered line. */
const QUESTION = /^(?:#+\s*(\d+)[.)]\s*(.+)|(\d+)[.)]\s*[“"](.+)[”"])$/;
const ANSWER = /^#*\s*[“"]?your answer\W*?:(.*)$/i;

/** The lines with the questions: up to the next chapter, or all when its heading is gone. */
function questionLines(markdown: string): string[] {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n').map(plain);
  const heading = (text: string) => lines.findIndex((l) => l.replace(/^#+\s*/, '').toLowerCase() === text);
  const end = heading(NEXT_CHAPTER.toLowerCase());
  return lines.slice(Math.max(0, heading(QUESTIONS.toLowerCase())), end < 0 ? undefined : end);
}

/** The answers in a filled-in review file, by the text they are about. Empty where the owner wrote nothing. Throws where one could get lost. */
export function readAnswers(markdown: string): Answers {
  const found: { n: string; text: string; answer: string[] | null }[] = [];
  let open: (typeof found)[number] | null = null;
  for (const line of questionLines(markdown)) {
    const [asked, answer] = [line.match(QUESTION), line.match(ANSWER)];
    if (asked) found.push(open = { n: asked[1] ?? asked[3], text: bare(asked[2] ?? asked[4]), answer: null });
    else if (answer) {
      if (!open) throw new Error(`The answer “${bare(answer[1])}” is without a question above it. Put the heading of its question back, for example: ### 1. “Vegetables”`);
      if (open.answer) throw new Error(`Question ${open.n} (“${open.text}”) has two answers. The heading of the question below it may be gone. Put it back, for example: ### 1. “Vegetables”`);
      const [, n, rest] = bare(answer[1]).match(/^(\d+)\s*[:)]\s+(.+)$/) ?? [];
      open.answer = [n === open.n ? rest : bare(answer[1])];   // "1: 100 g", as in a message
    } else if (line.startsWith('#')) open = null;
    else open?.answer?.push(bare(line));
  }
  const answers: Answers = new Map();
  for (const { n, text, answer } of found) {
    if (!answer) throw new Error(`Question ${n} (“${text}”) has no line that starts with “Your answer:”. Put it back, with the answer after it.`);
    const lines = answer.filter(Boolean);
    if (lines.length > 1) throw new Error(`The answer to “${text}” has more than one line: ${lines.join(' / ')}. Write one answer on one line.`);
    answers.set(answerKey(text), lines[0] ?? '');
  }
  if (found.length === 0 && !questionLines(markdown).includes('None.')) throw new Error('I can\'t find the questions in this file. They look like this: 1. “Vegetables”, with a line “Your answer:” under it. Is it the review file, and was all of it copied? If it comes from Word, save it there as plain text (.txt).');
  return answers;
}

/**
 * Every answer has to be about a text that is asked about. Throws when one may be lost: its heading was edited. Otherwise gives a line
 * for each answer that isn't needed any more, for example because a food was corrected. `all`: every question has to be in the file.
 */
export function checkAnswers({ questions }: Conversion, answers: Answers, all = false): string[] {
  const asked = new Set(questions.map((q) => answerKey(q.text)));
  const missing = questions.filter((q) => !answers.has(answerKey(q.text))).map((q) => `“${q.text}”`).join(', ');
  const extra = Array.from(answers.entries()).filter(([text, answer]) => answer && !asked.has(text));
  if (missing && extra.length > 0) {
    throw new Error(`${extra.map(([text, answer]) => `“${text}”, answered “${answer}”, is not asked about.`).join('\n')}\nThe file doesn't ask about ${missing}. If a heading was edited, put it back. If that question is no longer needed, take it out of the file.`);
  }
  if (missing && all) throw new Error(`The file doesn't ask about ${missing}. Run “review” on it first.`);
  return extra.map(([text, answer]) => `“${text}” isn't asked any more. Its answer was “${answer}”.`);
}
