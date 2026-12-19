// Keep native parsing fast for documents without potentially unsafe integer tokens.
export function parseJSON(text) {
  if (!/\d{16}/.test(text)) return JSON.parse(text);
  return JSON.parse(text, (_, value, context) => {
    if (typeof value !== 'number' || Number.isSafeInteger(value)) return value;
    if (!context?.source || !JSON.rawJSON) {
      throw new Error('Use a newer browser to preserve large numbers in this document.');
    }
    return /^-?\d+$/.test(context.source) ? BigInt(context.source) : value;
  });
}

export function stringifyJSON(data, space) {
  return JSON.stringify(data, (_, value) =>
    typeof value === 'bigint' ? JSON.rawJSON(value.toString()) : value, space);
}
