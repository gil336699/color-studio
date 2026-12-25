// Matching what people type in "Say what you want". Whole words only: "campus" is not a camp fire, "industry" is not
// dust, and "nuclear" is not clear air.

/** Whether the text holds one of the words in `list` ("mist|fog"), as a whole word; a plural s is fine. */
export const hasWord = (text: string, list: string): boolean => new RegExp(`\\b(?:${list})s?\\b`).test(text)
