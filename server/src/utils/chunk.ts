export function chunkString(source: string, maxChars: number): string[] {
  if (maxChars <= 0) {
    throw new Error('maxChars must be greater than zero');
  }

  const chunks: string[] = [];
  for (let index = 0; index < source.length; index += maxChars) {
    chunks.push(source.slice(index, index + maxChars));
  }
  return chunks.length > 0 ? chunks : [''];
}
