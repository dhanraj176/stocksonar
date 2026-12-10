/**
 * Filing sources carry only metadata, and the citation check verifies ids, not content. So a claim
 * like "revenue grew 8%" citing a 10-K would pass while the model never saw a revenue number.
 * Both system prompts (report and devil's advocate) carry this rule.
 */
export const GROUNDING_RULE =
  "A filing source with no content beyond its form, dates and description supports only claims about the filing itself. Every other fact, such as a number, a result or an event, must appear in the content of a source you cite.";
