// Runta's reasons for not starting a computer, in the user's words. The SDK only says "entered error state"; the reason
// is the computer's error_code (REST) or the refusal's own text (capacity: FRICTION "a shut-down computer keeps its disk").

/** A short reason for a picker row or an error line; undefined when Runta gave none. */
export function startProblem(errorCode?: string, message = ""): string | undefined {
  if (errorCode === "balance_exhausted") return "your Runta credit is used up: add credit at https://dashboard.runta.com";
  if (/no available compute capacity/i.test(message) || /capacity/i.test(errorCode ?? ""))
    return "Runta has no room for it on its server right now: try again in a few minutes";
  return errorCode ? `Runta's reason: ${errorCode}` : undefined;
}
