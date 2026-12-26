// Which form answers can go in by themselves, and which the user must give. An answer
// the user gave once is reused only for the same question, never a similar one.
import { existsSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import yaml from 'js-yaml';
import { ROOT, loadYaml } from './config.mjs';

const FILE = 'config/answers.yaml';
const squash = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Same wording and same options give the same key. */
export const answerKey = (q) => [squash(q.label), ...q.options.map(squash).sort()].join(' | ');

export const loadAnswers = async () => (existsSync(join(ROOT, FILE)) ? (await loadYaml(FILE)) || {} : {});

// "Why us?" has the same wording everywhere, but its answer names one company.
const ABOUT_THEM = (label) => /\bwhy\b|motivat|excite|interest|cover letter|\bth(is|e) (role|job|position|company|team)/i.test(label) || /\b([Uu]s|[Oo]ur|here)\b/.test(label);

let chain = Promise.resolve();
/** Remembers an answer about the user. Answers about one company are not kept. */
export function saveAnswer(question, value) {
  if (ABOUT_THEM(question.label)) return chain;
  const next = chain.then(async () => {
    const all = { ...(await loadAnswers()), [answerKey(question)]: value };
    await writeFile(join(ROOT, FILE), yaml.dump(all), 'utf8');
  });
  chain = next.catch(() => {});
  return next;
}

// Legal, money, availability and identity questions: a wrong guess here goes out under the user's name.
// Only for written answers. Choices are always the user's: a declaration can be worded any way at all.
const PERSONAL =
  /sponsor|visa|authori[sz]|eligib|citizen|permit|right to work|relocat|salary|compensation|ctc|notice period|start date|when could you start|availab|gender|\bsex\b|race|ethnic|hispanic|latin|veteran|disab|pronoun|orientation|birth|\bage\b|\b18\b|criminal|convict|clearance|gdpr|consent|agree|acknowledge|certify|privacy|confirm|declar|sanction|\breferr|(previously|ever|currently) (been )?(work|employ)|relative|family|friend|legal|background check|drug|marital|married|pregnan|religio|caste|health|medical|non-?compete|conflict of interest|\boffers?\b|\bpay\b|\bjoin|commut|on-?site|office|hybrid|shift/i;

// The form fillers already handle these fields.
const FILLED_BY_FORM = /^(first_name|last_name|email|phone|name|_systemfield_\w+)$/;

const FACTS = [
  [/^(what is |what's |please (share|provide) |link to )?(your |the )?linked ?in\b.{0,20}$/i, 'linkedin'],
  [/^(what is |what's |please (share|provide) |link to )?(your |the )?github\b.{0,20}$/i, 'github'],
  [/^(current |your )?(location|city)( \(city\))?$/i, 'location'],
];

/** Whether `value` is an answer the question can take. */
export function fits(q, value) {
  const values = [].concat(value ?? []).map((v) => String(v).trim());
  if (!values.length || values.some((v) => !v)) return false;
  if (q.type !== 'multi' && values.length > 1) return false;
  return !q.options.length || values.every((v) => q.options.includes(v));
}

/**
 * @param {import('./posting.mjs').Question[]} questions
 * @param {{ id: string, answer: string|string[] }[]} drafted
 * @param {Record<string, string|string[]>} saved from loadAnswers()
 * @returns {{ fill: { question, answer, from: 'you'|'draft'|'profile' }[], ask: { question, suggestion }[] }}
 */
export function splitAnswers(questions, drafted, saved, identity = {}) {
  const fill = [];
  const ask = [];
  for (const question of questions) {
    const isChoice = question.type === 'select' || question.type === 'multi';
    if (question.type === 'file' || FILLED_BY_FORM.test(question.id)) continue;
    if (isChoice && !question.options.length) continue; // a menu it can't read: the user picks it in the form
    const fact = !isChoice && identity[FACTS.find(([re]) => re.test(question.label))?.[1]];
    const mine = saved[answerKey(question)];
    const draft = drafted.find((d) => d?.id === question.id)?.answer;
    const suggestion = fits(question, draft) ? draft : null;
    if (fits(question, mine)) fill.push({ question, answer: mine, from: 'you' });
    else if (fact) fill.push({ question, answer: fact, from: 'profile' });
    else if (suggestion !== null && !isChoice && !PERSONAL.test(question.label)) fill.push({ question, answer: suggestion, from: 'draft' });
    else if (question.required) ask.push({ question, suggestion });
  }
  return { fill, ask };
}
