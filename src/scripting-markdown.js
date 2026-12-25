const escapeMarkdown = (value) => String(value ?? '').replace(/[\\`*_{}\[\]()<>#+.!|~>-]/g, '\\$&')

export function outputMarkdown(output) {
  if (!output) return ''
  const engine = [output.mode, output.model].filter(Boolean).map(escapeMarkdown).join(' · ')
  const parts = engine ? ['**' + engine + '**'] : []
  if (output.text) {
    const text = output.text.trim().replace(/^`{3}(?:markdown|md)\s*\n([\s\S]+?)\n`{3}$/i, '$1')
    parts.push(text)
  } else if (output.beats) {
    parts.push('## ' + escapeMarkdown(output.title))
    for (const beat of output.beats) parts.push('### ' + escapeMarkdown(beat.label), escapeMarkdown(beat.text))
    parts.push(escapeMarkdown(output.notes))
  } else {
    parts.push('## Hook', '**' + escapeMarkdown(output.hookType) + '**', escapeMarkdown(output.hook),
      '**Word count** ' + escapeMarkdown(output.wordCount), '## Structure')
    for (const [key, text] of Object.entries(output.structure || {})) {
      parts.push('### ' + escapeMarkdown(key[0]?.toUpperCase() + key.slice(1)), escapeMarkdown(text || 'Evidence unavailable'))
    }
    parts.push('## Review checks', (output.criteria || []).map(item => '- ' + escapeMarkdown(item)).join('\n'),
      '## Adaptation', escapeMarkdown(output.adaptation), escapeMarkdown(output.notes))
    if (output.observations) parts.push('## Visual observations', escapeMarkdown(output.observations))
  }
  return parts.filter(Boolean).join('\n\n')
}
