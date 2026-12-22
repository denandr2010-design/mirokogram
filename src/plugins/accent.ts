export function buildAccentRule(accent: string, prefix = '') {
  const selector = ['body', '#MiddleColumn', '#MiddleColumn .Composer', '.Message:not(.own)']
    .map((part) => prefix + part).join(', ');
  return `${selector} {
    --ios-accent: ${accent};
    --color-primary: ${accent} !important;
    --color-primary-shade: color-mix(in srgb, ${accent} 92%, black);
    --color-primary-shade-darker: color-mix(in srgb, ${accent} 84%, black);
    --color-primary-opacity: color-mix(in srgb, ${accent} 50%, transparent);
    --color-links: ${accent};
    --color-chat-active: ${accent};
  }`;
}
