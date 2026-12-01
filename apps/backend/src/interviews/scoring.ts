import type { BankQuestion, KeyPoint } from './question-bank';

export interface AnswerFeedback {
  score: number;
  covered: string[];
  missed: string[];
  strengths: string[];
  suggestions: string[];
  wordCount: number;
}

function hasTerm(text: string, term: string): boolean {
  const t = term.toLowerCase();
  if (/^[a-z0-9 .-]+$/.test(t)) return new RegExp(`(^|[^a-z0-9])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(s|es|ed|ing)?([^a-z0-9]|$)`).test(text);
  return text.includes(t);
}

export function covers(text: string, p: KeyPoint): boolean {
  return p.terms.some((t) => hasTerm(text, t));
}

/**
 * Explainable rubric: 70% key-point coverage, 15% depth (length), 15% structure
 * (STAR for HR/project answers, a concrete example or code for technical ones).
 */
export function scoreAnswer(q: Pick<BankQuestion, 'type' | 'keyPoints'>, answer: string, timeTakenSec?: number | null): AnswerFeedback {
  const text = answer.toLowerCase();
  const words = answer.trim() ? answer.trim().split(/\s+/).length : 0;
  const covered = q.keyPoints.filter((p) => covers(text, p)).map((p) => p.label);
  const missed = q.keyPoints.filter((p) => !covers(text, p)).map((p) => p.label);
  const coverage = q.keyPoints.length ? covered.length / q.keyPoints.length : 0;

  const depth = words < 15 ? words / 15 * 0.4 : words < 40 ? 0.7 : words <= 350 ? 1 : 0.8;
  const behavioural = q.type === 'HR' || q.type === 'PROJECT';
  const star = ['situation', 'task', 'action', 'result'].filter((k) => text.includes(k)).length;
  const example = /\b(for example|for instance|e\.g\.|in my (last|current|previous)? ?(project|team|role|company)|we (built|used|had)|i (built|used|implemented|led|fixed|improved))\b/.test(text);
  const code = /[{}();=]|=>/.test(answer);
  const metric = /\d+\s?(%|percent|x\b|ms|seconds|users|hours|days)/i.test(answer);
  const structure = behavioural ? Math.min(1, (example ? 0.5 : 0) + (metric ? 0.3 : 0) + star * 0.1) : Math.min(1, (example ? 0.6 : 0) + (code && q.type === 'CODING' ? 0.6 : 0) + (metric ? 0.2 : 0) + (words >= 60 ? 0.2 : 0));

  const score = words === 0 ? 0 : Math.round(100 * (0.7 * coverage + 0.15 * depth + 0.15 * structure));

  const strengths: string[] = [];
  const suggestions: string[] = [];
  if (covered.length) strengths.push(`Covered: ${covered.join(', ')}.`);
  if (example) strengths.push('Used a concrete example from experience.');
  if (metric) strengths.push('Quantified the impact.');
  if (missed.length) suggestions.push(`Also mention: ${missed.join('; ')}.`);
  if (words < 40) suggestions.push('Expand the answer - aim for 1-2 minutes of speaking (roughly 80-250 words).');
  if (words > 350) suggestions.push('Tighten the answer; interviewers prefer a structured 1-2 minute response.');
  if (behavioural && !example) suggestions.push('Use the STAR structure: Situation, Task, Action, Result.');
  if (behavioural && !metric) suggestions.push('Add a measurable result (time saved, % improvement, users served).');
  if (!behavioural && !example) suggestions.push('Back the explanation with a short example from a real project.');
  if (q.type === 'CODING' && !code) suggestions.push('Write or describe the code step by step.');
  if (timeTakenSec && timeTakenSec > 300) suggestions.push('Practise answering within about 3 minutes.');

  return { score, covered, missed, strengths, suggestions, wordCount: words };
}

export function overallFeedback(scores: number[]): { score: number; level: string; summary: string } {
  if (!scores.length) return { score: 0, level: 'Not answered', summary: 'No answers were submitted.' };
  const score = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
  const level = score >= 80 ? 'Strong' : score >= 60 ? 'Good' : score >= 40 ? 'Developing' : 'Needs practice';
  const summary =
    score >= 80
      ? 'Your answers covered the expected points with good depth. Keep practising timing and concrete examples.'
      : score >= 60
        ? 'Solid foundation. Cover the missed key points and add concrete examples to stand out.'
        : 'Review the model answers and key points, then retry. Focus on covering the core concepts first.';
  return { score, level, summary };
}
