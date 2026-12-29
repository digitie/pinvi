export function tripCategoryLabel(...labels: unknown[]) {
  return labels.find(
    (label): label is string => typeof label === 'string' && !!label.trim() && !/\d{8}/.test(label),
  );
}
