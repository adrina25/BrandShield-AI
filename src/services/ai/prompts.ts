import type { AIReviewRequest } from '@/types'

export function buildReviewPrompt(request: AIReviewRequest): string {
  const { content, guidelines, contentType } = request
  const guidelineDetails = guidelines.map(g => `
Guideline ID: "${g.id}" | Name: "${g.name}" (${g.category})
Description: ${g.description}
Rules:
${g.rules.map(r => `  - Rule ID: "${r.id}" | Title: "${r.title}" (Severity: ${r.severity})
    Description: ${r.description}
    Correct examples: ${r.examples.correct.length > 0 ? r.examples.correct.join('; ') : 'None specified'}
    Incorrect examples: ${r.examples.incorrect.length > 0 ? r.examples.incorrect.join('; ') : 'None specified'}`).join('\n')}
`).join('\n---\n')

  return `You are an expert brand governance and consistency review auditor. Analyze the following ${contentType} content strictly against the provided brand guidelines.

CONTENT TO REVIEW:
${content}

BRAND GUIDELINES & RULES:
${guidelineDetails}

INSTRUCTIONS:
1. Review the content against all rules in the provided guidelines.
2. For every violation detected, provide:
   - guidelineId: The exact Guideline ID string from the guidelines above.
   - ruleId: The exact Rule ID string from the rules above.
   - severity: One of "low", "medium", "high", "critical".
   - location: An object with { "start": number, "end": number, "context": string } identifying the exact 0-indexed character offsets of the flagged text and roughly 30 characters of surrounding text.
   - explanation: Clear, objective reason why this text violates the brand rule.
   - suggestedCorrection: The suggested revision that preserves author intent while following the rule.
   - guidelineReference: Human-readable reference (e.g. "Rule Title: ...").
3. overallScore: An integer from 0 to 100 representing overall brand compliance (100 = flawless).
4. summary: A concise 1-2 sentence assessment of the content's brand alignment.

CRITICAL:
- Return ONLY a valid JSON object matching this exact schema:
{
  "findings": [
    {
      "guidelineId": "string",
      "ruleId": "string",
      "severity": "low" | "medium" | "high" | "critical",
      "location": { "start": 0, "end": 10, "context": "snippet" },
      "explanation": "string",
      "suggestedCorrection": "string",
      "guidelineReference": "string"
    }
  ],
  "overallScore": 85,
  "summary": "string"
}
- If no violations are found, return "findings": [] and "overallScore": 100.
- Do NOT wrap the JSON in markdown code fences. Output valid, raw JSON only.`
}
