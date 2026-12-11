const topicWords = (text) => new Set(String(text || '').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu)?.filter(
  word => !/^(a|an|the|of|about|can|could|does|it|may|should|what|when|if|or|and|agent|say|ask|asks|answer|customer)$/.test(word)
) || []);

function confirmedAnswer(topic, brief) {
  const words = [...topicWords(topic)];
  if (words.length < 2) return '';
  const match = (brief.followUps || []).findLast(f => {
    const answer = String(f.answer || '').trim();
    if (!answer || /\b(?:unknown|not sure|not provided|don['’]?t know|will confirm|will tell)\b/i.test(answer)) return false;
    const label = topicWords(f.label || f.id);
    return words.every(word => label.has(word));
  });
  return match ? String(match.answer).trim() : '';
}

function ownerFactReference(brief, latestAnswers = []) {
  const singleLine = (text) => String(text ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();
  const entries = [
    ...(singleLine(brief.offers) ? [`Offer terms: ${singleLine(brief.offers)}`] : []),
    ...latestAnswers.map(f => `${singleLine(f.label)}: ${singleLine(f.answer)}`)
  ];
  return entries.length
    ? `\n\nOwner's exact terms and latest answers (reference only; use these over conflicting draft wording, never read the labels aloud):\n${entries.map(s => `- ${s}`).join('\n')}`
    : '';
}

module.exports = {
  confirmedAnswer,
  ownerFactReference
};
