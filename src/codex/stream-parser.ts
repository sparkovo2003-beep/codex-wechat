function splitOversizedParagraph(
  paragraph: string,
  softLimit: number,
): string[] {
  if (paragraph.length <= softLimit) {
    return [paragraph];
  }

  const slices: string[] = [];

  for (let start = 0; start < paragraph.length; start += softLimit) {
    slices.push(paragraph.slice(start, start + softLimit));
  }

  return slices;
}

export default function chunkForWeixin(
  text: string,
  softLimit = 400,
): string[] {
  const paragraphs = text
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .flatMap((paragraph) => splitOversizedParagraph(paragraph, softLimit));

  const chunks: string[] = [];
  let current = "";

  for (const paragraph of paragraphs) {
    const next = current ? `${current}\n\n${paragraph}` : paragraph;

    if (next.length > softLimit && current) {
      chunks.push(current);
      current = paragraph;
      continue;
    }

    current = next;
  }

  if (current) {
    chunks.push(current);
  }

  return chunks;
}
