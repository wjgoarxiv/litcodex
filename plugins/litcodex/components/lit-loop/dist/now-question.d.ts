/** True when the whole prompt, typed without `lit`, asks where things stand or what the user does now. */
export declare function isStatusQuestion(prompt: string): boolean;
/** True for `lit now`, `lit 지금` or `lit 현황` with nothing after it but such a question or words about language or form. */
export declare function isNowRoute(prompt: string): boolean;
