import { TEMPLATE_PLACEHOLDERS } from '@careerpilot/shared-types';

export type TemplateVars = Partial<Record<(typeof TEMPLATE_PLACEHOLDERS)[number], string | null>>;

/** Starter templates created for each user on first use. Short, polite, no invented claims. */
export const DEFAULT_TEMPLATES: { name: string; purpose: string; subject: string; body: string }[] = [
  {
    name: 'Follow-up after applying',
    purpose: 'FOLLOW_UP',
    subject: 'Following up on my application for {{jobTitle}}',
    body: `Hi {{recruiterName}},

I applied for the {{jobTitle}} role at {{companyName}} on {{appliedDate}} and wanted to follow up. I remain very interested in the position and would be glad to share any further information.

Thank you for your time.

Best regards,
{{candidateName}}
{{candidateEmail}}
{{candidatePhone}}`,
  },
  {
    name: 'Second follow-up',
    purpose: 'FOLLOW_UP',
    subject: 'Re: {{jobTitle}} application',
    body: `Hi {{recruiterName}},

I wanted to check in once more about the {{jobTitle}} role at {{companyName}}. If the position has been filled, I would appreciate a quick note so I can update my records.

Thank you,
{{candidateName}}`,
  },
  {
    name: 'Thank you after interview',
    purpose: 'THANK_YOU',
    subject: 'Thank you - {{jobTitle}} interview',
    body: `Hi {{recruiterName}},

Thank you for taking the time to speak with me about the {{jobTitle}} role at {{companyName}}. I enjoyed learning more about the team and look forward to hearing about the next steps.

Best regards,
{{candidateName}}`,
  },
  {
    name: 'Reply to recruiter',
    purpose: 'RECRUITER_REPLY',
    subject: 'Re: {{jobTitle}} at {{companyName}}',
    body: `Hi {{recruiterName}},

Thank you for reaching out about the {{jobTitle}} role at {{companyName}}. I am interested and happy to discuss further. Please let me know a convenient time.

Best regards,
{{candidateName}}
{{candidatePhone}}`,
  },
];

/**
 * Fills {{placeholders}}. A missing value never becomes invented text: the recruiter's name falls back
 * to "Hiring Team", lines that only held an empty placeholder are dropped, and other gaps are reported.
 */
export function renderTemplate(text: string, vars: TemplateVars): { text: string; missing: string[] } {
  const missing = new Set<string>();
  const out = text
    .split('\n')
    .map((line) => {
      const onlyPlaceholder = /^\s*\{\{\s*\w+\s*\}\}\s*$/.test(line);
      const rendered = line.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key: string) => {
        const value = (vars as Record<string, string | null | undefined>)[key];
        if (value) return value;
        if (key === 'recruiterName') return 'Hiring Team';
        if (!onlyPlaceholder) missing.add(key);
        return '';
      });
      return onlyPlaceholder && !rendered.trim() ? null : rendered;
    })
    .filter((l): l is string => l !== null)
    .join('\n')
    .replace(/ {2,}/g, ' ');
  return { text: out.trim(), missing: [...missing] };
}

export function unknownPlaceholders(text: string): string[] {
  const known = new Set<string>(TEMPLATE_PLACEHOLDERS);
  return [...new Set([...text.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]!))].filter((k) => !known.has(k));
}
